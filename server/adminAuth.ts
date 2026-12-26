/**
 * Unified admin authorization for /api/admin/* routes:
 * - Accepts configured ADMIN_TOKEN via `x-admin-token` or `Authorization: Bearer <ADMIN_TOKEN>`.
 * - Optionally accepts a verified admin account session via `Authorization: Bearer <accountToken>`
 *   (accounts with `isAdmin === true`).
 * - Brute-force lockout only counts requests that actually presented invalid credentials
 *   (so missing-header requests return 401 without self-locking the admin IP) and resets on success.
 */
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ActivityAlertKind } from './activityMonitor';
import type { MultiplayerStore } from './multiplayerTypes';
import { RateLimiter } from './rateLimiter';

export type AdminAuthResult =
  | { readonly ok: true; readonly author: string; readonly via: 'token' | 'account' | 'open' }
  | { readonly ok: false; readonly locked: boolean; readonly retryAfterSec: number };

export type AdminAuthChecker = (req: IncomingMessage) => Promise<AdminAuthResult>;

export interface AdminAuthorizerDeps {
  readonly adminToken?: string;
  readonly failClosedAdmin: boolean;
  readonly mpStore: MultiplayerStore;
  readonly clientIp: (req: IncomingMessage) => string;
  readonly recordAlert: (input: {
    readonly kind: ActivityAlertKind;
    readonly ip: string;
    readonly path: string;
    readonly status: number;
    readonly detail: string;
  }) => void;
}

function safeEqualSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function extractBearer(req: IncomingMessage): string {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function hasProvidedCredentials(req: IncomingMessage): boolean {
  const headerToken = req.headers['x-admin-token'];
  if (typeof headerToken === 'string' && headerToken.trim().length > 0) return true;
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.trim().length > 0) return true;
  if (req.url && req.url.includes('token=')) return true;
  return false;
}

function matchesStaticToken(req: IncomingMessage, adminToken?: string): boolean {
  if (!adminToken) return false;
  const headerToken = req.headers['x-admin-token'];
  if (typeof headerToken === 'string' && safeEqualSecret(headerToken.trim(), adminToken)) return true;
  const bearer = extractBearer(req);
  if (bearer && safeEqualSecret(bearer, adminToken)) return true;
  return false;
}

export function createAdminAuthorizer(deps: AdminAuthorizerDeps): {
  readonly checkAdmin: AdminAuthChecker;
  readonly checkAdminTokenOnly: AdminAuthChecker;
} {
  // Repeated wrong admin credentials from one IP lock admin endpoints for that IP.
  const adminFailures = new RateLimiter({ max: 10, windowMs: 15 * 60_000 });

  const authorize = async (req: IncomingMessage, allowAccount: boolean): Promise<AdminAuthResult> => {
    const ip = deps.clientIp(req);
    const reqPath = (req.url ?? '/api/admin').split('?')[0] ?? '/api/admin';
    const lock = adminFailures.peek(ip);
    if (!lock.allowed) {
      deps.recordAlert({
        kind: 'admin_auth_fail',
        ip,
        path: reqPath,
        status: 401,
        detail: 'admin IP locked after repeated bad tokens',
      });
      return { ok: false, locked: true, retryAfterSec: lock.retryAfterSec };
    }

    if (!deps.adminToken && !deps.failClosedAdmin) {
      return { ok: true, author: 'Администрация', via: 'open' };
    }

    if (matchesStaticToken(req, deps.adminToken)) {
      adminFailures.reset(ip);
      return { ok: true, author: 'Администрация', via: 'token' };
    }

    if (allowAccount) {
      const bearer = extractBearer(req);
      if (bearer) {
        const verified = await deps.mpStore.verifyAuthToken(bearer);
        if (verified?.account.isAdmin) {
          adminFailures.reset(ip);
          return { ok: true, author: verified.account.username, via: 'account' };
        }
      }
    }

    const attempted = hasProvidedCredentials(req);
    if (attempted) {
      adminFailures.hit(ip);
    }
    deps.recordAlert({
      kind: 'admin_auth_fail',
      ip,
      path: reqPath,
      status: 401,
      detail: attempted ? 'invalid admin credentials' : 'missing admin credentials',
    });
    return { ok: false, locked: false, retryAfterSec: 0 };
  };

  return {
    checkAdmin: (req) => authorize(req, true),
    checkAdminTokenOnly: (req) => authorize(req, false),
  };
}

export function sendAdminUnauthorized(
  sendJson: (res: ServerResponse, status: number, payload: unknown) => void,
  res: ServerResponse,
  auth: Extract<AdminAuthResult, { ok: false }>,
): void {
  if (auth.locked) {
    sendJson(res, 401, { ok: false, error: 'ADMIN_LOCKED', retryAfterSec: auth.retryAfterSec });
    return;
  }
  sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
}
