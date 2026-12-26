import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../server/authCrypto';
import { AuthRateGuard } from '../server/authRateGuard';
import { parseTrustProxy, resolveClientIp } from '../server/clientIp';
import { resolvePgConnectionOptions } from '../server/db';
import { InMemoryMultiplayerStore } from '../server/inMemoryMultiplayerStore';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { assertProductionConfig, validateProductionConfig } from '../server/productionConfig';
import { RateLimiter } from '../server/rateLimiter';
import { createAppHandler } from '../server/router';
import { parseCorsOrigins } from '../server/securityHeaders';

const GOOD_ENV = {
  DATABASE_URL: 'postgresql://app:Zx9-long-random-pass@postgres:5432/db',
  ADMIN_TOKEN: 'a'.repeat(32),
  CORS_ORIGIN: 'https://fishing.example.com',
  ADMIN_PATH: '/_ops-secret',
  TRUST_PROXY: '1',
};

describe('RateLimiter (deterministic clock)', () => {
  it('blocks after max hits and recovers after the window', () => {
    let t = 1_000;
    const limiter = new RateLimiter({ max: 2, windowMs: 10_000 }, () => t);
    expect(limiter.hit('ip').allowed).toBe(true);
    expect(limiter.hit('ip').allowed).toBe(true);
    const blocked = limiter.hit('ip');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(10);
    expect(limiter.hit('other').allowed).toBe(true);
    t += 10_001;
    expect(limiter.hit('ip').allowed).toBe(true);
  });

  it('AuthRateGuard locks a username after repeated failures and unlocks on success reset', () => {
    const t = 0;
    const guard = new AuthRateGuard(
      {
        registerPerIp: { max: 1, windowMs: 1000 },
        loginPerIp: { max: 100, windowMs: 1000 },
        loginFailuresPerUser: { max: 2, windowMs: 1000 },
      },
      () => t,
    );
    expect(guard.checkRegister('1.1.1.1').allowed).toBe(true);
    expect(guard.checkRegister('1.1.1.1').allowed).toBe(false);
    guard.recordLoginFailure('bob');
    guard.recordLoginFailure('bob');
    expect(guard.checkLogin('2.2.2.2', 'bob').allowed).toBe(false);
    expect(guard.checkLogin('2.2.2.2', 'alice').allowed).toBe(true);
    guard.recordLoginSuccess('bob');
    expect(guard.checkLogin('2.2.2.2', 'bob').allowed).toBe(true);
  });
});

describe('client IP resolution', () => {
  const fakeReq = (xff: string | undefined, remote = '10.0.0.5') =>
    ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: remote } }) as never;

  it('ignores X-Forwarded-For unless a proxy is trusted', () => {
    expect(resolveClientIp(fakeReq('6.6.6.6'), 0)).toBe('10.0.0.5');
  });

  it('takes the entry added by the trusted proxy, not a client-supplied one', () => {
    expect(resolveClientIp(fakeReq('6.6.6.6, 203.0.113.9'), 1)).toBe('203.0.113.9');
    expect(resolveClientIp(fakeReq('6.6.6.6, 203.0.113.9, 10.1.1.1'), 2)).toBe('203.0.113.9');
    expect(resolveClientIp(fakeReq(undefined), 1)).toBe('10.0.0.5');
  });

  it('parses TRUST_PROXY', () => {
    expect(parseTrustProxy('true')).toBe(1);
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy(undefined)).toBe(0);
    expect(parseTrustProxy('yes')).toBe(0);
  });
});

describe('production config validation', () => {
  it('accepts a hardened config', () => {
    expect(validateProductionConfig(GOOD_ENV).errors).toEqual([]);
    expect(() => assertProductionConfig(GOOD_ENV, () => undefined)).not.toThrow();
  });

  it('rejects missing/short ADMIN_TOKEN, wildcard CORS and default DB password', () => {
    const { errors } = validateProductionConfig({
      DATABASE_URL: 'postgresql://lemon:lemon_dev_password@postgres:5432/db',
      ADMIN_TOKEN: 'short',
      CORS_ORIGIN: '*',
    });
    expect(errors.join('\n')).toMatch(/ADMIN_TOKEN/);
    expect(errors.join('\n')).toMatch(/CORS_ORIGIN/);
    expect(errors.join('\n')).toMatch(/default password/);
    expect(() => assertProductionConfig({}, () => undefined)).toThrow(/unsafe production configuration/);
  });

  it('requires a strong ADMIN_PASSWORD when seeding an admin', () => {
    const { errors } = validateProductionConfig({ ...GOOD_ENV, ADMIN_USERNAME: 'boss', ADMIN_PASSWORD: 'weak' });
    expect(errors.join('\n')).toMatch(/ADMIN_PASSWORD/);
  });

  it('parses CORS allow-lists and normalizes IDN (Cyrillic) origins to Punycode', () => {
    expect(parseCorsOrigins('*')).toBe('*');
    expect(parseCorsOrigins('none')).toEqual([]);
    expect(parseCorsOrigins('https://a.example/, https://b.example')).toEqual(['https://a.example', 'https://b.example']);
    expect(parseCorsOrigins('https://алексеевская-рыбалка.рф/')).toEqual([
      'https://xn----7sbabaeexaa7cdedk1fkd8qzc.xn--p1ai',
    ]);
  });

  it('normalizes Supabase / sslmode=require URLs so pg v8 honors rejectUnauthorized=false', () => {
    const supa = resolvePgConnectionOptions(
      'postgresql://postgres.ref:pw@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require',
      {},
    );
    expect(supa.ssl).toEqual({ rejectUnauthorized: false });
    expect(supa.connectionString).not.toContain('sslmode=');

    const strict = resolvePgConnectionOptions(
      'postgresql://u:pw@db.example.com:5432/app?sslmode=verify-full',
      {},
    );
    expect(strict.ssl).toEqual({ rejectUnauthorized: true });

    const local = resolvePgConnectionOptions('postgresql://postgres:postgres@localhost:5432/app', {});
    expect(local.ssl).toBeUndefined();
  });
});

describe('HTTP hardening (headers, CORS, auth throttling, admin token)', () => {
  let server: Server;
  let baseUrl = '';
  const adminToken = 'x'.repeat(32);
  const sid = '11111111-2222-4333-8444-555555555555';

  beforeAll(async () => {
    const handler = createAppHandler(new InMemorySessionStore(), {
      adminToken,
      corsOrigin: 'https://fishing.example.com',
      hsts: true,
      authGuard: new AuthRateGuard({
        registerPerIp: { max: 2, windowMs: 60_000 },
        loginPerIp: { max: 100, windowMs: 60_000 },
        loginFailuresPerUser: { max: 3, windowMs: 60_000 },
      }),
    });
    server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const post = (path: string, body: unknown) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('sends security headers on API responses', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
    expect(res.headers.get('referrer-policy')).toBeTruthy();
  });

  it('allows inline scripts only on the admin dashboard CSP', async () => {
    const res = await fetch(`${baseUrl}/admin`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toContain("script-src 'self' 'unsafe-inline'");
    const api = await fetch(`${baseUrl}/api/health`);
    expect(api.headers.get('content-security-policy')).toContain("script-src 'self';");
  });

  it('reflects only allow-listed CORS origins', async () => {
    const ok = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://fishing.example.com' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://fishing.example.com');
    expect(ok.headers.get('vary')).toContain('Origin');
    const evil = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('no longer accepts the admin token in the query string', async () => {
    const viaQuery = await fetch(`${baseUrl}/api/admin/stats?token=${adminToken}`);
    expect(viaQuery.status).toBe(401);
    const viaHeader = await fetch(`${baseUrl}/api/admin/stats`, { headers: { 'x-admin-token': adminToken } });
    expect(viaHeader.status).toBe(200);
  });

  it('rate limits registration per IP with Retry-After', async () => {
    const attempt = (n: number) =>
      post('/api/auth/register', { sessionId: sid, username: `angler${n}`, password: 'correct-horse-9' });
    expect((await attempt(1)).status).toBe(201);
    expect((await attempt(2)).status).toBe(201);
    const limited = await attempt(3);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
    expect(((await limited.json()) as { error: string }).error).toBe('TOO_MANY_ATTEMPTS');
  });

  it('locks an account after repeated failed logins, even with the right password afterwards', async () => {
    const bad = () => post('/api/auth/login', { username: 'angler1', password: 'wrong-password-1' });
    expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(429);
    const good = await post('/api/auth/login', { username: 'angler1', password: 'correct-horse-9' });
    expect(good.status).toBe(429);
  });
});

describe('admin brute-force lockout & admin account access', () => {
  it('locks admin endpoints for an IP after repeated wrong tokens and reports ADMIN_LOCKED', async () => {
    const handler = createAppHandler(new InMemorySessionStore(), { adminToken: 'y'.repeat(32) });
    const server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      for (let i = 0; i < 10; i++) {
        const r = await fetch(`${base}/api/admin/stats`, { headers: { 'x-admin-token': 'nope' } });
        expect(r.status).toBe(401);
      }
      const locked = await fetch(`${base}/api/admin/stats`, { headers: { 'x-admin-token': 'y'.repeat(32) } });
      expect(locked.status).toBe(401);
      const body = (await locked.json()) as { error: string; retryAfterSec: number };
      expect(body.error).toBe('ADMIN_LOCKED');
      expect(body.retryAfterSec).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('does not lock out an IP for missing credentials and allows verified isAdmin accounts on dashboard routes', async () => {
    const mpStore = new InMemoryMultiplayerStore();
    await mpStore.ensureAdminAccount({
      username: 'ChiefAdmin',
      usernameLower: 'chiefadmin',
      passwordHash: hashPassword('StrongAdminPass123'),
    });
    const adminLogin = await mpStore.loginAccount({ usernameLower: 'chiefadmin', password: 'StrongAdminPass123' });
    expect(adminLogin.ok).toBe(true);
    if (!adminLogin.ok) return;

    const regularUser = await mpStore.registerAccount({
      sessionId: '22222222-3333-4444-8555-666666666666',
      username: 'PlainAngler',
      usernameLower: 'plainangler',
      passwordHash: hashPassword('PlainPass123'),
    });
    expect(regularUser.ok).toBe(true);
    if (!regularUser.ok) return;

    const token = 'w'.repeat(32);
    const handler = createAppHandler(new InMemorySessionStore(), {
      adminToken: token,
      adminPath: '/_ops-test-path',
      failClosedAdmin: true,
      multiplayerStore: mpStore,
    });
    const server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      // Missing credentials return 401 but never lock out the IP
      for (let i = 0; i < 15; i++) {
        const missing = await fetch(`${base}/api/admin/stats`);
        expect(missing.status).toBe(401);
      }

      // Valid ADMIN_TOKEN still works right away
      expect((await fetch(`${base}/api/admin/stats`, { headers: { 'x-admin-token': token } })).status).toBe(200);

      // Verified admin account Bearer works across dashboard endpoints
      const adminBearer = { Authorization: `Bearer ${adminLogin.authToken}` };
      for (const p of ['/api/admin/stats', '/api/admin/activity', '/api/admin/ecosystem', '/api/admin/hotspots', '/api/admin/chat', '/api/admin/updates']) {
        const r = await fetch(`${base}${p}`, { headers: adminBearer });
        expect(r.status).toBe(200);
      }

      // /grant remains strictly ADMIN_TOKEN-only
      const grantByAccount = await fetch(`${base}/api/admin/sessions/22222222-3333-4444-8555-666666666666/grant`, {
        method: 'POST',
        headers: { ...adminBearer, 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 100 }),
      });
      expect(grantByAccount.status).toBe(401);

      // Regular non-admin account is rejected
      const regularRes = await fetch(`${base}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${regularUser.authToken}` },
      });
      expect(regularRes.status).toBe(401);

      // HEAD on ADMIN_PATH and {ADMIN_PATH}/activity returns 200 with ADMIN_CSP and valid inline JS on GET
      for (const p of ['/_ops-test-path', '/_ops-test-path/activity']) {
        const headRes = await fetch(`${base}${p}`, { method: 'HEAD' });
        expect(headRes.status).toBe(200);
        expect(headRes.headers.get('content-security-policy')).toContain("script-src 'self' 'unsafe-inline'");

        const getRes = await fetch(`${base}${p}`);
        expect(getRes.status).toBe(200);
        const html = await getRes.text();
        const match = /<script>([\s\S]*?)<\/script>/.exec(html);
        expect(match).toBeTruthy();
        expect(() => new Function(match![1]!)).not.toThrow();
        expect(html).toContain('hasAdminAuth()');
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
