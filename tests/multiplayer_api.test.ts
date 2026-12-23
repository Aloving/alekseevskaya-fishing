import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../server/authCrypto';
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
      body: JSON.stringify({ sessionId: sid1, playerName: 'Щукарь-1111', currentNodeId: 'spot_chiganak', screen: 'fishing', simDay: 1, simHour: 6.5 }),
    });
    const res2 = await fetch(`${baseUrl}/api/multiplayer/heartbeat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid2, playerName: 'Карасятник-2222', currentNodeId: 'spot_chiganak', screen: 'fishing', simDay: 1, simHour: 8.0 }),
    });
    const d2 = (await res2.json()) as { onlinePlayers: Array<{ sessionId: string }>; nearbyPlayers: Array<{ sessionId: string }> };
    expect(d2.onlinePlayers.length).toBe(2);
    expect(d2.nearbyPlayers.map((p) => p.sessionId)).toEqual([sid1]);

    // Player 3 at same spot but deep night (23:00 vs 06:30) -> NOT nearby
    const res3 = await fetch(`${baseUrl}/api/multiplayer/heartbeat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid3, playerName: 'Ночник-3333', currentNodeId: 'spot_chiganak', screen: 'fishing', simDay: 1, simHour: 23.0 }),
    });
    const d3 = (await res3.json()) as { onlinePlayers: Array<{ sessionId: string }>; nearbyPlayers: Array<{ sessionId: string }> };
    expect(d3.onlinePlayers.length).toBe(3);
    expect(d3.nearbyPlayers.length).toBe(0);
  });

  it('allows both guest and registered chat, and supports painless registration/login', async () => {
    // Missing sessionId without auth token is rejected with 400
    const badChat = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Без сессии', nodeId: 'spot_chiganak', simHour: 6 }),
    });
    expect(badChat.status).toBe(400);

    // Guest with valid sessionId can chat openly
    const guestChat = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid2, playerName: 'Гость-Рыбак', text: 'Привет всем!', nodeId: 'spot_chiganak', simHour: 6 }),
    });
    expect(guestChat.status).toBe(201);
    const gcJson = (await guestChat.json()) as { ok: boolean; message: { playerName: string; accountId: string | null; text: string } };
    expect(gcJson.ok).toBe(true);
    expect(gcJson.message.playerName).toBe('Гость-Рыбак');
    expect(gcJson.message.accountId).toBeNull();
    expect(gcJson.message.text).toBe('Привет всем!');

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
      body: JSON.stringify({ text: 'Клюёт отлично!', nodeId: 'spot_chiganak', simHour: 6.5 }),
    });
    expect(chatRes.status).toBe(201);
  });

  it('maintains independent waterbody fish pools and tracks catch impact & admin simulation', async () => {
    const beforeRes = await fetch(`${baseUrl}/api/admin/ecosystem`);
    expect(beforeRes.status).toBe(200);
    const before = (await beforeRes.json()) as {
      pools: Array<{ waterbodyId: string; totalBiomassKg: number; totalCaughtCount: number }>;
    };
    expect(before.pools.length).toBe(7);
    const os2Before = before.pools.find((p) => p.waterbodyId === 'ostroluchka_2')!;
    const chBefore = before.pools.find((p) => p.waterbodyId === 'chiganak')!;

    // Catch a bream on ostroluchka_2
    const evRes = await fetch(`${baseUrl}/api/multiplayer/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sid1, playerName: 'ИванРыбак', eventKind: 'catch',
        nodeId: 'spot_ostroluchka_2', waterbodyId: 'ostroluchka_2',
        speciesId: 'bream', weightKg: 1.4, message: 'поймал Лещ 1.40 кг',
      }),
    });
    expect(evRes.status).toBe(201);

    // Log a rod break event
    const brkRes = await fetch(`${baseUrl}/api/multiplayer/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sid2, playerName: 'Карасятник-2222', eventKind: 'rod_break',
        nodeId: 'spot_ostroluchka_2', waterbodyId: 'ostroluchka_2',
        message: 'сломал удилище!',
      }),
    });
    expect(brkRes.status).toBe(201);

    const afterRes = await fetch(`${baseUrl}/api/admin/ecosystem`);
    const after = (await afterRes.json()) as {
      pools: Array<{ waterbodyId: string; totalBiomassKg: number; totalCaughtCount: number; simDay: number }>;
      recentCatchLog: Array<{ waterbodyId: string; speciesId: string }>;
    };
    const os2After = after.pools.find((p) => p.waterbodyId === 'ostroluchka_2')!;
    const chAfter = after.pools.find((p) => p.waterbodyId === 'chiganak')!;

    expect(os2After.totalCaughtCount).toBe(os2Before.totalCaughtCount + 1);
    expect(os2After.totalBiomassKg).toBeLessThan(os2Before.totalBiomassKg);
    // Other waterbody stays strictly untouched
    expect(chAfter.totalBiomassKg).toBe(chBefore.totalBiomassKg);
    expect(chAfter.totalCaughtCount).toBe(0);
    expect(after.recentCatchLog[0]?.speciesId).toBe('bream');

    // Admin simulation tick advances days
    const tickRes = await fetch(`${baseUrl}/api/admin/ecosystem/tick`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days: 7 }),
    });
    expect(tickRes.status).toBe(200);
    const ticked = (await tickRes.json()) as { pools: Array<{ waterbodyId: string; simDay: number }> };
    expect(ticked.pools.find((p) => p.waterbodyId === 'ostroluchka_2')!.simDay).toBeGreaterThan(7);

    // Admin reset restores ostroluchka_2
    const resetRes = await fetch(`${baseUrl}/api/admin/ecosystem/ostroluchka_2/reset`, { method: 'POST' });
    expect(resetRes.status).toBe(200);
    const reset = (await resetRes.json()) as { pools: Array<{ waterbodyId: string; totalCaughtCount: number; simDay: number }> };
    expect(reset.pools.find((p) => p.waterbodyId === 'ostroluchka_2')!.totalCaughtCount).toBe(0);
    expect(reset.pools.find((p) => p.waterbodyId === 'ostroluchka_2')!.simDay).toBe(1);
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
      { sessionId: a1, playerName: 'Лидер1', waterbodyId: 'chiganak_oxbow', speciesId: 'carp', weightKg: 6.4 },
      { sessionId: a1, playerName: 'Лидер1', waterbodyId: 'ostroluchka_2', speciesId: 'roach', weightKg: 0.45 },
      { sessionId: a2, playerName: 'Лидер2', waterbodyId: 'ostroluchka_2', speciesId: 'pike', weightKg: 5.2 },
      { sessionId: a2, playerName: 'Лидер2', waterbodyId: 'chiganak', speciesId: 'roach', weightKg: 0.85 },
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
    expect(lb.speciesRecords.find((s) => s.speciesId === 'pike')?.playerName).toBe('Лидер2');
    expect(lb.topAnglers.some((a) => a.playerName === 'Лидер1')).toBe(true);
    expect(lb.topAnglers.some((a) => a.playerName === 'Лидер2')).toBe(true);
  });

  it('marks regular accounts as non-admin and seeded admin accounts as isAdmin=true across login and /api/auth/me', async () => {
    const seeded = await mpStore.ensureAdminAccount({
      username: 'admin',
      usernameLower: 'admin',
      passwordHash: hashPassword('admin1234'),
    });
    expect(seeded.created).toBe(true);
    const seededAgain = await mpStore.ensureAdminAccount({
      username: 'admin',
      usernameLower: 'admin',
      passwordHash: hashPassword('admin1234'),
    });
    expect(seededAgain.created).toBe(false);

    // Regular user login has isAdmin=false
    const regLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ИванРыбак', password: 'secret' }),
    });
    expect(regLogin.status).toBe(200);
    const regJson = (await regLogin.json()) as { authToken: string; account: { isAdmin: boolean } };
    expect(regJson.account.isAdmin).toBe(false);

    const regMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regJson.authToken}` },
    });
    expect(regMe.status).toBe(200);
    const regMeJson = (await regMe.json()) as { account: { isAdmin: boolean } };
    expect(regMeJson.account.isAdmin).toBe(false);

    // Admin login has isAdmin=true
    const admLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin1234' }),
    });
    expect(admLogin.status).toBe(200);
    const admJson = (await admLogin.json()) as { authToken: string; account: { username: string; isAdmin: boolean } };
    expect(admJson.account.username).toBe('admin');
    expect(admJson.account.isAdmin).toBe(true);

    const admMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${admJson.authToken}` },
    });
    expect(admMe.status).toBe(200);
    const admMeJson = (await admMe.json()) as { account: { isAdmin: boolean } };
    expect(admMeJson.account.isAdmin).toBe(true);
  });

  it('isolates chat messages and network log events per location across state and SSE streams', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ИванРыбак', password: 'secret' }),
    });
    expect(loginRes.status).toBe(200);
    const { authToken } = (await loginRes.json()) as { authToken: string };

    // Post location-specific chat & events on two distinct spots
    const chatA = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ text: 'Чат на Чиганаке', nodeId: 'spot_chiganak', simHour: 7.0 }),
    });
    expect(chatA.status).toBe(201);

    const chatB = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ text: 'Чат на Остролучке 1', nodeId: 'spot_ostroluchka_1', simHour: 7.5 }),
    });
    expect(chatB.status).toBe(201);

    await fetch(`${baseUrl}/api/multiplayer/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sid1, playerName: 'ИванРыбак', eventKind: 'catch',
        nodeId: 'spot_chiganak', waterbodyId: 'chiganak',
        speciesId: 'crucian', weightKg: 0.42, message: 'поймал Карась 0.42 кг',
      }),
    });
    await fetch(`${baseUrl}/api/multiplayer/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sid2, playerName: 'Карасятник-2222', eventKind: 'line_break',
        nodeId: 'spot_ostroluchka_1', waterbodyId: 'ostroluchka_1',
        message: 'обрыв лески/поводка',
      }),
    });

    // State query scoped by nodeId returns only that location's chat and events
    const stA = (await (await fetch(`${baseUrl}/api/multiplayer/state?nodeId=spot_chiganak`)).json()) as {
      chatMessages: Array<{ nodeId: string; text: string }>;
      networkEvents: Array<{ nodeId: string; message: string }>;
    };
    expect(stA.chatMessages.length).toBeGreaterThan(0);
    expect(stA.chatMessages.every((m) => m.nodeId === 'spot_chiganak')).toBe(true);
    expect(stA.chatMessages.some((m) => m.text === 'Чат на Чиганаке')).toBe(true);
    expect(stA.chatMessages.some((m) => m.text === 'Чат на Остролучке 1')).toBe(false);
    expect(stA.networkEvents.length).toBeGreaterThan(0);
    expect(stA.networkEvents.every((e) => e.nodeId === 'spot_chiganak')).toBe(true);
    expect(stA.networkEvents.some((e) => e.message.includes('Карась'))).toBe(true);

    const stB = (await (await fetch(`${baseUrl}/api/multiplayer/state?nodeId=spot_ostroluchka_1`)).json()) as {
      chatMessages: Array<{ nodeId: string; text: string }>;
      networkEvents: Array<{ nodeId: string; message: string }>;
    };
    expect(stB.chatMessages.every((m) => m.nodeId === 'spot_ostroluchka_1')).toBe(true);
    expect(stB.chatMessages.some((m) => m.text === 'Чат на Остролучке 1')).toBe(true);
    expect(stB.chatMessages.some((m) => m.text === 'Чат на Чиганаке')).toBe(false);
    expect(stB.networkEvents.every((e) => e.nodeId === 'spot_ostroluchka_1')).toBe(true);
    expect(stB.networkEvents.some((e) => e.message === 'обрыв лески/поводка')).toBe(true);

    // Live SSE streams subscribed to different locations receive only their own location's broadcasts
    const acA = new AbortController();
    const acB = new AbortController();
    const decoder = new TextDecoder();
    const resA = await fetch(`${baseUrl}/api/multiplayer/stream?nodeId=spot_chiganak`, { signal: acA.signal });
    const resB = await fetch(`${baseUrl}/api/multiplayer/stream?nodeId=spot_ostroluchka_1`, { signal: acB.signal });
    const readerA = resA.body!.getReader();
    const readerB = resB.body!.getReader();

    let bufA = '';
    let bufB = '';
    const readUntil = async (
      reader: ReadableStreamDefaultReader<Uint8Array>,
      getBuf: () => string,
      setBuf: (v: string) => void,
      needle: string,
    ): Promise<void> => {
      const deadline = Date.now() + 2000;
      while (!getBuf().includes(needle) && Date.now() < deadline) {
        const chunk = await reader.read();
        if (chunk.done) break;
        setBuf(getBuf() + decoder.decode(chunk.value, { stream: true }));
      }
    };

    try {
      await readUntil(readerA, () => bufA, (v) => { bufA = v; }, 'event: snapshot');
      await readUntil(readerB, () => bufB, (v) => { bufB = v; }, 'event: snapshot');
      expect(bufA).toContain('Чат на Чиганаке');
      expect(bufA).not.toContain('Чат на Остролучке 1');
      expect(bufB).toContain('Чат на Остролучке 1');
      expect(bufB).not.toContain('Чат на Чиганаке');

      // Live chat + event on spot_ostroluchka_1 should reach stream B only
      await fetch(`${baseUrl}/api/multiplayer/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ text: 'Свежий клёв Остролучка', nodeId: 'spot_ostroluchka_1', simHour: 8.0 }),
      });
      await fetch(`${baseUrl}/api/multiplayer/events`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sid1, playerName: 'ИванРыбак', eventKind: 'catch',
          nodeId: 'spot_chiganak', waterbodyId: 'chiganak',
          speciesId: 'tench', weightKg: 0.95, message: 'поймал Линь 0.95 кг',
        }),
      });

      await readUntil(readerB, () => bufB, (v) => { bufB = v; }, 'Свежий клёв Остролучка');
      await readUntil(readerA, () => bufA, (v) => { bufA = v; }, 'поймал Линь 0.95 кг');

      expect(bufB).toContain('Свежий клёв Остролучка');
      expect(bufB).not.toContain('поймал Линь 0.95 кг');
      expect(bufA).toContain('поймал Линь 0.95 кг');
      expect(bufA).not.toContain('Свежий клёв Остролучка');
    } finally {
      acA.abort();
      acB.abort();
      await readerA.cancel().catch(() => {});
      await readerB.cancel().catch(() => {});
    }
  });
});
