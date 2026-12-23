import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InMemoryMultiplayerStore } from '../server/inMemoryMultiplayerStore';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { MultiplayerHub } from '../server/multiplayerHub';
import { createAppHandler } from '../server/router';
import { bakeBathymetry } from '../src/core/bathymetry';
import { sleep } from '../src/core/camping';
import {
  buyShopItem,
  checkLiveBaitEligibility,
  consumeOneBait,
  convertFishToLiveBait,
  countBaitQty,
  createInitialGameState,
  formatShelfLifeRu,
  getSimHours,
  getSoonestBaitShelfLifeHours,
  pruneExpiredInventory,
} from '../src/core/inventory';
import { createRng } from '../src/core/rng';
import { castRig, pickCandidateFishForSpecies, stepFishingTick } from '../src/core/simulation';
import type { KeepnetFish } from '../src/core/types';
import { travelToNode } from '../src/core/worldMap';
import { loadGameData } from '../src/data/catalogs';
import type { KeyValueStorage } from '../src/session/sessionIdentity';
import { SessionManager } from '../src/session/sessionManager';

const { catalogs, waterbodies } = loadGameData();

class MemoryKv implements KeyValueStorage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
}

function makeFish(overrides: Partial<KeepnetFish> & Pick<KeepnetFish, 'id' | 'speciesId' | 'weightKg'>): KeepnetFish {
  return {
    lengthCm: 14,
    caughtDay: 1,
    caughtWaterbodyId: 'chiganak',
    isTrophy: false,
    usedAsLiveBait: false,
    smoked: false,
    ...overrides,
  };
}

describe('Live Bait Small-Specimen Rules & Shelf Life Expiration', () => {
  it('only allows truly small specimens of live-bait species and rejects large fish', () => {
    const state = createInitialGameState(catalogs, waterbodies, 701);
    const smallRoach = makeFish({ id: 1, speciesId: 'roach', weightKg: 0.085 });
    const largeRoach = makeFish({ id: 2, speciesId: 'roach', weightKg: 0.25 });
    const smallCrucian = makeFish({ id: 3, speciesId: 'crucian', weightKg: 0.09 });
    const largeCrucian = makeFish({ id: 4, speciesId: 'crucian', weightKg: 0.6 });
    const trophyGudgeon = makeFish({ id: 5, speciesId: 'gudgeon', weightKg: 0.095, isTrophy: true });
    const smallBleak = makeFish({ id: 6, speciesId: 'bleak', weightKg: 0.045 });
    const smokedSmallRoach = makeFish({ id: 7, speciesId: 'roach', weightKg: 0.07, smoked: true });
    const smallPerch = makeFish({ id: 8, speciesId: 'perch', weightKg: 0.08 });

    state.keepnet.push(
      smallRoach,
      largeRoach,
      smallCrucian,
      largeCrucian,
      trophyGudgeon,
      smallBleak,
      smokedSmallRoach,
      smallPerch,
    );

    expect(checkLiveBaitEligibility(smallRoach, catalogs.speciesMap['roach']).ok).toBe(true);
    expect(checkLiveBaitEligibility(largeRoach, catalogs.speciesMap['roach'])).toMatchObject({
      ok: false,
      reason: 'FISH_TOO_LARGE_FOR_LIVE_BAIT',
    });

    const okRoach = convertFishToLiveBait(state, 1, catalogs);
    expect(okRoach.ok).toBe(true);
    if (okRoach.ok) expect(okRoach.baitId).toBe('gudgeon_live');

    const failLargeRoach = convertFishToLiveBait(state, 2, catalogs);
    expect(failLargeRoach).toEqual({ ok: false, reason: 'FISH_TOO_LARGE_FOR_LIVE_BAIT' });

    const okCrucian = convertFishToLiveBait(state, 3, catalogs);
    expect(okCrucian.ok).toBe(true);

    const failLargeCrucian = convertFishToLiveBait(state, 4, catalogs);
    expect(failLargeCrucian).toEqual({ ok: false, reason: 'FISH_TOO_LARGE_FOR_LIVE_BAIT' });

    const failTrophyGudgeon = convertFishToLiveBait(state, 5, catalogs);
    expect(failTrophyGudgeon).toEqual({ ok: false, reason: 'FISH_TOO_LARGE_FOR_LIVE_BAIT' });

    const okBleak = convertFishToLiveBait(state, 6, catalogs);
    expect(okBleak.ok).toBe(true);
    if (okBleak.ok) expect(okBleak.baitId).toBe('bleak_live');

    const failSmoked = convertFishToLiveBait(state, 7, catalogs);
    expect(failSmoked).toEqual({ ok: false, reason: 'NOT_LIVE_BAIT_SPECIES' });

    const failPerch = convertFishToLiveBait(state, 8, catalogs);
    expect(failPerch).toEqual({ ok: false, reason: 'NOT_LIVE_BAIT_SPECIES' });
  });

  it('ecosystem spawns truly small live-bait-sized specimens for roach, rudd, and crucian', () => {
    const state = createInitialGameState(catalogs, waterbodies, 702);
    const rng = createRng(702);

    const checks: ReadonlyArray<{ speciesId: 'roach' | 'rudd' | 'crucian'; wbId: string }> = [
      { speciesId: 'roach', wbId: 'chiganak' },
      { speciesId: 'rudd', wbId: 'ostroluchka_1' },
      { speciesId: 'crucian', wbId: 'chiganak' },
    ];
    for (const { speciesId, wbId } of checks) {
      const eco = state.ecosystems[wbId]!;
      const sp = catalogs.speciesMap[speciesId]!;
      let eligibleCount = 0;
      for (let i = 0; i < 80; i++) {
        const cand = pickCandidateFishForSpecies(eco, sp, 'larva', 0.5, 0.5, false, 0, rng, { hookSize: 10 });
        if (cand && cand.weightKg <= (sp.liveBaitMaxWeightKg ?? 0.1)) {
          eligibleCount += 1;
        }
      }
      expect(eligibleCount, `Expected live-bait-sized ${speciesId} candidates`).toBeGreaterThan(0);
    }
  });

  it('assigns deterministic shelf life, consumes soonest-to-expire FIFO, and spoils after expiry', () => {
    const state = createInitialGameState(catalogs, waterbodies, 703);
    state.player.simDay = 1;
    state.player.simHour = 6.0;
    state.player.money = 1000;

    // Make bleak_live at t = 6h -> expires at 30h (shelfLifeGameHours = 24)
    state.keepnet.push(makeFish({ id: 10, speciesId: 'bleak', weightKg: 0.04 }));
    const conv1 = convertFishToLiveBait(state, 10, catalogs);
    expect(conv1.ok).toBe(true);
    expect(getSoonestBaitShelfLifeHours(state, 'bleak_live', catalogs.shop)).toBeCloseTo(24, 1);
    expect(formatShelfLifeRu(24)).toBe('24 ч');

    // Advance 6 hours to t = 12h and make a second bleak_live -> expires at 36h (separate stack!)
    state.player.simHour = 12.0;
    state.keepnet.push(makeFish({ id: 11, speciesId: 'bleak', weightKg: 0.05 }));
    expect(convertFishToLiveBait(state, 11, catalogs).ok).toBe(true);
    const bleakStacks = state.inventory.filter((i) => i.itemId === 'bleak_live');
    expect(bleakStacks.length).toBe(2);
    expect(countBaitQty(state, 'bleak_live')).toBe(2);
    expect(getSoonestBaitShelfLifeHours(state, 'bleak_live', catalogs.shop)).toBeCloseTo(18, 1);

    // FIFO consumption removes the older stack (expires at 30h) first, leaving the newer 36h stack
    expect(consumeOneBait(state, 'bleak_live')).toBe(true);
    expect(countBaitQty(state, 'bleak_live')).toBe(1);
    expect(getSoonestBaitShelfLifeHours(state, 'bleak_live', catalogs.shop)).toBeCloseTo(24, 1);

    // Buy gudgeon_live pack at t = 12h -> expires at 48h (36h shelf life)
    expect(buyShopItem(state, catalogs.shop, 'bait', 'gudgeon_live').ok).toBe(true);
    expect(countBaitQty(state, 'gudgeon_live')).toBe(10);
    expect(getSoonestBaitShelfLifeHours(state, 'gudgeon_live', catalogs.shop)).toBeCloseTo(36, 1);

    // Sleep 24h via two 12h cabin sleeps -> t = 36h: bleak_live spoils, gudgeon_live still has 12h left!
    const s1 = sleep(state, 12, 'cabin', catalogs, createRng(1));
    expect(s1.ok).toBe(true);
    expect(countBaitQty(state, 'bleak_live')).toBe(1);

    const s2 = sleep(state, 12, 'cabin', catalogs, createRng(2));
    expect(s2.ok).toBe(true);
    if (s2.ok) expect(s2.message).toContain('Испортился живец');
    expect(countBaitQty(state, 'bleak_live')).toBe(0);
    expect(countBaitQty(state, 'gudgeon_live')).toBe(10);
    // Non-perishable baits stay intact
    expect(countBaitQty(state, 'worm')).toBeGreaterThan(0);

    // Travel & tick past t = 48h -> gudgeon_live spoils too and cannot be cast
    state.player.simHour += 12.1;
    const baked = bakeBathymetry(state.waterbodyConfigs['chiganak']!);
    const tickEvents = stepFishingTick(state, { reeling: false, pulling: false }, 0.1, baked, catalogs, createRng(3));
    expect(tickEvents.some((e) => e.message.includes('Испортился живец'))).toBe(true);
    expect(countBaitQty(state, 'gudgeon_live')).toBe(0);

    state.rigSlots[0].baitItemId = 'gudgeon_live';
    const castEvs = castRig(state, 0, 0.5, 0.6, baked, catalogs, createRng(4));
    expect(castEvs.some((e) => e.message.includes('Закончилась наживка'))).toBe(true);
    expect(state.rodStates[0].phase).toBe('idle');

    // Travel pruning check
    state.keepnet.push(makeFish({ id: 12, speciesId: 'bleak', weightKg: 0.035 }));
    expect(convertFishToLiveBait(state, 12, catalogs).ok).toBe(true);
    const liveItem = state.inventory.find((i) => i.itemId === 'bleak_live')!;
    liveItem.expiresAtHours = getSimHours(state.player) + 0.05; // expires in 3 minutes
    const tr = travelToNode(state, 'spot_ostroluchka_2', catalogs, createRng(5));
    expect(tr.ok).toBe(true);
    expect(countBaitQty(state, 'bleak_live')).toBe(0);
    expect(pruneExpiredInventory(state, catalogs.shop)).toEqual([]);
  });

  describe('Server-authoritative enforcement for live-bait weight cap & expiration', () => {
    let server: Server;
    let baseUrl = '';
    const store = new InMemorySessionStore();
    const mpStore = new InMemoryMultiplayerStore();
    const hub = new MultiplayerHub();

    beforeAll(async () => {
      const handler = createAppHandler(store, { multiplayerStore: mpStore, hub });
      server = createServer((req, res) => void handler(req, res));
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });

    afterAll(async () => {
      hub.stopTimers();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it('rejects oversized fish conversion, stamps server expiresAtHours, and blocks client expiry extension on /sync', async () => {
      const kv = new MemoryKv();
      const manager = new SessionManager({ apiBaseUrl: baseUrl, kv, fetchFn: (u, i) => fetch(u, i) });
      const state = createInitialGameState(catalogs, waterbodies, 704);
      state.player.simDay = 1;
      state.player.simHour = 8;
      await manager.bootstrap(state);

      // Register one large roach (0.35 kg) and one small roach (0.075 kg)
      const largeReg = await manager.economy.registerCatch(state, makeFish({ id: 1, speciesId: 'roach', weightKg: 0.35 }));
      expect(largeReg.ok).toBe(true);
      const smallReg = await manager.economy.registerCatch(state, makeFish({ id: 2, speciesId: 'roach', weightKg: 0.075 }));
      expect(smallReg.ok).toBe(true);

      // Large roach must be rejected server-side
      const failLarge = await manager.economy.convertToLiveBait(state, 1);
      expect(failLarge).toEqual({ ok: false, reason: 'FISH_TOO_LARGE_FOR_LIVE_BAIT' });

      // Small roach succeeds and receives server-authoritative expiresAtHours = 8 + 36 = 44
      const okSmall = await manager.economy.convertToLiveBait(state, 2);
      expect(okSmall.ok).toBe(true);
      const liveItem = state.inventory.find((i) => i.itemId === 'gudgeon_live');
      expect(liveItem).toBeDefined();
      expect(liveItem?.expiresAtHours).toBeCloseTo(44, 1);

      // Attacker tries to forge immortal live bait via /sync
      liveItem!.expiresAtHours = 999_999;
      await manager.syncNow(state);
      const ecoAfterForge = await store.getEconomy(manager.meta.sessionId);
      const serverItem = ecoAfterForge?.inventory.find((i) => i.itemId === 'gudgeon_live');
      expect(serverItem?.expiresAtHours).toBeCloseTo(44, 1);

      // When sim clock passes 44h (Day 3 06:00 = 54h), /sync strips expired live bait server-side even if client kept it
      state.player.simDay = 3;
      state.player.simHour = 6;
      await manager.syncNow(state);
      const ecoAfterExpiry = await store.getEconomy(manager.meta.sessionId);
      expect(ecoAfterExpiry?.inventory.some((i) => i.itemId === 'gudgeon_live')).toBe(false);
    });
  });
});
