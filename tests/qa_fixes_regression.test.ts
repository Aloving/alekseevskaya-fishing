import { describe, expect, it } from 'vitest';
import {
  applyServerBuyShopItem,
  applyServerRegisterCatch,
  createInitialServerEconomy,
  reconcileClientSync,
} from '../server/economyLogic';
import {
  doesPoolMatchSeedSpecies,
  seedSingleWaterbodyPool,
} from '../server/waterbodyPoolLogic';
import { bakeBathymetry } from '../src/core/bathymetry';
import { syncWaterbodyCatalogConfigs } from '../src/core/ecosystemSync';
import {
  addInventoryItem,
  claimDailyStarterKit,
  computeRigStrengths,
  craftGroundbaitMix,
  createInitialGameState,
  equipToSlot,
  setSlotRigMode,
} from '../src/core/inventory';
import { createRng } from '../src/core/rng';
import { castRig } from '../src/core/simulation';
import { loadGameData } from '../src/data/catalogs';

const { catalogs, waterbodies } = loadGameData();

describe('QA Audit P0/P1 Regression Tests', () => {
  it('P0-1: stale /sync with older nextFishSeq and nextItemSeq preserves newly registered server catches and purchases', () => {
    const serverEco = createInitialServerEconomy();
    const staleClient = createInitialGameState(catalogs, waterbodies, 42);
    // Align stale client seq counters to initial server state before server-side catch/buy happens
    staleClient.player.nextFishSeq = serverEco.nextFishSeq;
    staleClient.player.nextItemSeq = serverEco.nextItemSeq;
    staleClient.inventory = serverEco.inventory.map((i) => ({ ...i }));
    staleClient.keepnet = [];

    // Server registers two trophy catches and a float purchase after the client snapshot was captured
    const c1 = applyServerRegisterCatch(serverEco, {
      speciesId: 'zander',
      weightKg: 4.65,
      lengthCm: 76,
      caughtDay: 1,
      caughtWaterbodyId: 'buzuluk_bridge',
    });
    const c2 = applyServerRegisterCatch(serverEco, {
      speciesId: 'crucian',
      weightKg: 1.45,
      lengthCm: 42,
      caughtDay: 1,
      caughtWaterbodyId: 'tsaplino_lake',
    });
    const buy = applyServerBuyShopItem(serverEco, 'float', 'float_classic');
    expect(c1.ok && c2.ok && buy.ok).toBe(true);
    expect(serverEco.keepnet.length).toBe(2);

    // Stale client sends /sync (e.g. from beforeunload beacon) without those new fish/items
    const { economy: afterSync } = reconcileClientSync(serverEco, staleClient);
    expect(afterSync.keepnet.length).toBe(2);
    expect(afterSync.keepnet.map((f) => f.speciesId)).toEqual(['zander', 'crucian']);
    expect(afterSync.inventory.some((i) => i.itemId === 'float_classic')).toBe(true);
  });

  it('P1-4: detects stale tsaplino_lake DB pool species mismatch against catalog initialSpeciesMix', () => {
    const seeded = seedSingleWaterbodyPool('tsaplino_lake')!;
    expect(doesPoolMatchSeedSpecies(seeded.cohorts, seeded.cohorts)).toBe(true);

    const staleCohorts = [
      ...seeded.cohorts,
      { speciesId: 'perch', ageYears: 2, count: 40, avgWeightKg: 0.25 },
      { speciesId: 'carp', ageYears: 3, count: 15, avgWeightKg: 1.2 },
    ];
    expect(doesPoolMatchSeedSpecies(staleCohorts, seeded.cohorts)).toBe(false);
  });

  it('P1-5 & P1-6: feeder cage auto-chum decrements portions, copies flavorId, and cast validation failures log to eventFeed', () => {
    const state = createInitialGameState(catalogs, waterbodies, 77);
    const wb = waterbodies.find((w) => w.id === 'buzuluk_bridge')!;
    const baked = bakeBathymetry(wb);
    const rng = createRng(77);

    // Switch bamboo rod to feeder without weight -> must log failure into state.eventFeed
    setSlotRigMode(state, 0, 'feeder');
    const prevFeedLen = state.eventFeed.length;
    const failEvs = castRig(state, 0, 0.5, 0.55, baked, catalogs, rng);
    expect(failEvs[0]?.message).toContain('кормушку');
    expect(state.eventFeed.length).toBe(prevFeedLen + 1);
    expect(state.eventFeed[0]).toContain('кормушку');

    // Equip feeder cage + craft flavored groundbait -> cast consumes 1 portion and preserves flavorId
    const cage = addInventoryItem(state, 'feeder_weight', 'feeder_spring_40', 1);
    equipToSlot(state, 0, 'feederWeightInstanceId', cage.instanceId);
    const mixRes = craftGroundbaitMix(
      state,
      { baseItemId: 'gb_breadcrumbs', additiveBaitId: 'maggot', flavorId: 'flavor_anise' },
      catalogs,
    );
    expect(mixRes.ok).toBe(true);
    const startPortions = state.preparedGroundbaits[0]!.portions;

    castRig(state, 0, 0.55, 0.5, baked, catalogs, rng);
    expect(state.rodStates[0].phase).toBe('waiting');
    expect(state.preparedGroundbaits[0]!.portions).toBe(startPortions - 1);
    const patch = state.ecosystems[wb.id]!.chumPatches.at(-1)!;
    expect(patch.flavorId).toBe('flavor_anise');
    expect(patch.additiveBaitId).toBe('maggot');
  });

  it('P1-7 & P2-8: syncWaterbodyCatalogConfigs updates nicheKeys/snags/waterHorizonRatio and feeder starter kit auto-equips slot 2', () => {
    const state = createInitialGameState(catalogs, waterbodies, 99);
    state.waterbodyConfigs['buzuluk_bridge'] = {
      ...state.waterbodyConfigs['buzuluk_bridge']!,
      waterHorizonRatio: 0.56,
      nicheKeys: [],
      snags: [],
    };
    syncWaterbodyCatalogConfigs(state, waterbodies, catalogs);
    expect(state.waterbodyConfigs['buzuluk_bridge']!.waterHorizonRatio).toBe(0.5);
    expect(state.waterbodyConfigs['buzuluk_bridge']!.nicheKeys?.length).toBeGreaterThanOrEqual(2);
    expect(state.waterbodyConfigs['buzuluk_bridge']!.snags.length).toBeGreaterThanOrEqual(2);

    // Claim Feeder Starter Kit -> Slot 2 is immediately assembled and cast-ready (rod + line + cage + bell + hook + bait)
    const kitRes = claimDailyStarterKit(state, catalogs.shop, 'feeder');
    expect(kitRes.ok).toBe(true);
    const s2 = state.rigSlots[1];
    expect(s2.rodInstanceId).toBeTruthy();
    expect(s2.lineInstanceId).toBeTruthy();
    expect(s2.feederWeightInstanceId).toBeTruthy();
    expect(s2.biteAlarmInstanceId).toBeTruthy();
    expect(s2.hookInstanceId).toBeTruthy();
    expect(s2.baitItemId).toBeTruthy();
    const strengths = computeRigStrengths(s2, state.inventory, catalogs.shop);
    expect(strengths?.rigType).toBe('feeder');
    expect(strengths?.feederWeightDef).toBeTruthy();
  });
});
