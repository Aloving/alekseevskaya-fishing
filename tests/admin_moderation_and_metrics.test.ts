import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthRateGuard } from '../server/authRateGuard';
import { InMemoryMultiplayerStore } from '../server/inMemoryMultiplayerStore';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { MultiplayerHub } from '../server/multiplayerHub';
import { createAppHandler } from '../server/router';

describe('Admin Moderation, Alerts Feed, and Server Health Metrics', () => {
  let server: Server;
  let baseUrl = '';
  const adminToken = 'z'.repeat(32);
  const sid1 = '11111111-2222-4333-8444-555555555551';
  const sid2 = '11111111-2222-4333-8444-555555555552';

  beforeAll(async () => {
    const store = new InMemorySessionStore();
    const mpStore = new InMemoryMultiplayerStore();
    const hub = new MultiplayerHub();
    const handler = createAppHandler(store, {
      adminToken,
      multiplayerStore: mpStore,
      hub,
      authGuard: new AuthRateGuard({
        registerPerIp: { max: 20, windowMs: 60_000 },
        loginPerIp: { max: 20, windowMs: 60_000 },
        loginFailuresPerUser: { max: 2, windowMs: 60_000 },
      }),
    });
    server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const adminHeaders = { 'x-admin-token': adminToken, 'Content-Type': 'application/json' };

  it('supports chat inspection, message deletion, persistent mutes, and unmuting', async () => {
    // Post two messages
    const m1 = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid1, playerName: 'Спамер', nodeId: 'spot_chiganak', text: 'Первый тест' }),
    });
    expect(m1.status).toBe(201);
    const m1Json = (await m1.json()) as { message: { id: number } };

    // Admin lists chat
    const list1 = await fetch(`${baseUrl}/api/admin/chat`, { headers: adminHeaders });
    expect(list1.status).toBe(200);
    const list1Json = (await list1.json()) as { messages: Array<{ id: number }>; mutes: unknown[] };
    expect(list1Json.messages.some((m) => m.id === m1Json.message.id)).toBe(true);

    // Admin deletes message
    const del = await fetch(`${baseUrl}/api/admin/chat/${m1Json.message.id}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    expect(del.status).toBe(200);

    // Admin mutes sid1 for 30 minutes
    const mute = await fetch(`${baseUrl}/api/admin/mute`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ sessionId: sid1, playerName: 'Спамер', minutes: 30, reason: 'флуд' }),
    });
    expect(mute.status).toBe(200);

    // Muted player cannot chat -> 403 CHAT_MUTED
    const blocked = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid1, playerName: 'Спамер', nodeId: 'spot_chiganak', text: 'После мута' }),
    });
    expect(blocked.status).toBe(403);
    const blockedJson = (await blocked.json()) as { error: string; reason: string };
    expect(blockedJson.error).toBe('CHAT_MUTED');
    expect(blockedJson.reason).toBe('флуд');

    // Admin unmutes sid1 -> can chat again
    const unmute = await fetch(`${baseUrl}/api/admin/mute/${sid1}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    expect(unmute.status).toBe(200);

    const afterUnmute = await fetch(`${baseUrl}/api/multiplayer/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid1, playerName: 'Спамер', nodeId: 'spot_chiganak', text: 'Снова пишу' }),
    });
    expect(afterUnmute.status).toBe(201);
  });

  it('exposes process/DB health metrics and security alerts feed in /api/admin/activity', async () => {
    // Trigger one unauthorized admin attempt
    const unauth = await fetch(`${baseUrl}/api/admin/chat`);
    expect(unauth.status).toBe(401);

    const res = await fetch(`${baseUrl}/api/admin/activity?minutes=60`, { headers: adminHeaders });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      system: { uptimeSec: number; memory: { rssMb: number; heapUsedMb: number }; db: { ok: boolean; latencyMs: number | null } };
      live: { alertsLast15m: number; recentAlerts: Array<{ kind: string; status: number }> };
    };
    expect(data.system.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(data.system.memory.rssMb).toBeGreaterThan(0);
    expect(data.system.db.ok).toBe(true);
    expect(typeof data.system.db.latencyMs).toBe('number');
    expect(data.live.alertsLast15m).toBeGreaterThanOrEqual(2);
    expect(data.live.recentAlerts.some((a) => a.kind === 'admin_auth_fail')).toBe(true);
    expect(data.live.recentAlerts.some((a) => a.kind === 'chat_muted')).toBe(true);
  });

  it('deletes a session and its registered account on DELETE /api/admin/sessions/:id', async () => {
    await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid2, playerName: 'Удаляемый' }),
    });
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid2, username: 'DeleteMeUser', password: 'password-1234' }),
    });
    expect(reg.status).toBe(201);

    const del = await fetch(`${baseUrl}/api/admin/sessions/${sid2}?deleteAccount=true`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    expect(del.status).toBe(200);
    const delJson = (await del.json()) as { ok: boolean; deletedSession: boolean; deletedAccountId: string | null };
    expect(delJson.deletedSession).toBe(true);
    expect(delJson.deletedAccountId).toBeTruthy();

    // Login no longer works after cascade account deletion
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'DeleteMeUser', password: 'password-1234' }),
    });
    expect(login.status).toBe(401);
  });
});
