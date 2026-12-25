import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../server/authCrypto';
import { InMemoryMultiplayerStore } from '../server/inMemoryMultiplayerStore';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { MultiplayerHub } from '../server/multiplayerHub';
import { createAppHandler } from '../server/router';
import { InMemoryUpdatesStore } from '../server/updatesStore';
import { UpdatesClient } from '../src/session/updatesClient';
import type { KeyValueStorage } from '../src/session/sessionIdentity';

function createMemoryKv(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('Player Updates Board API & Client', () => {
  const ADMIN_TOKEN = 'secret-updates-token';
  let server: Server;
  let baseUrl = '';
  let hub: MultiplayerHub;
  let mpStore: InMemoryMultiplayerStore;

  beforeAll(async () => {
    const store = new InMemorySessionStore();
    mpStore = new InMemoryMultiplayerStore();
    const updatesStore = new InMemoryUpdatesStore();
    hub = new MultiplayerHub();

    await mpStore.ensureAdminAccount({
      username: 'BossAdmin',
      usernameLower: 'bossadmin',
      passwordHash: hashPassword('adminpass123'),
    });

    const handler = createAppHandler(store, {
      adminToken: ADMIN_TOKEN,
      failClosedAdmin: true,
      multiplayerStore: mpStore,
      updatesStore,
      hub,
    });
    server = createServer((req, res) => { void handler(req, res); });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    hub.stopTimers();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('returns empty feed initially and blocks unauthorized admin writes', async () => {
    const pub = await fetch(`${baseUrl}/api/updates`);
    expect(pub.status).toBe(200);
    const pubData = await pub.json();
    expect(pubData).toEqual({ ok: true, updates: [], latestId: null });

    const unauthPost = await fetch(`${baseUrl}/api/admin/updates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Хак', body: 'Не пройдёт' }),
    });
    expect(unauthPost.status).toBe(401);

    const unauthList = await fetch(`${baseUrl}/api/admin/updates`);
    expect(unauthList.status).toBe(401);
  });

  it('supports admin token CRUD, pinning order, and validation', async () => {
    const bad = await fetch(`${baseUrl}/api/admin/updates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ title: 'А', body: 'Короткий заголовок' }),
    });
    expect(bad.status).toBe(400);

    const create1 = await fetch(`${baseUrl}/api/admin/updates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({
        title: 'Правка клёва судака',
        body: 'Увеличена ночная активность судака на бровках.',
        category: 'balance',
        version: '1.6.1',
        pinned: false,
      }),
    });
    expect(create1.status).toBe(201);
    const u1 = (await create1.json()).update;
    expect(u1.id).toBe(1);
    expect(u1.category).toBe('balance');

    const create2 = await fetch(`${baseUrl}/api/admin/updates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({
        title: 'Добро пожаловать на доску клуба!',
        body: 'Здесь будут выходить все обновления и события.',
        category: 'event',
        version: '1.6.2',
        pinned: true,
      }),
    });
    expect(create2.status).toBe(201);
    const u2 = (await create2.json()).update;

    const feedRes = await fetch(`${baseUrl}/api/updates`);
    const feed = await feedRes.json();
    expect(feed.latestId).toBe(u2.id);
    expect(feed.updates.map((u: { id: number }) => u.id)).toEqual([u2.id, u1.id]);

    // Pin u1 and unpin u2 -> u1 moves to top
    const patch1 = await fetch(`${baseUrl}/api/admin/updates/${u1.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ title: 'Правка ночного клёва судака', pinned: true }),
    });
    expect(patch1.status).toBe(200);
    const patch2 = await fetch(`${baseUrl}/api/admin/updates/${u2.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ pinned: false }),
    });
    expect(patch2.status).toBe(200);

    const feedAfterPin = await (await fetch(`${baseUrl}/api/updates`)).json();
    expect(feedAfterPin.updates[0].id).toBe(u1.id);
    expect(feedAfterPin.updates[0].title).toBe('Правка ночного клёва судака');

    // Delete u2
    const del = await fetch(`${baseUrl}/api/admin/updates/${u2.id}`, {
      method: 'DELETE',
      headers: { 'x-admin-token': ADMIN_TOKEN },
    });
    expect(del.status).toBe(200);
    const feedAfterDel = await (await fetch(`${baseUrl}/api/updates`)).json();
    expect(feedAfterDel.updates).toHaveLength(1);
  });

  it('allows logged-in admin account Bearer auth and rejects regular accounts', async () => {
    const adminLogin = await mpStore.loginAccount({ usernameLower: 'bossadmin', password: 'adminpass123' });
    expect(adminLogin.ok).toBe(true);
    if (!adminLogin.ok) return;

    const regUser = await mpStore.registerAccount({
      sessionId: '11111111-1111-4111-8111-111111111111',
      username: 'RegularFisher',
      usernameLower: 'regularfisher',
      passwordHash: hashPassword('fisher123'),
    });
    expect(regUser.ok).toBe(true);
    if (!regUser.ok) return;

    const denied = await fetch(`${baseUrl}/api/admin/updates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regUser.authToken}` },
      body: JSON.stringify({ title: 'От игрока', body: 'Нельзя публиковать' }),
    });
    expect(denied.status).toBe(401);

    const allowed = await fetch(`${baseUrl}/api/admin/updates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.authToken}` },
      body: JSON.stringify({ title: 'Новость из игры', body: 'Опубликовано аккаунтом админа', category: 'feature' }),
    });
    expect(allowed.status).toBe(201);
    const created = (await allowed.json()).update;
    expect(created.author).toBe('BossAdmin');
  });

  it('UpdatesClient tracks unread badge across refreshes and markSeen()', async () => {
    const kv = createMemoryKv();
    const client = new UpdatesClient({ apiBaseUrl: baseUrl, kv });

    const snap1 = await client.refresh();
    expect(snap1.loaded).toBe(true);
    expect(snap1.updates.length).toBeGreaterThan(0);
    expect(snap1.hasUnread).toBe(true);

    client.markSeen();
    expect(client.getSnapshot().hasUnread).toBe(false);

    // Publish one more update -> unread becomes true again on refresh
    await fetch(`${baseUrl}/api/admin/updates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ title: 'Свежий патч', body: 'Добавлена доска обновлений.', category: 'update' }),
    });
    const snap2 = await client.refresh();
    expect(snap2.hasUnread).toBe(true);
  });

  it('serves the updates board publisher inside /admin HTML', async () => {
    const res = await fetch(`${baseUrl}/admin`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('id="updatesSection"');
    expect(html).toContain('id="updateForm"');
    expect(html).toContain('/api/admin/updates');
  });
});
