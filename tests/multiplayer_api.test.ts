import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InMemoryMultiplayerStore } from '../server/inMemoryMultiplayerStore';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { MultiplayerHub } from '../server/multiplayerHub';
import { createAppHandler } from '../server/router';

describe('Multiplayer API: Presence, Painless Auth, Chat, Network Log & Shared Pools', () => {
  let server: Server;
  let baseUrl = '';
  const mpStore = new InMemoryMultiplayerStore();
  const hub = new MultiplayerHub();
  const sid1 = '11111111-1111-4111-8111-111111111111';
  const sid2 = '22222222-2222-4222-8222-222222222222';
  const sid3 = '33333333-3333-4333-8333-333333333333';

  beforeAll(async () => {
    const handler = createAppHandler(new InMemorySessionStore(), { multiplayerStore: mpStore, hub });
    server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    hub.stopTimers();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('tracks nearby players only when same location and compatible time', async () => {
    await fetch(`${baseUrl}/api/multiplayer/heartbeat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid1, playerName: 'Щукарь-1111', currentNodeId: 'spot_buzuluk_bridge', screen: 'fishing', simDay: 1, simHour: 6.5 }),
    });
    const res2 = await fetch(`${baseUrl}/api/multiplayer/heartbeat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid2, playerName: 'Карасятник-2222', currentNodeId: 'spot_buzuluk_bridge', screen: 'fishing', simDay: 1, simHour: 8.0 }),
    });
    const d2 = (await res2.json()) as { onlinePlayers: Array<{ sessionId: string }>; nearbyPlayers: Array<{ sessionId: string }> };
    expect(d2.onlinePlayers.length).toBe(2);
    expect(d2.nearbyPlayers.map((p) => p.sessionId)).toEqual([sid1]);

    // Player 3 at same spot but deep night (23:00 vs 06:30) -> NOT nearby
    const res3 = await fetch(`${baseUrl}/api/multiplayer/heartbeat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid3, playerName: 'Ночник-3333', currentNodeId: 'spot_buzuluk_bridge', screen: 'fishing', simDay: 1, simHour: 23.0 }),
    });
    const d3 = (await res3.json()) as { onlinePlayers: Array<{ sessionId: string }>; nearbyPlayers: Array<{ sessionId: string }> };
    expect(d3.onlinePlayers.length).toBe(3);
    expect(d3.nearbyPlayers.length).toBe(0);
  });

  it('blocks guest chat (403), supports painless registration/login, and allows registered chat', async () => {
    const guestChat = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Привет!', nodeId: 'spot_buzuluk_bridge', simHour: 6 }),
    });
    expect(guestChat.status).toBe(403);
    const gcJson = (await guestChat.json()) as { error: string };
    expect(gcJson.error).toBe('REGISTRATION_REQUIRED');

    const reg1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid1, username: 'ИванРыбак', password: 'secret', state: { version: 1, marker: 'p1' } }),
    });
    expect(reg1.status).toBe(201);
    const r1Json = (await reg1.json()) as { ok: boolean; authToken: string; account: { username: string } };
    expect(r1Json.account.username).toBe('ИванРыбак');

    // Duplicate username rejected with 409
    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid2, username: 'иванрыбак', password: 'other' }),
    });
    expect(dup.status).toBe(409);

    // Login restores state
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ИванРыбак', password: 'secret' }),
    });
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as { authToken: string; remoteState: { marker: string } };
    expect(loginJson.remoteState.marker).toBe('p1');

    // Registered chat succeeds
    const chatRes = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginJson.authToken}` },
      body: JSON.stringify({ text: 'Клюёт отлично!', nodeId: 'spot_buzuluk_bridge', simHour: 6.5 }),
    });
    expect(chatRes.status).toBe(201);
  });

  it('maintains independent waterbody fish pools and tracks catch impact & admin simulation', async () => {
    const beforeRes = await fetch(`${baseUrl}/api/admin/ecosystem`);
    expect(beforeRes.status).toBe(200);
    const before = (await beforeRes.json()) as {
      pools: Array<{ waterbodyId: string; totalBiomassKg: number; totalCaughtCount: number }>;
    };
    expect(before.pools.length).toBe(4);
    const bzBefore = before.pools.find((p) => p.waterbodyId === 'buzuluk_bridge')!;
    const tsBefore = before.pools.find((p) => p.waterbodyId === 'tsaplino_lake')!;

    // Catch a bream on buzuluk_bridge
    const evRes = await fetch(`${baseUrl}/api/multiplayer/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sid1, playerName: 'ИванРыбак', eventKind: 'catch',
        nodeId: 'spot_buzuluk_bridge', waterbodyId: 'buzuluk_bridge',
        speciesId: 'bream', weightKg: 1.4, message: 'поймал Лещ 1.40 кг',
      }),
    });
    expect(evRes.status).toBe(201);

    // Log a rod break event
    const brkRes = await fetch(`${baseUrl}/api/multiplayer/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sid2, playerName: 'Карасятник-2222', eventKind: 'rod_break',
        nodeId: 'spot_buzuluk_bridge', waterbodyId: 'buzuluk_bridge',
        message: 'сломал удилище!',
      }),
    });
    expect(brkRes.status).toBe(201);

    const afterRes = await fetch(`${baseUrl}/api/admin/ecosystem`);
    const after = (await afterRes.json()) as {
      pools: Array<{ waterbodyId: string; totalBiomassKg: number; totalCaughtCount: number; simDay: number }>;
      recentCatchLog: Array<{ waterbodyId: string; speciesId: string }>;
    };
    const bzAfter = after.pools.find((p) => p.waterbodyId === 'buzuluk_bridge')!;
    const tsAfter = after.pools.find((p) => p.waterbodyId === 'tsaplino_lake')!;

    expect(bzAfter.totalCaughtCount).toBe(bzBefore.totalCaughtCount + 1);
    expect(bzAfter.totalBiomassKg).toBeLessThan(bzBefore.totalBiomassKg);
    // Other waterbody stays strictly untouched
    expect(tsAfter.totalBiomassKg).toBe(tsBefore.totalBiomassKg);
    expect(tsAfter.totalCaughtCount).toBe(0);
    expect(after.recentCatchLog[0]?.speciesId).toBe('bream');

    // Admin simulation tick advances days
    const tickRes = await fetch(`${baseUrl}/api/admin/ecosystem/tick`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days: 7 }),
    });
    expect(tickRes.status).toBe(200);
    const ticked = (await tickRes.json()) as { pools: Array<{ waterbodyId: string; simDay: number }> };
    expect(ticked.pools.find((p) => p.waterbodyId === 'buzuluk_bridge')!.simDay).toBeGreaterThan(7);

    // Admin reset restores buzuluk_bridge
    const resetRes = await fetch(`${baseUrl}/api/admin/ecosystem/buzuluk_bridge/reset`, { method: 'POST' });
    expect(resetRes.status).toBe(200);
    const reset = (await resetRes.json()) as { pools: Array<{ waterbodyId: string; totalCaughtCount: number; simDay: number }> };
    expect(reset.pools.find((p) => p.waterbodyId === 'buzuluk_bridge')!.totalCaughtCount).toBe(0);
    expect(reset.pools.find((p) => p.waterbodyId === 'buzuluk_bridge')!.simDay).toBe(1);
  });

  it('aggregates global leaderboard across two accounts and multiple fish species', async () => {
    const a1 = 'aaaaaaaa-1111-4111-8111-111111111111';
    const a2 = 'bbbbbbbb-2222-4222-8222-222222222222';
    await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: a1, username: 'Лидер1', password: 'pw11' }),
    });
    await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: a2, username: 'Лидер2', password: 'pw22' }),
    });

    const catches = [
      { sessionId: a1, playerName: 'Лидер1', waterbodyId: 'tsaplino_lake', speciesId: 'carp', weightKg: 6.4 },
      { sessionId: a1, playerName: 'Лидер1', waterbodyId: 'buzuluk_bridge', speciesId: 'roach', weightKg: 0.45 },
      { sessionId: a2, playerName: 'Лидер2', waterbodyId: 'mokhovets_deep', speciesId: 'zander', weightKg: 5.2 },
      { sessionId: a2, playerName: 'Лидер2', waterbodyId: 'buzuluk_bridge', speciesId: 'roach', weightKg: 0.85 },
    ];
    for (const c of catches) {
      await fetch(`${baseUrl}/api/multiplayer/events`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...c, eventKind: 'catch', nodeId: `spot_${c.waterbodyId}`, message: `поймал ${c.speciesId}` }),
      });
    }

    const lbRes = await fetch(`${baseUrl}/api/leaderboard`);
    expect(lbRes.status).toBe(200);
    const lb = (await lbRes.json()) as {
      topCatches: Array<{ playerName: string; speciesId: string; weightKg: number }>;
      speciesRecords: Array<{ speciesId: string; playerName: string; weightKg: number }>;
      topAnglers: Array<{ playerName: string; totalCaughtCount: number }>;
    };
    expect(lb.topCatches[0]?.speciesId).toBe('carp');
    expect(lb.topCatches[0]?.playerName).toBe('Лидер1');
    expect(lb.speciesRecords.find((s) => s.speciesId === 'roach')?.playerName).toBe('Лидер2');
    expect(lb.speciesRecords.find((s) => s.speciesId === 'zander')?.playerName).toBe('Лидер2');
    expect(lb.topAnglers.some((a) => a.playerName === 'Лидер1')).toBe(true);
    expect(lb.topAnglers.some((a) => a.playerName === 'Лидер2')).toBe(true);
  });
});
