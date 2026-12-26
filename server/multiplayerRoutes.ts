/**
 * HTTP routes for painless registration/login, multiplayer presence/SSE,
 * registered-only chat, network activity log, and shared waterbody fish pools.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ActivityAlertKind } from './activityMonitor';
import { type AdminAuthChecker, sendAdminUnauthorized } from './adminAuth';
import { buildAdminHotspotsReport } from './adminHotspots';
import { hashPasswordAsync, validatePassword, validateUsername } from './authCrypto';
import type { AuthRateGuard } from './authRateGuard';
import type { RateLimitStatus } from './rateLimiter';
import {
  cloneServerEconomy,
  createInitialServerEconomy,
  loadServerEconomyCatalogs,
  MAX_MONEY,
  reconcileClientSync,
} from './economyLogic';
import { InMemorySessionStore } from './inMemorySessionStore';
import type { MultiplayerHub } from './multiplayerHub';
import type {
  LeaderboardResponse,
  MultiplayerStore,
  NetworkEventKind,
  ScreenKind,
  WaterbodyPoolRecord,
} from './multiplayerTypes';
import type { SessionProgressSummary, SessionStore } from './types';
import { loadServerCatalogBundle } from './waterbodyPoolLogic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CHAT_WINDOW_MS = 60_000;
const MAX_CHAT_PER_MINUTE = 20;
const MAX_CHAT_LIMITER_ENTRIES = 5_000;
const chatTimestampsBySession = new Map<string, number[]>();

const LEADERBOARD_CACHE_TTL_MS = 20_000;
const POOLS_CACHE_TTL_MS = 10_000;

interface StoreReadCache {
  leaderboard?: { data: LeaderboardResponse; expiresAtMs: number };
  pools?: { data: WaterbodyPoolRecord[]; expiresAtMs: number };
}

const readCacheByStore = new WeakMap<MultiplayerStore, StoreReadCache>();

function getStoreCache(mpStore: MultiplayerStore): StoreReadCache {
  let c = readCacheByStore.get(mpStore);
  if (!c) {
    c = {};
    readCacheByStore.set(mpStore, c);
  }
  return c;
}

function invalidatePoolsCache(mpStore: MultiplayerStore, invalidateLeaderboard = false): void {
  const c = readCacheByStore.get(mpStore);
  if (!c) return;
  c.pools = undefined;
  if (invalidateLeaderboard) c.leaderboard = undefined;
}

async function getCachedPools(mpStore: MultiplayerStore): Promise<WaterbodyPoolRecord[]> {
  const c = getStoreCache(mpStore);
  const now = Date.now();
  if (c.pools && c.pools.expiresAtMs > now) return c.pools.data;
  const data = await mpStore.getAllWaterbodyPools();
  c.pools = { data, expiresAtMs: now + POOLS_CACHE_TTL_MS };
  return data;
}

function checkChatRateLimit(sessionId: string): boolean {
  const now = Date.now();
  if (chatTimestampsBySession.size > MAX_CHAT_LIMITER_ENTRIES) {
    for (const [k, ts] of chatTimestampsBySession) {
      if (ts.length === 0 || now - ts[ts.length - 1]! >= CHAT_WINDOW_MS) {
        chatTimestampsBySession.delete(k);
      }
    }
  }
  const prev = chatTimestampsBySession.get(sessionId) ?? [];
  const recent = prev.filter((t) => now - t < CHAT_WINDOW_MS);
  if (recent.length >= MAX_CHAT_PER_MINUTE) {
    chatTimestampsBySession.set(sessionId, recent);
    return false;
  }
  recent.push(now);
  chatTimestampsBySession.set(sessionId, recent);
  return true;
}
const VALID_EVENTS = new Set<NetworkEventKind>([
  'catch',
  'trophy',
  'line_break',
  'rod_break',
  'bite_off',
  'release',
  'join',
]);

export interface MultiplayerRouteDeps {
  readonly store: SessionStore;
  readonly mpStore: MultiplayerStore;
  readonly hub: MultiplayerHub;
  readonly hasAdminToken: boolean;
  readonly sendJson: (res: ServerResponse, status: number, payload: unknown) => void;
  readonly readJsonBody: (req: IncomingMessage) => Promise<Record<string, unknown>>;
  readonly parseSummary: (raw: unknown) => SessionProgressSummary | null;
  readonly checkAdminAuth: AdminAuthChecker;
  readonly checkAdminTokenAuth: AdminAuthChecker;
  readonly authGuard: AuthRateGuard;
  readonly clientIp: (req: IncomingMessage) => string;
  readonly recordAlert?: (input: {
    readonly kind: ActivityAlertKind;
    readonly ip: string;
    readonly path: string;
    readonly status: number;
    readonly detail: string;
  }) => void;
}

function sendRateLimited(
  res: ServerResponse,
  sendJson: MultiplayerRouteDeps['sendJson'],
  status: RateLimitStatus,
): void {
  res.setHeader('Retry-After', String(status.retryAfterSec));
  sendJson(res, 429, { ok: false, error: 'TOO_MANY_ATTEMPTS', retryAfterSec: status.retryAfterSec });
}

function extractBearerToken(req: IncomingMessage): string {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function sanitizeScreen(raw: unknown): ScreenKind {
  if (raw === 'base' || raw === 'fishing') return raw;
  return 'menu';
}

function sanitizeShortText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function serializePoolForClient(p: WaterbodyPoolRecord) {
  return {
    waterbodyId: p.waterbodyId,
    name: p.name,
    simDay: p.simDay,
    cohorts: p.cohorts,
    trackedFish: p.trackedFish,
    totalCaughtCount: p.totalCaughtCount,
    totalCaughtKg: p.totalCaughtKg,
    totalReleasedCount: p.totalReleasedCount,
    updatedAt: p.updatedAt,
  };
}

export async function handleMultiplayerRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: MultiplayerRouteDeps,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const pathname = url.pathname;
  const { store, mpStore, hub, hasAdminToken, sendJson, readJsonBody, parseSummary, checkAdminAuth, authGuard, clientIp, recordAlert } =
    deps;

  // --- Auth (painless username + password, no external OAuth) ---
  if (method === 'POST' && pathname === '/api/auth/register') {
    const ip = clientIp(req);
    const registerLimit = authGuard.checkRegister(ip);
    if (!registerLimit.allowed) {
      recordAlert?.({
        kind: 'auth_rate_limit',
        ip,
        path: pathname,
        status: 429,
        detail: `register rate limit (retry ${registerLimit.retryAfterSec}s)`,
      });
      sendRateLimited(res, sendJson, registerLimit);
      return true;
    }
    const body = await readJsonBody(req);
    const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'].trim() : '';
    if (!UUID_RE.test(sessionId)) {
      sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
      return true;
    }
    const u = validateUsername(body['username']);
    if (!u.ok) {
      sendJson(res, 400, { ok: false, error: u.error });
      return true;
    }
    const p = validatePassword(body['password']);
    if (!p.ok) {
      sendJson(res, 400, { ok: false, error: p.error });
      return true;
    }
    const existingEco = (await store.getEconomy(sessionId)) ?? createInitialServerEconomy();
    const { economy: reconciledEco, sanitizedState } =
      body['state'] !== undefined
        ? reconcileClientSync(existingEco, body['state'])
        : { economy: existingEco, sanitizedState: undefined };
    const parsedSummary = parseSummary(body['summary']);
    const safeSummary = parsedSummary
      ? { ...parsedSummary, money: reconciledEco.money, keepnetCount: reconciledEco.keepnet.length }
      : undefined;

    const result = await mpStore.registerAccount({
      sessionId,
      username: u.username,
      usernameLower: u.lower,
      passwordHash: await hashPasswordAsync(p.password),
      stateJson: sanitizedState,
      summary: safeSummary,
    });
    if (!result.ok) {
      sendJson(res, result.error === 'USERNAME_TAKEN' ? 409 : 400, result);
      return true;
    }
    if (store instanceof InMemorySessionStore) {
      store.bindRegisteredAccount(sessionId, result.account.accountId, result.account.username, result.authToken);
    }
    invalidatePoolsCache(mpStore, true);
    sendJson(res, 201, {
      ...result,
      economy: result.economy ?? cloneServerEconomy(reconciledEco),
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const u = validateUsername(body['username']);
    if (!u.ok) {
      sendJson(res, 400, { ok: false, error: u.error });
      return true;
    }
    const p = validatePassword(body['password']);
    if (!p.ok) {
      sendJson(res, 400, { ok: false, error: p.error });
      return true;
    }
    const ip = clientIp(req);
    const loginLimit = authGuard.checkLogin(ip, u.lower);
    if (!loginLimit.allowed) {
      recordAlert?.({
        kind: 'auth_rate_limit',
        ip,
        path: pathname,
        status: 429,
        detail: `login blocked for "${u.lower}" (retry ${loginLimit.retryAfterSec}s)`,
      });
      sendRateLimited(res, sendJson, loginLimit);
      return true;
    }
    const result = await mpStore.loginAccount({ usernameLower: u.lower, password: p.password });
    if (!result.ok) {
      authGuard.recordLoginFailure(u.lower);
      sendJson(res, 401, result);
      return true;
    }
    authGuard.recordLoginSuccess(u.lower);
    if (store instanceof InMemorySessionStore) {
      store.bindRegisteredAccount(result.sessionId, result.account.accountId, result.account.username, result.authToken);
    }
    const eco = result.economy ?? (await store.getEconomy(result.sessionId)) ?? undefined;
    sendJson(res, 200, { ...result, ...(eco ? { economy: eco } : {}) });
    return true;
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const token = extractBearerToken(req);
    const verified = await mpStore.verifyAuthToken(token);
    if (!verified) {
      sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
      return true;
    }
    sendJson(res, 200, { ok: true, ...verified });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const token = extractBearerToken(req);
    await mpStore.logoutSession(token);
    sendJson(res, 200, { ok: true });
    return true;
  }

  // --- Multiplayer Presence & SSE ---
  if (method === 'POST' && pathname === '/api/multiplayer/heartbeat') {
    const body = await readJsonBody(req);
    const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'].trim() : '';
    if (!UUID_RE.test(sessionId)) {
      sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
      return true;
    }
    const token = extractBearerToken(req);
    const verified = token ? await mpStore.verifyAuthToken(token) : null;
    const isRegistered = Boolean(verified);
    const playerName = verified
      ? sanitizeShortText(body['playerName'], verified.account.username, 32)
      : sanitizeShortText(body['playerName'], `Рыбак-${sessionId.slice(0, 4).toUpperCase()}`, 32);

    const presence = hub.upsertPresence({
      sessionId,
      playerName,
      isRegistered,
      currentNodeId: sanitizeShortText(body['currentNodeId'], 'spot_chiganak', 64),
      screen: sanitizeScreen(body['screen']),
      simDay: Number.isFinite(Number(body['simDay'])) ? Math.max(1, Math.round(Number(body['simDay']))) : 1,
      simHour: Number.isFinite(Number(body['simHour'])) ? Number(body['simHour']) : 5.5,
      rodPhase: sanitizeShortText(body['rodPhase'], 'idle', 24),
      totalCaughtCount: Number.isFinite(Number(body['totalCaughtCount'])) ? Math.max(0, Math.round(Number(body['totalCaughtCount']))) : 0,
      personalBestWeightKg: Number.isFinite(Number(body['personalBestWeightKg'])) ? Math.max(0, Number(body['personalBestWeightKg'])) : 0,
    });
    const compact = body['compact'] === true;
    if (compact) {
      sendJson(res, 200, { ok: true, presence });
      return true;
    }
    const onlinePlayers = hub.getOnlinePlayers();
    sendJson(res, 200, {
      ok: true,
      presence,
      onlinePlayers,
      nearbyPlayers: hub.getNearbyPlayers(sessionId, undefined, undefined, onlinePlayers),
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/multiplayer/leave') {
    const body = await readJsonBody(req);
    const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'].trim() : '';
    if (UUID_RE.test(sessionId)) {
      hub.removePresence(sessionId);
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'GET' && pathname === '/api/multiplayer/state') {
    const rawNodeId = url.searchParams.get('nodeId');
    const nodeId = rawNodeId ? sanitizeShortText(rawNodeId, '', 64) || undefined : undefined;
    const [chatMessages, networkEvents, pools] = await Promise.all([
      mpStore.getRecentChat(50, nodeId),
      mpStore.getRecentEvents(60, nodeId),
      getCachedPools(mpStore),
    ]);
    sendJson(res, 200, {
      ok: true,
      nodeId: nodeId ?? null,
      onlinePlayers: hub.getOnlinePlayers(),
      chatMessages,
      networkEvents,
      pools: pools.map(serializePoolForClient),
    });
    return true;
  }

  if (method === 'GET' && pathname === '/api/multiplayer/stream') {
    const rawNodeId = url.searchParams.get('nodeId');
    const nodeId = rawNodeId ? sanitizeShortText(rawNodeId, '', 64) || undefined : undefined;
    const waterbodyId = nodeId ? (loadServerCatalogBundle().nodeToWaterbody[nodeId] ?? null) : null;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    hub.addSseClient(res, nodeId ?? null, waterbodyId);
    const [chatMessages, networkEvents, pools] = await Promise.all([
      mpStore.getRecentChat(50, nodeId),
      mpStore.getRecentEvents(60, nodeId),
      getCachedPools(mpStore),
    ]);
    hub.sendSseEvent(res, 'snapshot', {
      nodeId: nodeId ?? null,
      onlinePlayers: hub.getOnlinePlayers(),
      chatMessages,
      networkEvents,
      pools: pools.map(serializePoolForClient),
    });
    return true;
  }

  // --- Open Chat (both registered players and guests) ---
  if (method === 'POST' && pathname === '/api/multiplayer/chat') {
    const body = await readJsonBody(req);
    const token = extractBearerToken(req);
    const verified = token ? await mpStore.verifyAuthToken(token) : null;
    const rawSid = typeof body['sessionId'] === 'string' ? body['sessionId'].trim() : '';
    const sessionId = verified ? verified.sessionId : rawSid;
    if (!UUID_RE.test(sessionId)) {
      sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
      return true;
    }
    const text = sanitizeShortText(body['text'], '', 280);
    if (!text) {
      sendJson(res, 400, { ok: false, error: 'EMPTY_MESSAGE' });
      return true;
    }
    if (mpStore.getActiveChatMute) {
      const mute = await mpStore.getActiveChatMute(sessionId);
      if (mute) {
        recordAlert?.({
          kind: 'chat_muted',
          ip: clientIp(req),
          path: pathname,
          status: 403,
          detail: `muted session ${sessionId.slice(0, 8)} until ${mute.mutedUntil}${mute.reason ? ` (${mute.reason})` : ''}`,
        });
        sendJson(res, 403, {
          ok: false,
          error: 'CHAT_MUTED',
          mutedUntil: mute.mutedUntil,
          reason: mute.reason,
          message: mute.reason ? `Чат заблокирован: ${mute.reason}` : 'Отправка сообщений временно ограничена администратором.',
        });
        return true;
      }
    }
    if (!checkChatRateLimit(sessionId)) {
      recordAlert?.({
        kind: 'chat_rate_limit',
        ip: clientIp(req),
        path: pathname,
        status: 429,
        detail: `chat flood from session ${sessionId.slice(0, 8)}`,
      });
      sendJson(res, 429, {
        ok: false,
        error: 'RATE_LIMITED',
        message: 'Слишком частые сообщения — подождите немного.',
      });
      return true;
    }
    const playerName = verified
      ? verified.account.username
      : sanitizeShortText(body['playerName'], `Рыбак-${sessionId.slice(0, 4).toUpperCase()}`, 32);
    const msg = await mpStore.addChatMessage({
      sessionId,
      accountId: verified ? verified.account.accountId : null,
      playerName,
      channel: sanitizeShortText(body['channel'], 'location', 32),
      nodeId: sanitizeShortText(body['nodeId'], 'spot_chiganak', 64),
      simHour: Number.isFinite(Number(body['simHour'])) ? Number(body['simHour']) : 5.5,
      text,
    });
    hub.broadcast('chat', msg, msg.nodeId);
    sendJson(res, 201, { ok: true, message: msg });
    return true;
  }

  // --- Shared Network Log & Waterbody Pool Events ---
  if (method === 'POST' && pathname === '/api/multiplayer/events') {
    const body = await readJsonBody(req);
    const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'].trim() : '';
    if (!UUID_RE.test(sessionId)) {
      sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
      return true;
    }
    const kindRaw = typeof body['eventKind'] === 'string' ? body['eventKind'] : '';
    if (!VALID_EVENTS.has(kindRaw as NetworkEventKind)) {
      sendJson(res, 400, { ok: false, error: 'INVALID_EVENT_KIND' });
      return true;
    }
    const eventKind = kindRaw as NetworkEventKind;
    const playerName = sanitizeShortText(body['playerName'], `Рыбак-${sessionId.slice(0, 4).toUpperCase()}`, 32);
    const nodeId = sanitizeShortText(body['nodeId'], 'spot_chiganak', 64);
    const waterbodyId = typeof body['waterbodyId'] === 'string' && body['waterbodyId'].trim()
      ? body['waterbodyId'].trim().slice(0, 64)
      : null;
    const speciesId = typeof body['speciesId'] === 'string' && body['speciesId'].trim()
      ? body['speciesId'].trim().slice(0, 48)
      : null;
    const rawWeight = Number.isFinite(Number(body['weightKg'])) ? Number(body['weightKg']) : null;
    let weightKg = rawWeight;
    if ((eventKind === 'catch' || eventKind === 'trophy') && speciesId) {
      const econCatalogs = loadServerEconomyCatalogs();
      const spDef = econCatalogs.speciesMap[speciesId];
      if (!spDef) {
        sendJson(res, 400, { ok: false, error: 'UNKNOWN_SPECIES' });
        return true;
      }
      if (rawWeight === null || rawWeight <= 0 || rawWeight > spDef.maxWeightKg * 1.05) {
        sendJson(res, 400, { ok: false, error: 'WEIGHT_OUT_OF_RANGE' });
        return true;
      }
      weightKg = Math.round(Math.max(spDef.minWeightKg, Math.min(spDef.maxWeightKg, rawWeight)) * 1000) / 1000;
    }
    const message = sanitizeShortText(body['message'], eventKind, 240);

    const record = await mpStore.addNetworkEvent({
      sessionId,
      playerName,
      eventKind,
      nodeId,
      waterbodyId,
      speciesId,
      weightKg,
      message,
    });
    hub.broadcast('event', record, record.nodeId);

    let updatedPool: WaterbodyPoolRecord | null = null;
    if (waterbodyId && speciesId) {
      const outcome =
        eventKind === 'catch' || eventKind === 'trophy'
          ? 'caught'
          : eventKind === 'release'
            ? 'released'
            : eventKind === 'line_break' || eventKind === 'bite_off'
              ? 'line_break'
              : eventKind === 'rod_break'
                ? 'rod_break'
                : null;
      if (outcome) {
        const resPool = await mpStore.recordPoolOutcome({
          waterbodyId,
          sessionId,
          playerName,
          speciesId,
          weightKg: weightKg ?? 0.25,
          outcome,
          trackedFishId: typeof body['trackedFishId'] === 'string' ? body['trackedFishId'] : null,
          nickname: typeof body['nickname'] === 'string' ? body['nickname'] : null,
        });
        if (resPool) {
          updatedPool = resPool.pool;
          invalidatePoolsCache(mpStore, outcome === 'caught');
          hub.broadcastPoolUpdate(serializePoolForClient(updatedPool));
        }
      }
    }

    sendJson(res, 201, {
      ok: true,
      event: record,
      pool: updatedPool ? serializePoolForClient(updatedPool) : null,
    });
    return true;
  }

  // --- Global Leaderboard ---
  if (method === 'GET' && pathname === '/api/leaderboard') {
    const cache = getStoreCache(mpStore);
    const now = Date.now();
    let lb: LeaderboardResponse;
    if (cache.leaderboard && cache.leaderboard.expiresAtMs > now) {
      lb = cache.leaderboard.data;
    } else {
      lb = await mpStore.getLeaderboard();
      cache.leaderboard = { data: lb, expiresAtMs: now + LEADERBOARD_CACHE_TTL_MS };
    }
    sendJson(res, 200, { ok: true, ...lb });
    return true;
  }

  // --- Admin Grant Money (strictly requires configured ADMIN_TOKEN) ---
  const grantMatch = /^\/api\/admin\/sessions\/([^/]+)\/grant$/.exec(pathname);
  if (method === 'POST' && grantMatch) {
    if (!hasAdminToken) {
      sendJson(res, 403, { ok: false, error: 'ADMIN_TOKEN_NOT_CONFIGURED' });
      return true;
    }
    const auth = await deps.checkAdminTokenAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const sessionId = decodeURIComponent(grantMatch[1] ?? '');
    if (!UUID_RE.test(sessionId)) {
      sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const amount = Number(body['amount'] ?? 0);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      sendJson(res, 400, { ok: false, error: 'INVALID_AMOUNT' });
      return true;
    }
    const safeAmount = Math.round(amount);
    const mutRes = await store.runEconomyMutation(sessionId, (eco) => {
      eco.money = Math.min(MAX_MONEY, eco.money + safeAmount);
      return {
        result: { ok: true as const, money: eco.money, economy: cloneServerEconomy(eco) },
        tx: {
          txType: 'admin_grant',
          moneyDelta: safeAmount,
          moneyAfter: eco.money,
          details: { grantedBy: 'admin' },
        },
      };
    });
    if (!mutRes) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    if (!mutRes.ok) {
      sendJson(res, 400, mutRes);
      return true;
    }
    sendJson(res, 200, { ok: true, sessionId, money: mutRes.money, economy: mutRes.economy });
    return true;
  }

  // --- Shared Waterbody Fish Pools ---
  if (method === 'GET' && pathname === '/api/waterbodies/pools') {
    const pools = await getCachedPools(mpStore);
    sendJson(res, 200, { ok: true, pools: pools.map(serializePoolForClient) });
    return true;
  }

  // --- Admin Ecosystem Analytics & Simulator ---
  if (method === 'GET' && pathname === '/api/admin/ecosystem') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const report = await mpStore.getAdminEcosystemReport();
    sendJson(res, 200, { ok: true, ...report });
    return true;
  }

  if (method === 'GET' && pathname === '/api/admin/hotspots') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const ecoReport = await mpStore.getAdminEcosystemReport();
    const hotspots = buildAdminHotspotsReport(ecoReport);
    sendJson(res, 200, { ok: true, ...hotspots });
    return true;
  }

  if (method === 'POST' && pathname === '/api/admin/ecosystem/tick') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const body = await readJsonBody(req);
    const days = Math.max(0.05, Math.min(365, Number(body['days']) || 1));
    const updated = await mpStore.advanceAllPools(days);
    invalidatePoolsCache(mpStore, false);
    for (const p of updated) {
      hub.broadcastPoolUpdate(serializePoolForClient(p));
    }
    const report = await mpStore.getAdminEcosystemReport();
    sendJson(res, 200, { ok: true, ...report });
    return true;
  }

  const resetMatch = /^\/api\/admin\/ecosystem\/([^/]+)\/reset$/.exec(pathname);
  if (method === 'POST' && resetMatch) {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const wbId = decodeURIComponent(resetMatch[1] ?? '');
    const reset = await mpStore.resetWaterbodyPool(wbId);
    if (!reset) {
      sendJson(res, 404, { ok: false, error: 'WATERBODY_NOT_FOUND' });
      return true;
    }
    invalidatePoolsCache(mpStore, true);
    hub.broadcastPoolUpdate(serializePoolForClient(reset));
    const report = await mpStore.getAdminEcosystemReport();
    sendJson(res, 200, { ok: true, ...report });
    return true;
  }

  return false;
}
