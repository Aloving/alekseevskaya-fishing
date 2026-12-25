/**
 * HTTP router for Alekseevskaya Fishing session API, /admin dashboard, and optional static dist/ hosting.
 * Framework-free Node HTTP handler for minimal footprint and direct unit testing.
 */
import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ActivityMonitor } from './activityMonitor';
import { renderActivityDashboardHtml } from './activityPage';
import { buildActivityResponse, parseActivityWindow } from './activityReport';
import type { ActivityRepository } from './activityRepository';
import { renderAdminDashboardHtml } from './adminPage';
import { authorizeSessionAccess, handleEconomyRoute } from './economyRoutes';
import { InMemoryMultiplayerStore } from './inMemoryMultiplayerStore';
import { MultiplayerHub } from './multiplayerHub';
import { handleMultiplayerRoute } from './multiplayerRoutes';
import type { MultiplayerStore } from './multiplayerTypes';
import { handleUpdatesRoute } from './updatesRoutes';
import { InMemoryUpdatesStore, type UpdatesStore } from './updatesStore';
import type {
  AdminSortField,
  SessionProgressSummary,
  SessionSource,
  SessionStore,
} from './types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const VALID_SORTS = new Set<AdminSortField>([
  'last_seen',
  'created',
  'caught',
  'money',
  'record',
  'visits',
  'play_seconds',
]);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

export interface RouterOptions {
  readonly corsOrigin?: string;
  readonly adminToken?: string;
  readonly adminPath?: string;
  readonly failClosedAdmin?: boolean;
  readonly staticDir?: string;
  readonly multiplayerStore?: MultiplayerStore;
  readonly hub?: MultiplayerHub;
  readonly activityMonitor?: ActivityMonitor;
  readonly activityRepository?: ActivityRepository;
  readonly updatesStore?: UpdatesStore;
}

function normalizeAdminPath(raw?: string): string | null {
  const trimmed = (raw ?? '/admin').trim();
  if (!trimmed || trimmed === 'disabled' || trimmed === 'none' || trimmed === 'false') {
    return null;
  }
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : '/admin';
}

function safeEqualSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function setCors(res: ServerResponse, origin: string): void {
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token, X-Session-Secret');
}

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest']);
const HASHED_ASSET_RE = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(js|css)$/;
const GZIP_MIN_BYTES = 1024;

function acceptsGzip(req: IncomingMessage): boolean {
  const enc = req.headers['accept-encoding'];
  return typeof enc === 'string' && /\bgzip\b/i.test(enc);
}

function sendJsonFor(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  if (raw.length >= GZIP_MIN_BYTES && acceptsGzip(req)) {
    const gz = gzipSync(raw, { level: 6 });
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      Vary: 'Accept-Encoding',
      'Content-Length': String(gz.length),
    });
    res.end(gz);
    return;
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(raw.length),
  });
  res.end(raw);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('BODY_TOO_LARGE');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_JSON_OBJECT');
  }
  return parsed as Record<string, unknown>;
}

function sanitizeName(raw: unknown, fallback = 'Рыбак'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 32);
  return cleaned || fallback;
}

function sanitizeSource(raw: unknown): SessionSource {
  if (raw === 'extension' || raw === 'account') return raw;
  return 'browser';
}

function clampNum(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  return Math.max(min, Math.min(max, n));
}

function parseSummary(raw: unknown): SessionProgressSummary | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  return {
    money: Math.round(clampNum(o['money'], 350, 0, 100_000_000)),
    simDay: Math.round(clampNum(o['simDay'], 1, 1, 100_000)),
    simHour: clampNum(o['simHour'], 5.5, 0, 24),
    currentNodeId: typeof o['currentNodeId'] === 'string' && o['currentNodeId'].trim()
      ? o['currentNodeId'].trim().slice(0, 64)
      : 'spot_chiganak',
    totalCaughtCount: Math.round(clampNum(o['totalCaughtCount'], 0, 0, 10_000_000)),
    keepnetCount: Math.round(clampNum(o['keepnetCount'], 0, 0, 10_000)),
    personalBestWeightKg: clampNum(o['personalBestWeightKg'], 0, 0, 1000),
    personalBestSpeciesId: typeof o['personalBestSpeciesId'] === 'string' && o['personalBestSpeciesId'].trim()
      ? o['personalBestSpeciesId'].trim().slice(0, 48)
      : null,
    saveVersion: Math.round(clampNum(o['saveVersion'], 1, 1, 100)),
  };
}

function extractVisitMeta(req: IncomingMessage, body: Record<string, unknown>) {
  const metaRaw = body['meta'];
  const meta = metaRaw && typeof metaRaw === 'object' ? (metaRaw as Record<string, unknown>) : {};
  const uaHeader = req.headers['user-agent'];
  return {
    userAgent: typeof uaHeader === 'string' ? uaHeader.slice(0, 256) : null,
    locale: typeof meta['locale'] === 'string' ? meta['locale'].slice(0, 32) : null,
    referrer: typeof meta['referrer'] === 'string' ? meta['referrer'].slice(0, 256) : null,
  };
}

function checkAdminAuth(
  req: IncomingMessage,
  url: URL,
  adminToken?: string,
  failClosed = false,
): boolean {
  if (!adminToken) return !failClosed;
  const headerToken = req.headers['x-admin-token'];
  if (typeof headerToken === 'string' && safeEqualSecret(headerToken.trim(), adminToken)) return true;
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ') && safeEqualSecret(auth.slice(7).trim(), adminToken)) {
    return true;
  }
  const queryToken = url.searchParams.get('token');
  if (queryToken && safeEqualSecret(queryToken.trim(), adminToken)) return true;
  return false;
}

function tryServeStatic(
  req: IncomingMessage,
  res: ServerResponse,
  staticDir: string,
  pathname: string,
  isHead = false,
): boolean {
  if (!existsSync(staticDir)) return false;
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const candidate = normalize(join(staticDir, rel));
  if (!candidate.startsWith(normalize(staticDir))) return false;
  const filePath = existsSync(candidate) && statSync(candidate).isFile()
    ? candidate
    : join(staticDir, 'index.html');
  if (!existsSync(filePath) || !statSync(filePath).isFile()) return false;
  const ext = extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
  const st = statSync(filePath);
  const etag = `W/"${st.size.toString(16)}-${Math.trunc(st.mtimeMs).toString(16)}"`;
  const isNoCache = pathname === '/sw.js' || ext === '.html';

  const headers: Record<string, string> = {
    'Content-Type': mime,
    ETag: etag,
  };
  if (isNoCache) {
    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
  } else if (HASHED_ASSET_RE.test(pathname)) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  } else {
    headers['Cache-Control'] = 'public, max-age=604800';
  }

  if (!isNoCache && req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }

  const raw = readFileSync(filePath);
  let body: Buffer = raw;
  if (COMPRESSIBLE_EXTS.has(ext) && raw.length >= GZIP_MIN_BYTES && acceptsGzip(req)) {
    body = gzipSync(raw, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
  }
  headers['Content-Length'] = String(body.length);
  res.writeHead(200, headers);
  res.end(isHead ? undefined : body);
  return true;
}

export function createAppHandler(store: SessionStore, opts: RouterOptions = {}) {
  const corsOrigin = opts.corsOrigin ?? '*';
  const adminToken = opts.adminToken?.trim() || undefined;
  const adminPath = normalizeAdminPath(opts.adminPath);
  const failClosedAdmin = opts.failClosedAdmin ?? process.env['NODE_ENV'] === 'production';
  const mpStore = opts.multiplayerStore ?? new InMemoryMultiplayerStore();
  const updatesStore = opts.updatesStore ?? new InMemoryUpdatesStore();
  const hub = opts.hub ?? new MultiplayerHub();
  const activity = opts.activityMonitor ?? new ActivityMonitor();
  hub.startTimers();

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const sendJson = (r: ServerResponse, status: number, payload: unknown): void => sendJsonFor(req, r, status, payload);
    setCors(res, corsOrigin);
    const method = req.method ?? 'GET';
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const pathname = url.pathname;

    try {
      activity.observe(req, res, method, pathname);
      if (method === 'GET' && pathname === '/api/health') {
        const ok = await store.ping();
        sendJson(res, ok ? 200 : 503, {
          ok,
          db: ok ? 'connected' : 'error',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const handledEconomy = await handleEconomyRoute(req, res, url, {
        store,
        mpStore,
        sendJson,
        readJsonBody,
      });
      if (handledEconomy) return;

      const handledMp = await handleMultiplayerRoute(req, res, url, {
        store,
        mpStore,
        hub,
        hasAdminToken: Boolean(adminToken),
        sendJson,
        readJsonBody,
        parseSummary,
        checkAdminAuth: (r, u) => checkAdminAuth(r, u, adminToken, failClosedAdmin),
      });
      if (handledMp) return;

      const handledUpdates = await handleUpdatesRoute(req, res, url, {
        updatesStore,
        mpStore,
        sendJson,
        readJsonBody,
        checkAdminAuth: (r, u) => checkAdminAuth(r, u, adminToken, failClosedAdmin),
      });
      if (handledUpdates) return;

      if (adminPath && method === 'GET' && (pathname === adminPath || pathname === `${adminPath}/`)) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'X-Robots-Tag': 'noindex, nofollow',
        });
        res.end(
          renderAdminDashboardHtml(Boolean(adminToken) || failClosedAdmin, {
            activityHref: `${adminPath}/activity`,
          }),
        );
        return;
      }

      if (
        adminPath &&
        method === 'GET' &&
        (pathname === `${adminPath}/activity` || pathname === `${adminPath}/activity/`)
      ) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'X-Robots-Tag': 'noindex, nofollow',
        });
        res.end(
          renderActivityDashboardHtml({
            requiresToken: Boolean(adminToken) || failClosedAdmin,
            adminHref: adminPath,
          }),
        );
        return;
      }

      if (adminPath !== '/admin' && (pathname === '/admin' || pathname.startsWith('/admin/'))) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/stats') {
        if (!checkAdminAuth(req, url, adminToken, failClosedAdmin)) {
          sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
          return;
        }
        const sortParam = url.searchParams.get('sort') as AdminSortField | null;
        const sort: AdminSortField = sortParam && VALID_SORTS.has(sortParam) ? sortParam : 'last_seen';
        const limit = Number(url.searchParams.get('limit') ?? '100');
        const search = url.searchParams.get('search') ?? undefined;
        const stats = await store.getAdminStats({
          sort,
          limit: Number.isFinite(limit) ? limit : 100,
          search,
        });
        sendJson(res, 200, stats);
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/activity') {
        if (!checkAdminAuth(req, url, adminToken, failClosedAdmin)) {
          sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
          return;
        }
        const window = parseActivityWindow(url.searchParams.get('minutes'));
        const payload = await buildActivityResponse({
          monitor: activity,
          repository: opts.activityRepository ?? null,
          hub,
          windowMinutes: window.windowMinutes,
          stepMinutes: window.stepMinutes,
        });
        sendJson(res, 200, payload);
        return;
      }

      if (method === 'POST' && pathname === '/api/sessions/init') {
        const body = await readJsonBody(req);
        const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'].trim() : '';
        if (!UUID_RE.test(sessionId)) {
          sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
          return;
        }
        const summary = parseSummary(body['summary']) ?? undefined;
        const result = await store.initSession({
          sessionId,
          playerName: sanitizeName(body['playerName'], `Рыбак-${sessionId.slice(0, 4).toUpperCase()}`),
          source: sanitizeSource(body['source']),
          summary,
          stateJson: body['state'],
          includeState: Boolean(body['includeState']),
          meta: extractVisitMeta(req, body),
        });
        sendJson(res, result.isNew ? 201 : 200, { ok: true, ...result });
        return;
      }

      const sessionMatch = /^\/api\/sessions\/([^/]+)(?:\/(sync|profile))?$/.exec(pathname);
      if (sessionMatch) {
        const sessionId = sessionMatch[1] ?? '';
        const action = sessionMatch[2];
        if (!UUID_RE.test(sessionId)) {
          sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
          return;
        }

        if (!action && method === 'GET') {
          const auth = await authorizeSessionAccess({
            req,
            sessionId,
            store,
            mpStore,
            requireGuestSecret: false,
          });
          if (!auth.ok && auth.status !== 404) {
            sendJson(res, auth.status, { ok: false, error: auth.error });
            return;
          }
          const includeState = url.searchParams.get('includeState') !== 'false';
          const session = await store.getSession(sessionId, includeState);
          if (!session) {
            sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
            return;
          }
          sendJson(res, 200, { ok: true, session });
          return;
        }

        if (action === 'sync' && (method === 'PUT' || method === 'POST')) {
          const body = await readJsonBody(req);
          const auth = await authorizeSessionAccess({
            req,
            sessionId,
            store,
            mpStore,
            body,
            requireGuestSecret: false,
          });
          if (!auth.ok && auth.status !== 404) {
            sendJson(res, auth.status, { ok: false, error: auth.error });
            return;
          }
          const summary = parseSummary(body['summary']);
          if (!summary) {
            sendJson(res, 400, { ok: false, error: 'INVALID_SUMMARY' });
            return;
          }
          const result = await store.syncSession({
            sessionId,
            playerName: typeof body['playerName'] === 'string' ? sanitizeName(body['playerName']) : undefined,
            source: body['source'] !== undefined ? sanitizeSource(body['source']) : undefined,
            playSecondsDelta: clampNum(body['playSecondsDelta'], 0, 0, 300),
            summary,
            stateJson: body['state'],
            meta: extractVisitMeta(req, body),
          });
          sendJson(res, 200, { ok: true, ...result });
          return;
        }

        if (action === 'profile' && method === 'PATCH') {
          const body = await readJsonBody(req);
          const auth = await authorizeSessionAccess({
            req,
            sessionId,
            store,
            mpStore,
            body,
            requireGuestSecret: false,
          });
          if (!auth.ok) {
            sendJson(res, auth.status, { ok: false, error: auth.error });
            return;
          }
          if (typeof body['playerName'] !== 'string' || !body['playerName'].trim()) {
            sendJson(res, 400, { ok: false, error: 'INVALID_PLAYER_NAME' });
            return;
          }
          const updated = await store.renameSession(sessionId, sanitizeName(body['playerName']));
          if (!updated) {
            sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
            return;
          }
          sendJson(res, 200, { ok: true, session: updated });
          return;
        }
      }

      if ((method === 'GET' || method === 'HEAD') && opts.staticDir && !pathname.startsWith('/api/')) {
        if (tryServeStatic(req, res, opts.staticDir, pathname, method === 'HEAD')) return;
      }

      sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'INTERNAL_ERROR';
      if (msg === 'BODY_TOO_LARGE') {
        sendJson(res, 413, { ok: false, error: 'PAYLOAD_TOO_LARGE' });
        return;
      }
      if (msg === 'INVALID_JSON_OBJECT' || err instanceof SyntaxError) {
        sendJson(res, 400, { ok: false, error: 'INVALID_JSON' });
        return;
      }
      console.error('[server]', err);
      sendJson(res, 500, { ok: false, error: 'INTERNAL_SERVER_ERROR' });
    }
  };
}
