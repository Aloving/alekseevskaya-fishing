import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { createAppHandler } from '../server/router';
import type { AdminStatsResponse, SessionRecord } from '../server/types';

describe('Session Backend HTTP API & /admin Dashboard', () => {
  let server: Server;
  let baseUrl = '';
  const adminToken = 'secret-test-token';
  const sessionA = '11111111-2222-4333-8444-555555555555';

  beforeAll(async () => {
    const store = new InMemorySessionStore();
    const handler = createAppHandler(store, { adminToken });
    server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('responds healthy on GET /api/health and rejects invalid session UUIDs', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    const hJson = (await health.json()) as { ok: boolean; db: string };
    expect(hJson.ok).toBe(true);
    expect(hJson.db).toBe('connected');

    const bad = await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'not-a-uuid' }),
    });
    expect(bad.status).toBe(400);
  });

  it('creates a new session, increments visits on return, syncs progress (PUT + POST beacon), and renames', async () => {
    // 1. First visit -> 201 Created
    const init1 = await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sessionA,
        playerName: 'Рыбак-1111',
        summary: {
          money: 350, simDay: 1, simHour: 6.0, currentNodeId: 'spot_chiganak',
          totalCaughtCount: 0, keepnetCount: 0, personalBestWeightKg: 0, personalBestSpeciesId: null, saveVersion: 1,
        },
        state: { version: 1, marker: 'initial' },
      }),
    });
    expect(init1.status).toBe(201);
    const init1Json = (await init1.json()) as { isNew: boolean; session: SessionRecord };
    expect(init1Json.isNew).toBe(true);
    expect(init1Json.session.visitsCount).toBe(1);

    // 2. Sync progress via PUT
    const sync1 = await fetch(`${baseUrl}/api/sessions/${sessionA}/sync`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playSecondsDelta: 45,
        summary: {
          money: 820, simDay: 2, simHour: 14.5, currentNodeId: 'spot_ostroluchka_1',
          totalCaughtCount: 7, keepnetCount: 3, personalBestWeightKg: 4.85, personalBestSpeciesId: 'zander', saveVersion: 1,
        },
        state: { version: 1, marker: 'after-catch' },
      }),
    });
    expect(sync1.status).toBe(200);
    const sync1Json = (await sync1.json()) as { session: SessionRecord };
    expect(sync1Json.session.totalCaughtCount).toBe(7);
    expect(sync1Json.session.playSeconds).toBe(45);

    // 3. Beacon sync via POST (on tab close)
    const beacon = await fetch(`${baseUrl}/api/sessions/${sessionA}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playSecondsDelta: 15,
        summary: {
          money: 900, simDay: 2, simHour: 15.0, currentNodeId: 'spot_ostroluchka_1',
          totalCaughtCount: 8, keepnetCount: 4, personalBestWeightKg: 4.85, personalBestSpeciesId: 'zander', saveVersion: 1,
        },
      }),
    });
    expect(beacon.status).toBe(200);
    const beaconJson = (await beacon.json()) as { session: SessionRecord };
    expect(beaconJson.session.playSeconds).toBe(60);

    // 4. Rename fisherman
    const rename = await fetch(`${baseUrl}/api/sessions/${sessionA}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Михаил' }),
    });
    expect(rename.status).toBe(200);
    const renameJson = (await rename.json()) as { session: SessionRecord };
    expect(renameJson.session.playerName).toBe('Михаил');

    // 5. Returning visit with includeState: true -> increments visitsCount & returns remoteState
    const init2 = await fetch(`${baseUrl}/api/sessions/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sessionA, includeState: true }),
    });
    expect(init2.status).toBe(200);
    const init2Json = (await init2.json()) as { isNew: boolean; session: SessionRecord; remoteState: { marker: string } };
    expect(init2Json.isNew).toBe(false);
    expect(init2Json.session.visitsCount).toBe(2);
    expect(init2Json.remoteState?.marker).toBe('after-catch');
  });

  it('protects /api/admin/stats when ADMIN_TOKEN is set and serves /admin HTML dashboard', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/stats`);
    expect(unauth.status).toBe(401);

    const auth = await fetch(`${baseUrl}/api/admin/stats?search=Михаил`, {
      headers: { 'x-admin-token': adminToken },
    });
    expect(auth.status).toBe(200);
    const stats = (await auth.json()) as AdminStatsResponse;
    expect(stats.overview.totalSessions).toBe(1);
    expect(stats.overview.returningSessions).toBe(1);
    expect(stats.overview.totalFishCaught).toBe(8);
    expect(stats.overview.topRecordWeightKg).toBe(4.85);
    expect(stats.sessions[0]?.playerName).toBe('Михаил');

    const htmlRes = await fetch(`${baseUrl}/admin`);
    expect(htmlRes.status).toBe(200);
    const html = await htmlRes.text();
    expect(html).toContain('Алексеевская рыбалка — Сессии и прогресс');
    expect(html).toContain('/api/admin/stats');
  });

  it('hides /admin behind a custom adminPath and fails closed when failClosedAdmin is enabled without token', async () => {
    const store2 = new InMemorySessionStore();
    const hiddenPath = '/_ops-secret-panel';
    const handler2 = createAppHandler(store2, {
      adminToken: 'super-strong-token',
      adminPath: hiddenPath,
      failClosedAdmin: true,
    });
    const srv2 = createServer((req, res) => void handler2(req, res));
    await new Promise<void>((resolve) => srv2.listen(0, '127.0.0.1', resolve));
    const url2 = `http://127.0.0.1:${(srv2.address() as AddressInfo).port}`;

    const handlerClosed = createAppHandler(store2, { failClosedAdmin: true });
    const srvClosed = createServer((req, res) => void handlerClosed(req, res));
    await new Promise<void>((resolve) => srvClosed.listen(0, '127.0.0.1', resolve));
    const urlClosed = `http://127.0.0.1:${(srvClosed.address() as AddressInfo).port}`;

    try {
      const oldAdmin = await fetch(`${url2}/admin`);
      expect(oldAdmin.status).toBe(404);

      const oldAdminSlash = await fetch(`${url2}/admin/`);
      expect(oldAdminSlash.status).toBe(404);

      const hiddenRes = await fetch(`${url2}${hiddenPath}`);
      expect(hiddenRes.status).toBe(200);
      expect(hiddenRes.headers.get('cache-control')).toContain('no-store');
      expect(hiddenRes.headers.get('x-robots-tag')).toContain('noindex');

      const closedStats = await fetch(`${urlClosed}/api/admin/stats`);
      expect(closedStats.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => srv2.close(() => resolve()));
      await new Promise<void>((resolve) => srvClosed.close(() => resolve()));
    }
  });

  it('compresses large static bundles with gzip and sets Cache-Control + ETag/304', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'af-static-test-'));
    const assetsDir = join(dir, 'assets');
    mkdtempSync(join(tmpdir(), 'af-noop-'));
    const { mkdirSync } = await import('node:fs');
    mkdirSync(assetsDir, { recursive: true });
    writeFileSync(join(assetsDir, 'index-AbCd1234.js'), 'console.log("hello");\n'.repeat(200));

    const srv = createServer((req, res) =>
      void createAppHandler(new InMemorySessionStore(), { staticDir: dir })(req, res),
    );
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;

    try {
      const res1 = await fetch(`${url}/assets/index-AbCd1234.js`, {
        headers: { 'Accept-Encoding': 'gzip' },
      });
      expect(res1.status).toBe(200);
      expect(res1.headers.get('content-encoding')).toBe('gzip');
      expect(res1.headers.get('cache-control')).toContain('immutable');
      const etag = res1.headers.get('etag');
      expect(etag).toBeTruthy();

      const res304 = await fetch(`${url}/assets/index-AbCd1234.js`, {
        headers: { 'If-None-Match': etag! },
      });
      expect(res304.status).toBe(304);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
