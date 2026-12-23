import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppHandler } from '../server/router';
import type {
  AdminStatsQuery,
  AdminStatsResponse,
  InitSessionInput,
  InitSessionResult,
  SessionRecord,
  SessionStore,
  SessionWithState,
  SyncSessionInput,
  SyncSessionResult,
} from '../server/types';

class InMemorySessionStore implements SessionStore {
  private readonly rows = new Map<string, SessionWithState>();

  async ping(): Promise<boolean> {
    return true;
  }

  async initSession(input: InitSessionInput): Promise<InitSessionResult> {
    const now = new Date().toISOString();
    const existing = this.rows.get(input.sessionId);
    if (existing) {
      const updated: SessionWithState = {
        ...existing,
        visitsCount: existing.visitsCount + 1,
        lastSeenAt: now,
      };
      this.rows.set(input.sessionId, updated);
      const { stateJson, ...record } = updated;
      return {
        isNew: false,
        session: record,
        remoteState: input.includeState ? stateJson : null,
      };
    }

    const s = input.summary;
    const created: SessionWithState = {
      sessionId: input.sessionId,
      accountId: null,
      source: input.source,
      playerName: input.playerName,
      createdAt: now,
      lastSeenAt: now,
      visitsCount: 1,
      playSeconds: 0,
      money: s?.money ?? 350,
      simDay: s?.simDay ?? 1,
      simHour: s?.simHour ?? 5.5,
      currentNodeId: s?.currentNodeId ?? 'spot_buzuluk_bridge',
      totalCaughtCount: s?.totalCaughtCount ?? 0,
      keepnetCount: s?.keepnetCount ?? 0,
      personalBestWeightKg: s?.personalBestWeightKg ?? 0,
      personalBestSpeciesId: s?.personalBestSpeciesId ?? null,
      saveVersion: s?.saveVersion ?? 1,
      stateUpdatedAt: input.stateJson !== undefined ? now : null,
      hasRemoteState: input.stateJson !== undefined,
      userAgent: input.meta?.userAgent ?? null,
      locale: input.meta?.locale ?? null,
      referrer: input.meta?.referrer ?? null,
      stateJson: input.stateJson ?? null,
    };
    this.rows.set(input.sessionId, created);
    const { stateJson: _omit, ...record } = created;
    return { isNew: true, session: record, remoteState: null };
  }

  async getSession(sessionId: string, includeState: boolean): Promise<SessionWithState | null> {
    const row = this.rows.get(sessionId);
    if (!row) return null;
    return includeState ? row : { ...row, stateJson: null };
  }

  async syncSession(input: SyncSessionInput): Promise<SyncSessionResult> {
    const now = new Date().toISOString();
    const existing = this.rows.get(input.sessionId);
    const base: SessionWithState = existing ?? {
      sessionId: input.sessionId,
      accountId: null,
      source: input.source ?? 'browser',
      playerName: input.playerName ?? 'Рыбак',
      createdAt: now,
      lastSeenAt: now,
      visitsCount: 1,
      playSeconds: 0,
      money: 350,
      simDay: 1,
      simHour: 5.5,
      currentNodeId: 'spot_buzuluk_bridge',
      totalCaughtCount: 0,
      keepnetCount: 0,
      personalBestWeightKg: 0,
      personalBestSpeciesId: null,
      saveVersion: 1,
      stateUpdatedAt: null,
      hasRemoteState: false,
      userAgent: null,
      locale: null,
      referrer: null,
      stateJson: null,
    };
    const updated: SessionWithState = {
      ...base,
      playerName: input.playerName ?? base.playerName,
      lastSeenAt: now,
      playSeconds: base.playSeconds + Math.max(0, Math.round(input.playSecondsDelta ?? 0)),
      money: input.summary.money,
      simDay: input.summary.simDay,
      simHour: input.summary.simHour,
      currentNodeId: input.summary.currentNodeId,
      totalCaughtCount: input.summary.totalCaughtCount,
      keepnetCount: input.summary.keepnetCount,
      personalBestWeightKg: input.summary.personalBestWeightKg,
      personalBestSpeciesId: input.summary.personalBestSpeciesId,
      saveVersion: input.summary.saveVersion,
      stateJson: input.stateJson !== undefined ? input.stateJson : base.stateJson,
      hasRemoteState: input.stateJson !== undefined || base.hasRemoteState,
      stateUpdatedAt: input.stateJson !== undefined ? now : base.stateUpdatedAt,
    };
    this.rows.set(input.sessionId, updated);
    const { stateJson: _omit, ...record } = updated;
    return { savedAt: now, session: record };
  }

  async renameSession(sessionId: string, playerName: string): Promise<SessionRecord | null> {
    const existing = this.rows.get(sessionId);
    if (!existing) return null;
    const updated: SessionWithState = { ...existing, playerName, lastSeenAt: new Date().toISOString() };
    this.rows.set(sessionId, updated);
    const { stateJson: _omit, ...record } = updated;
    return record;
  }

  async getAdminStats(query: AdminStatsQuery): Promise<AdminStatsResponse> {
    const all = Array.from(this.rows.values()).map(({ stateJson: _omit, ...r }) => r);
    const filtered = query.search
      ? all.filter((r) => r.playerName.toLowerCase().includes(query.search!.toLowerCase()))
      : all;
    const topRec = all.reduce<SessionRecord | null>(
      (best, cur) => (!best || cur.personalBestWeightKg > best.personalBestWeightKg ? cur : best),
      null,
    );
    return {
      generatedAt: new Date().toISOString(),
      overview: {
        totalSessions: all.length,
        returningSessions: all.filter((r) => r.visitsCount > 1).length,
        activeLast15m: all.length,
        activeToday: all.length,
        newToday: all.length,
        activeLast7d: all.length,
        totalFishCaught: all.reduce((sum, r) => sum + r.totalCaughtCount, 0),
        totalPlaySeconds: all.reduce((sum, r) => sum + r.playSeconds, 0),
        avgMoney: all.length ? Math.round(all.reduce((sum, r) => sum + r.money, 0) / all.length) : 0,
        topRecordWeightKg: topRec?.personalBestWeightKg ?? 0,
        topRecordSpeciesId: topRec?.personalBestSpeciesId ?? null,
        topRecordPlayerName: topRec?.playerName ?? null,
      },
      dailyActivity: [{ day: '2026-12-23', newSessions: all.length, totalVisits: all.reduce((s, r) => s + r.visitsCount, 0) }],
      locationBreakdown: [{ nodeId: 'spot_buzuluk_bridge', count: all.length }],
      sessions: filtered.slice(0, query.limit ?? 100),
    };
  }
}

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
          money: 350, simDay: 1, simHour: 6.0, currentNodeId: 'spot_buzuluk_bridge',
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
          money: 820, simDay: 2, simHour: 14.5, currentNodeId: 'spot_tsaplino_lake',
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
          money: 900, simDay: 2, simHour: 15.0, currentNodeId: 'spot_tsaplino_lake',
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
});
