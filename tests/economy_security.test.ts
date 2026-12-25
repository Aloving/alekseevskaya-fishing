import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InMemoryMultiplayerStore } from '../server/inMemoryMultiplayerStore';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { MultiplayerHub } from '../server/multiplayerHub';
import { createAppHandler } from '../server/router';
import { createInitialGameState, getFishSellPrice } from '../src/core/inventory';
import type { KeepnetFish } from '../src/core/types';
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

describe('Economy Security Audit & Anti-Tamper Enforcement', () => {
  let server: Server;
  let openServer: Server;
  let baseUrl = '';
  let openBaseUrl = '';
  const store = new InMemorySessionStore();
  const mpStore = new InMemoryMultiplayerStore();
  const hub = new MultiplayerHub();
  const openHub = new MultiplayerHub();
  const adminToken = 'audit-admin-secret-999';

  beforeAll(async () => {
    const handler = createAppHandler(store, { multiplayerStore: mpStore, hub, adminToken });
    server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // Second server WITHOUT adminToken to verify admin grant fails closed (403)
    const openHandler = createAppHandler(new InMemorySessionStore(), {
      multiplayerStore: new InMemoryMultiplayerStore(),
      hub: openHub,
    });
    openServer = createServer((req, res) => void openHandler(req, res));
    await new Promise<void>((resolve) => openServer.listen(0, '127.0.0.1', resolve));
    openBaseUrl = `http://127.0.0.1:${(openServer.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    hub.stopTimers();
    openHub.stopTimers();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => openServer.close(() => resolve()));
  });

  it('blocks browser money tampering: editing state.player.money to 999999 cannot buy a 5200 ₽ rod and snaps money back', async () => {
    const kv = new MemoryKv();
    const manager = new SessionManager({ apiBaseUrl: baseUrl, kv, fetchFn: (u, i) => fetch(u, i) });
    const state = createInitialGameState(catalogs, waterbodies, 101);
    await manager.bootstrap(state);
    expect(state.player.money).toBe(350);

    // Attacker modifies money in browser memory / DevTools
    state.player.money = 999_999;

    // Attempts to purchase the most expensive rod (rod_carp_heavy_390 = 5200 ₽)
    const res = await manager.economy.buyShopItem(state, 'rod', 'rod_carp_heavy_390');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('NOT_ENOUGH_MONEY');

    // Client money is immediately snapped back to authoritative server balance (350 ₽)
    expect(state.player.money).toBe(350);
    expect(state.inventory.some((i) => i.itemId === 'rod_carp_heavy_390')).toBe(false);
  });

  it('ignores forged prices in raw HTTP buy requests and enforces server catalog prices', async () => {
    const sid = '11111111-aaaa-4111-8111-111111111111';
    const initRes = await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid, playerName: 'Хакер1' }),
    });
    const initJson = (await initRes.json()) as { sessionSecret: string; economy: { money: number } };
    expect(initJson.economy.money).toBe(350);

    // Send forged price = 0 and negative price
    const buyRes = await fetch(`${baseUrl}/api/economy/${sid}/buy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Secret': initJson.sessionSecret,
      },
      body: JSON.stringify({ category: 'rod', itemId: 'rod_carp_heavy_390', price: 0, cost: -5000 }),
    });
    expect(buyRes.status).toBe(400);
    const buyJson = (await buyRes.json()) as { ok: boolean; error: string; economy: { money: number } };
    expect(buyJson.ok).toBe(false);
    expect(buyJson.error).toBe('NOT_ENOUGH_MONEY');
    expect(buyJson.economy.money).toBe(350);
  });

  it('strips forged money, forged rods, inflated item quantities, forged cabin upgrades, and fake keepnet fish on /init, /sync, and /register', async () => {
    const sid = '22222222-bbbb-4222-8222-222222222222';
    const forgedState = createInitialGameState(catalogs, waterbodies, 202);
    forgedState.player.money = 8_888_888;
    forgedState.cabinUpgrades['cabin_smoker'] = true;
    forgedState.cabinUpgrades['cabin_chest'] = true;
    forgedState.inventory.push({
      instanceId: 'rod_hacked_999',
      itemId: 'rod_carp_heavy_390',
      category: 'rod',
      quantity: 1,
      durability: 1,
      storedIn: 'backpack',
    });
    forgedState.keepnet.push({
      id: 777,
      speciesId: 'carp',
      weightKg: 14.5,
      lengthCm: 90,
      caughtDay: 1,
      caughtWaterbodyId: 'chiganak',
      isTrophy: true,
      usedAsLiveBait: false,
      smoked: true,
    });

    // 1. Forged /init cannot mint money, items, upgrades, or fish
    const initRes = await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sid,
        playerName: 'Хакер2',
        summary: {
          money: 8_888_888, simDay: 1, simHour: 6, currentNodeId: 'spot_chiganak',
          totalCaughtCount: 1, keepnetCount: 1, personalBestWeightKg: 14.5, personalBestSpeciesId: 'carp', saveVersion: 1,
        },
        state: forgedState,
      }),
    });
    const initJson = (await initRes.json()) as {
      sessionSecret: string;
      session: { money: number; keepnetCount: number };
      economy: { money: number; cabinUpgrades: Record<string, boolean>; inventory: Array<{ itemId: string; quantity: number }>; keepnet: unknown[] };
    };
    expect(initJson.session.money).toBe(350);
    expect(initJson.economy.money).toBe(350);
    expect(initJson.economy.cabinUpgrades['cabin_smoker']).toBe(false);
    expect(initJson.economy.cabinUpgrades['cabin_chest']).toBe(false);
    expect(initJson.economy.inventory.some((i) => i.itemId === 'rod_carp_heavy_390')).toBe(false);
    expect(initJson.economy.keepnet.length).toBe(0);

    // 2. Forged /sync: inflate existing maggot qty (35 -> 9999) + decrease worm qty legitimately (30 -> 28) + forge money
    const maggot = forgedState.inventory.find((i) => i.itemId === 'maggot')!;
    const worm = forgedState.inventory.find((i) => i.itemId === 'worm')!;
    maggot.quantity = 9999;
    worm.quantity = 28;
    const syncRes = await fetch(`${baseUrl}/api/sessions/${sid}/sync`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Session-Secret': initJson.sessionSecret },
      body: JSON.stringify({
        summary: {
          money: 9_999_999, simDay: 1, simHour: 7, currentNodeId: 'spot_chiganak',
          totalCaughtCount: 1, keepnetCount: 1, personalBestWeightKg: 14.5, personalBestSpeciesId: 'carp', saveVersion: 1,
        },
        state: forgedState,
      }),
    });
    expect(syncRes.status).toBe(200);
    const syncJson = (await syncRes.json()) as {
      session: { money: number };
      economy: { money: number; inventory: Array<{ itemId: string; quantity: number }>; keepnet: unknown[]; cabinUpgrades: Record<string, boolean> };
    };
    expect(syncJson.session.money).toBe(350);
    expect(syncJson.economy.money).toBe(350);
    expect(syncJson.economy.inventory.find((i) => i.itemId === 'maggot')?.quantity).toBe(35); // Clamped! Cannot increase!
    expect(syncJson.economy.inventory.find((i) => i.itemId === 'worm')?.quantity).toBe(28); // Legitimate decrease allowed!
    expect(syncJson.economy.inventory.some((i) => i.itemId === 'rod_carp_heavy_390')).toBe(false);
    expect(syncJson.economy.cabinUpgrades['cabin_smoker']).toBe(false);
    expect(syncJson.economy.keepnet.length).toBe(0);

    // 3. Forged /auth/register cannot inject money
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sid,
        username: 'ЧестныйРыбак',
        password: 'password123',
        summary: {
          money: 500_000, simDay: 1, simHour: 7, currentNodeId: 'spot_chiganak',
          totalCaughtCount: 0, keepnetCount: 0, personalBestWeightKg: 0, personalBestSpeciesId: null, saveVersion: 1,
        },
        state: forgedState,
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as { authToken: string; economy: { money: number } };
    expect(regJson.economy.money).toBe(350);

    // 4. Registered session rejects unauthorized sync/economy without Bearer authToken
    const unauthBuy = await fetch(`${baseUrl}/api/economy/${sid}/buy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Secret': initJson.sessionSecret },
      body: JSON.stringify({ category: 'bait', itemId: 'bread' }),
    });
    expect(unauthBuy.status).toBe(401);

    const unauthSync = await fetch(`${baseUrl}/api/sessions/${sid}/sync`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: {
          money: 350, simDay: 1, simHour: 8, currentNodeId: 'spot_chiganak',
          totalCaughtCount: 0, keepnetCount: 0, personalBestWeightKg: 0, personalBestSpeciesId: null, saveVersion: 1,
        },
      }),
    });
    expect(unauthSync.status).toBe(401);

    // Authorized with Bearer token succeeds
    const authBuy = await fetch(`${baseUrl}/api/economy/${sid}/buy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regJson.authToken}` },
      body: JSON.stringify({ category: 'bait', itemId: 'bread' }),
    });
    expect(authBuy.status).toBe(200);
    const authBuyJson = (await authBuy.json()) as { ok: boolean; spent: number; economy: { money: number } };
    expect(authBuyJson.spent).toBe(20);
    expect(authBuyJson.economy.money).toBe(330);
  });

  it('prevents concurrent race-condition double-spend attacks when buying simultaneously', async () => {
    const sid = '33333333-cccc-4333-8333-333333333333';
    const initRes = await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid, playerName: 'Гонщик' }),
    });
    const initJson = (await initRes.json()) as { sessionSecret: string };

    // 350 ₽ balance -> rod_bamboo_old costs 120 ₽ -> max 2 rods can be bought (240 ₽ spent, 110 ₽ left)
    const attempts = Array.from({ length: 6 }, () =>
      fetch(`${baseUrl}/api/economy/${sid}/buy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Secret': initJson.sessionSecret },
        body: JSON.stringify({ category: 'rod', itemId: 'rod_bamboo_old' }),
      }).then((r) => r.json() as Promise<{ ok: boolean; error?: string; economy: { money: number } }>),
    );
    const results = await Promise.all(attempts);
    const succeeded = results.filter((r) => r.ok);
    const failed = results.filter((r) => !r.ok);

    expect(succeeded.length).toBe(2);
    expect(failed.length).toBe(4);
    expect(failed.every((f) => f.error === 'NOT_ENOUGH_MONEY')).toBe(true);

    const ecoRes = await fetch(`${baseUrl}/api/economy/${sid}`, {
      headers: { 'X-Session-Secret': initJson.sessionSecret },
    });
    const ecoJson = (await ecoRes.json()) as { economy: { money: number; inventory: Array<{ itemId: string }> } };
    expect(ecoJson.economy.money).toBe(110);
    // 1 starter rod_bamboo_old + 2 purchased = 3 total
    expect(ecoJson.economy.inventory.filter((i) => i.itemId === 'rod_bamboo_old').length).toBe(3);
  });

  it('rejects guest session hijacking when X-Session-Secret is missing or wrong', async () => {
    const sid = '44444444-dddd-4444-8444-444444444444';
    await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid, playerName: 'Жертва' }),
    });

    const hijackNoSecret = await fetch(`${baseUrl}/api/economy/${sid}/buy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'bait', itemId: 'bread' }),
    });
    expect(hijackNoSecret.status).toBe(401);

    const hijackWrongSecret = await fetch(`${baseUrl}/api/economy/${sid}/buy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Secret': 'wrong-secret' },
      body: JSON.stringify({ category: 'bait', itemId: 'bread' }),
    });
    expect(hijackWrongSecret.status).toBe(401);
  });

  it('rejects fake fish sales, impossible fish weights, and unauthorized smoking, while supporting valid full economy cycle', async () => {
    const kv = new MemoryKv();
    const manager = new SessionManager({ apiBaseUrl: baseUrl, kv, fetchFn: (u, i) => fetch(u, i) });
    const state = createInitialGameState(catalogs, waterbodies, 303);
    await manager.bootstrap(state);

    // 1. Fake fish in local keepnet cannot be sold on server
    const fakeFish: KeepnetFish = {
      id: 999,
      speciesId: 'carp',
      weightKg: 12,
      lengthCm: 80,
      caughtDay: 1,
      caughtWaterbodyId: 'chiganak',
      isTrophy: true,
      usedAsLiveBait: false,
      smoked: false,
    };
    state.keepnet.push(fakeFish);
    const fakeSell = await manager.economy.sellFish(state, 999);
    expect(fakeSell.ok).toBe(false);
    expect(state.player.money).toBe(350);
    expect(state.keepnet.length).toBe(0); // Reconciled! Fake fish purged!

    // 2. Impossible 50 kg bleak rejected on both economy catch AND multiplayer leaderboard event
    const impossibleCatch = await manager.economy.registerCatch(state, {
      ...fakeFish,
      id: 1,
      speciesId: 'bleak',
      weightKg: 50,
    });
    expect(impossibleCatch.ok).toBe(false);
    if (!impossibleCatch.ok) expect(impossibleCatch.reason).toBe('WEIGHT_OUT_OF_RANGE');

    const mpFake = await fetch(`${baseUrl}/api/multiplayer/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: manager.meta.sessionId,
        playerName: 'Хакер',
        eventKind: 'trophy',
        nodeId: 'spot_chiganak',
        waterbodyId: 'chiganak',
        speciesId: 'bleak',
        weightKg: 50,
        message: 'fake bleak',
      }),
    });
    expect(mpFake.status).toBe(400);

    // 3. Valid catch -> cannot smoke without cabin_smoker -> sell -> earn server-computed price
    const realCatch: KeepnetFish = {
      id: 1,
      speciesId: 'zander',
      weightKg: 5.0, // Trophy zander (trophyWeightKg = 4.5, pricePerKg = 240 -> 5 * 240 * 1.45 = 1740 ₽)
      lengthCm: 76,
      caughtDay: 1,
      caughtWaterbodyId: 'ostroluchka_2',
      isTrophy: true,
      usedAsLiveBait: false,
      smoked: false,
    };
    const regCatch = await manager.economy.registerCatch(state, realCatch);
    expect(regCatch.ok).toBe(true);
    expect(state.keepnet.length).toBe(1);

    const smokeWithoutUpgrade = await manager.economy.smokeFish(state, 1);
    expect(smokeWithoutUpgrade.ok).toBe(false);
    if (!smokeWithoutUpgrade.ok) expect(smokeWithoutUpgrade.reason).toBe('SMOKER_REQUIRED');

    const expectedZanderPrice = getFishSellPrice(realCatch, catalogs);
    const sellRes = await manager.economy.sellFish(state, 1);
    expect(sellRes.ok).toBe(true);
    if (sellRes.ok) expect(sellRes.earned).toBe(expectedZanderPrice);
    expect(state.player.money).toBe(350 + expectedZanderPrice);

    // 4. Buy cabin_stove (900 ₽) and verify server deducts 900 ₽ & blocks duplicate purchase
    const upgRes = await manager.economy.buyCabinUpgrade(state, 'cabin_stove');
    expect(upgRes.ok).toBe(true);
    expect(state.player.money).toBe(350 + expectedZanderPrice - 900);
    expect(state.cabinUpgrades['cabin_stove']).toBe(true);

    const dupUpg = await manager.economy.buyCabinUpgrade(state, 'cabin_stove');
    expect(dupUpg.ok).toBe(false);
    if (!dupUpg.ok) expect(dupUpg.reason).toBe('ALREADY_OWNED');

    // 5. Daily starter kit (float or feeder) enforced server-side with shared 1/day cooldown
    const kit1 = await manager.economy.claimDailyKit(state, 'feeder');
    expect(kit1.ok).toBe(true);
    if (kit1.ok) {
      expect(kit1.kitId).toBe('feeder');
      expect(kit1.grantedRod).toBe(true);
    }
    expect(state.inventory.some((i) => i.category === 'rod' && i.itemId === 'rod_feeder_free')).toBe(true);
    expect(state.inventory.some((i) => i.category === 'feeder_weight' && i.itemId === 'feeder_spring_40')).toBe(true);
    expect(state.rigSlots[1].rodInstanceId).toBeTruthy();
    expect(state.rigSlots[1].rigMode).toBe('feeder');

    const kit2 = await manager.economy.claimDailyKit(state, 'float');
    expect(kit2.ok).toBe(false);
    if (!kit2.ok) expect(kit2.reason).toBe('COOLDOWN_ACTIVE');

    // Next day: can choose float kit
    state.player.simDay += 1;
    const kit3 = await manager.economy.claimDailyKit(state, 'float');
    expect(kit3.ok).toBe(true);
    if (kit3.ok) {
      expect(kit3.kitId).toBe('float');
      expect(kit3.grantedRod).toBe(false);
    }
  });

  it('fails closed on /api/admin/sessions/:id/grant when ADMIN_TOKEN is unset and requires valid token when set', async () => {
    const sid = '55555555-eeee-4555-8555-555555555555';
    await fetch(`${openBaseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid, playerName: 'Тест' }),
    });
    const noConfigRes = await fetch(`${openBaseUrl}/api/admin/sessions/${sid}/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 50_000 }),
    });
    expect(noConfigRes.status).toBe(403);

    await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid, playerName: 'Тест2' }),
    });
    const unauthGrant = await fetch(`${baseUrl}/api/admin/sessions/${sid}/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 50_000 }),
    });
    expect(unauthGrant.status).toBe(401);

    const authGrant = await fetch(`${baseUrl}/api/admin/sessions/${sid}/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminToken },
      body: JSON.stringify({ amount: 5000 }),
    });
    expect(authGrant.status).toBe(200);
    const grantJson = (await authGrant.json()) as { money: number; economy: { money: number } };
    expect(grantJson.money).toBe(5350);
    expect(grantJson.economy.money).toBe(5350);
  });

  it('blocks offline/network-blocked bypasses: unreachable server rejects purchases without mutating local inventory', async () => {
    const kv = new MemoryKv();
    const failingFetch = async (): Promise<Response> => { throw new Error('OFFLINE'); };
    const manager = new SessionManager({ apiBaseUrl: 'http://offline.invalid', kv, fetchFn: failingFetch });
    const state = createInitialGameState(catalogs, waterbodies, 404);
    state.player.money = 999_999; // Local tamper + network offline bypass attempt

    const res = await manager.economy.buyShopItem(state, 'rod', 'rod_carp_heavy_390');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('SERVER_UNAVAILABLE');
    expect(state.inventory.some((i) => i.itemId === 'rod_carp_heavy_390')).toBe(false);
  });
});
