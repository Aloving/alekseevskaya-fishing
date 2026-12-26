import { EventEmitter } from 'node:events';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ActivityMonitor } from '../server/activityMonitor';
import { InMemoryMultiplayerStore } from '../server/inMemoryMultiplayerStore';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { MultiplayerHub } from '../server/multiplayerHub';
import { createAppHandler } from '../server/router';

interface FakeResponse {
  readonly res: ServerResponse;
  finish(status?: number): void;
  close(): void;
}

function makeRequest(headers: Record<string, string> = {}, remoteAddress = '127.0.0.1'): IncomingMessage {
  return { headers, socket: { remoteAddress } } as unknown as IncomingMessage;
}

function makeResponse(initialStatus = 200): FakeResponse {
  const emitter = new EventEmitter();
  const res = Object.assign(emitter, { statusCode: initialStatus, writableEnded: false, destroyed: false }) as unknown as ServerResponse;
  return {
    res,
    finish(status = initialStatus) {
      res.statusCode = status;
      emitter.emit('finish');
    },
    close() {
      emitter.emit('close');
    },
  };
}

describe('ActivityMonitor: connection activity aggregation', () => {
  it('counts page views and API requests, ignores healthchecks, admin API and static assets', () => {
    let now = Date.UTC(2026, 0, 1, 10, 0, 10);
    const monitor = new ActivityMonitor(() => now);
    const req = makeRequest();

    let r = makeResponse();
    monitor.observe(req, r.res, 'GET', '/');
    r.finish(200);

    for (const path of ['/api/health', '/api/admin/stats', '/api/admin/activity', '/assets/index-abc.js', '/favicon.ico']) {
      r = makeResponse();
      monitor.observe(req, r.res, 'GET', path);
      r.finish(200);
    }

    r = makeResponse();
    monitor.observe(req, r.res, 'POST', '/api/sessions/init');
    r.finish(201);

    r = makeResponse();
    monitor.observe(req, r.res, 'GET', '/api/nope');
    r.finish(404);

    const rows = monitor.getSampleRows(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      apiRequests: 2,
      pageViews: 1,
      errors: 1,
      uniqueIps: 1,
      sseConnects: 0,
      onlinePeak: 0,
      ssePeak: 0,
    });
  });

  it('detects Funnel/Tailnet sources and takes the real client IP from Tailscale X-Forwarded-For', () => {
    const now = Date.UTC(2026, 0, 1, 10, 0, 10);
    const monitor = new ActivityMonitor(() => now);

    let r = makeResponse();
    monitor.observe(
      makeRequest({
        'tailscale-funnel-request': '?1',
        'x-forwarded-for': '203.0.113.7',
        'user-agent': 'Funnel Browser',
      }),
      r.res,
      'GET',
      '/api/leaderboard',
    );
    r.finish(200);

    r = makeResponse();
    monitor.observe(
      makeRequest({
        'tailscale-user-login': 'owner@example.test',
        'x-forwarded-for': '100.64.0.9',
        'user-agent': 'Tailnet Browser',
      }),
      r.res,
      'GET',
      '/api/leaderboard',
    );
    r.finish(200);

    // A plain local call cannot spoof X-Forwarded-For: the socket address is used instead.
    r = makeResponse();
    monitor.observe(
      makeRequest({ 'x-forwarded-for': '1.2.3.4' }, '192.168.1.50'),
      r.res,
      'GET',
      '/api/leaderboard',
    );
    r.finish(200);

    const events = monitor.getLiveSnapshot().recentEvents;
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({ source: 'local', ip: '192.168.1.50' });
    expect(events[1]).toMatchObject({ source: 'tailnet', ip: '100.64.0.9' });
    expect(events[2]).toMatchObject({ source: 'funnel', ip: '203.0.113.7', userAgent: 'Funnel Browser' });
    expect(monitor.getLiveSnapshot().uniqueIps15m).toBe(3);
  });

  it('resolves real client IPs behind a trusted reverse proxy (Amvera/Envoy/nginx) when trustProxyHops > 0', () => {
    const now = Date.UTC(2026, 0, 1, 10, 0, 10);
    const monitor = new ActivityMonitor(() => now, 1);

    let r = makeResponse();
    monitor.observe(
      makeRequest({ 'x-forwarded-for': '6.6.6.6, 198.51.100.42', 'user-agent': 'Mobile Safari' }, '10.0.0.2'),
      r.res,
      'GET',
      '/',
    );
    r.finish(200);

    r = makeResponse();
    monitor.observe(
      makeRequest({ 'x-forwarded-for': '203.0.113.88' }, '10.0.0.2'),
      r.res,
      'GET',
      '/api/leaderboard',
    );
    r.finish(200);

    const snap = monitor.getLiveSnapshot();
    expect(snap.uniqueIps15m).toBe(2);
    expect(snap.recentEvents[0]).toMatchObject({ source: 'proxy', ip: '203.0.113.88' });
    expect(snap.recentEvents[1]).toMatchObject({ source: 'proxy', ip: '198.51.100.42' });
  });

  it('counts SSE connections separately, measures stream lifetime and records online/SSE peaks', () => {
    let now = Date.UTC(2026, 0, 1, 10, 0, 10);
    const monitor = new ActivityMonitor(() => now);

    const r = makeResponse();
    monitor.observe(makeRequest({ 'tailscale-funnel-request': '?1', 'x-forwarded-for': '198.51.100.20' }), r.res, 'GET', '/api/multiplayer/stream');
    monitor.setGauges(4, 2);
    let row = monitor.getSampleRows(1)[0]!;
    expect(row).toMatchObject({ apiRequests: 0, pageViews: 0, sseConnects: 1, onlinePeak: 4, ssePeak: 2 });

    now += 5_000;
    r.close();
    const event = monitor.getLiveSnapshot().recentEvents[0]!;
    expect(event).toMatchObject({ kind: 'sse', status: 200, durationMs: 5_000 });

    monitor.setGauges(1, 1);
    row = monitor.getSampleRows(1)[0]!;
    expect(row).toMatchObject({ onlinePeak: 4, ssePeak: 2 });
  });

  it('counts heartbeats in totals but keeps them out of the recent-connections feed', () => {
    const now = Date.UTC(2026, 0, 1, 10, 0, 10);
    const monitor = new ActivityMonitor(() => now);

    let r = makeResponse();
    monitor.observe(makeRequest(), r.res, 'POST', '/api/multiplayer/heartbeat');
    r.finish(200);
    expect(monitor.getLiveSnapshot().recentEvents).toHaveLength(0);

    r = makeResponse();
    monitor.observe(makeRequest(), r.res, 'POST', '/api/auth/login');
    r.finish(401);
    const snapshot = monitor.getLiveSnapshot();
    expect(snapshot.recentEvents).toHaveLength(1);
    expect(snapshot.recentEvents[0]).toMatchObject({ path: '/api/auth/login', status: 401 });
    expect(monitor.getSampleRows(1)[0]).toMatchObject({ apiRequests: 2, errors: 1 });
  });

  it('keeps at most three hours of minute buckets and builds a local timeline with hourly aggregation', () => {
    let now = Date.UTC(2026, 0, 1, 10, 0, 10);
    const monitor = new ActivityMonitor(() => now);
    let r = makeResponse();
    monitor.observe(makeRequest(), r.res, 'GET', '/');
    r.finish(200);

    now += 4 * 60 * 60 * 1000;
    r = makeResponse();
    monitor.observe(makeRequest(), r.res, 'GET', '/');
    r.finish(200);
    monitor.setGauges(5, 3);

    expect(monitor.getSampleRows(1000)).toHaveLength(1);
    const minuteTimeline = monitor.getLocalTimeline(1440, 1);
    expect(minuteTimeline).toHaveLength(1);
    expect(minuteTimeline[0]).toMatchObject({ pageViews: 1, onlinePeak: 5, ssePeak: 3 });

    const hourly = monitor.getLocalTimeline(1440, 60);
    expect(hourly).toHaveLength(1);
    expect(hourly[0]!.bucket.endsWith(':00:00.000Z')).toBe(true);
  });
});

describe('GET /api/admin/activity (HTTP)', () => {
  let server: Server;
  let baseUrl = '';
  const adminToken = 'activity-admin-secret-123';
  const hub = new MultiplayerHub();
  const monitor = new ActivityMonitor();

  beforeAll(async () => {
    const handler = createAppHandler(new InMemorySessionStore(), {
      multiplayerStore: new InMemoryMultiplayerStore(),
      hub,
      adminToken,
      adminPath: '/_ops-test',
      activityMonitor: monitor,
    });
    server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    hub.stopTimers();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('requires ADMIN_TOKEN for the JSON endpoint', async () => {
    const denied = await fetch(`${baseUrl}/api/admin/activity`);
    expect(denied.status).toBe(401);

    const allowed = await fetch(`${baseUrl}/api/admin/activity`, { headers: { 'x-admin-token': adminToken } });
    expect(allowed.status).toBe(200);
    const body = (await allowed.json()) as {
      windowMinutes: number;
      stepMinutes: number;
      live: { onlinePlayers: unknown[]; sse: { total: number; byNode: Record<string, number> }; recentEvents: unknown[] };
      timeline: unknown[];
      summary: unknown;
    };
    expect(body.windowMinutes).toBe(60);
    expect(body.stepMinutes).toBe(1);
    expect(body.live.onlinePlayers).toEqual([]);
    expect(body.live.sse).toEqual({ total: 0, byNode: {} });
    expect(Array.isArray(body.live.recentEvents)).toBe(true);
    expect(body.timeline).toHaveLength(60);
    expect(body.summary).toBeNull();
  });

  it('serves the activity dashboard at {ADMIN_PATH}/activity and links it from the main admin page', async () => {
    const page = await fetch(`${baseUrl}/_ops-test/activity`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Активность подключений');
    expect(html).toContain('/api/admin/activity');

    const admin = await fetch(`${baseUrl}/_ops-test`);
    expect(admin.status).toBe(200);
    expect(await admin.text()).toContain('href="/_ops-test/activity"');

    const hiddenAdmin = await fetch(`${baseUrl}/admin/activity`);
    expect(hiddenAdmin.status).toBe(404);
  });

  it('counts an incoming API request in the activity payload', async () => {
    const res = await fetch(`${baseUrl}/api/leaderboard`, {
      headers: { 'tailscale-funnel-request': '?1', 'x-forwarded-for': '203.0.113.99' },
    });
    expect(res.status).toBe(200);

    const activity = await fetch(`${baseUrl}/api/admin/activity`, { headers: { 'x-admin-token': adminToken } });
    const body = (await activity.json()) as {
      live: { apiRequestsLastMinute: number; uniqueIps15m: number; recentEvents: Array<{ ip: string; source: string; path: string }> };
      timeline: Array<{ apiRequests: number }>;
    };
    expect(body.live.recentEvents[0]).toMatchObject({ ip: '203.0.113.99', source: 'funnel', path: '/api/leaderboard' });
    expect(body.live.uniqueIps15m).toBeGreaterThanOrEqual(1);
    expect(body.timeline.reduce((sum, p) => sum + p.apiRequests, 0)).toBeGreaterThanOrEqual(1);
  });
});
