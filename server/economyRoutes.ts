/**
 * Authoritative Server Economy HTTP routes (/api/economy/:sessionId/*).
 * Enforces session ownership (Bearer authToken for registered accounts, X-Session-Secret for guests),
 * server-side catalog prices, transactional locking, and catch rate-limiting.
 */
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyServerBuyCabinUpgrade,
  applyServerBuyShopItem,
  applyServerClaimDailyKit,
  applyServerConvertToLiveBait,
  applyServerFulfillBounty,
  applyServerRegisterCatch,
  applyServerReleaseFish,
  applyServerSellAllFish,
  applyServerSellFish,
  applyServerSmokeFish,
  isValidItemCategory,
} from './economyLogic';
import type { MultiplayerStore } from './multiplayerTypes';
import type { SessionStore } from './types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Anti-abuse sliding window for catch registration (prevents rapid fake-catch farming)
const CATCH_WINDOW_MS = 60_000;
const MAX_CATCHES_PER_MINUTE = 18;
const MAX_CATCH_LIMITER_ENTRIES = 5_000;
const catchTimestampsBySession = new Map<string, number[]>();

export interface EconomyRouteDeps {
  readonly store: SessionStore;
  readonly mpStore: MultiplayerStore;
  readonly sendJson: (res: ServerResponse, status: number, payload: unknown) => void;
  readonly readJsonBody: (req: IncomingMessage) => Promise<Record<string, unknown>>;
  readonly onCatchRateLimited?: (req: IncomingMessage, sessionId: string) => void;
}

function safeTokenEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function extractBearerToken(req: IncomingMessage): string {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

export function extractSessionSecret(req: IncomingMessage, body?: Record<string, unknown>): string {
  const header = req.headers['x-session-secret'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  if (body && typeof body['sessionSecret'] === 'string' && body['sessionSecret'].trim()) {
    return body['sessionSecret'].trim();
  }
  return '';
}

export async function authorizeSessionAccess(params: {
  readonly req: IncomingMessage;
  readonly sessionId: string;
  readonly store: SessionStore;
  readonly mpStore: MultiplayerStore;
  readonly body?: Record<string, unknown>;
  readonly requireGuestSecret: boolean;
}): Promise<{ readonly ok: true } | { readonly ok: false; readonly status: number; readonly error: string }> {
  const { req, sessionId, store, mpStore, body, requireGuestSecret } = params;
  const authInfo = await store.getSessionAuth(sessionId);
  const bearer =
    extractBearerToken(req) ||
    (body && typeof body['authToken'] === 'string' ? body['authToken'].trim() : '');

  // Fast path: match bearer directly against the session row's authToken (avoids a redundant second DB query)
  if (authInfo?.isRegistered && bearer && authInfo.authToken && safeTokenEqual(bearer, authInfo.authToken)) {
    return { ok: true };
  }

  // Fallback for multi-token or in-memory test setups where authToken lives in mpStore
  if (bearer && (!authInfo || authInfo.isRegistered)) {
    const verifiedBearer = await mpStore.verifyAuthToken(bearer);
    if (verifiedBearer && verifiedBearer.sessionId === sessionId) {
      return { ok: true };
    }
  }

  if (!authInfo) {
    return { ok: false, status: 404, error: 'SESSION_NOT_FOUND' };
  }

  if (authInfo.isRegistered) {
    return { ok: false, status: 401, error: 'AUTH_TOKEN_REQUIRED' };
  }

  if (requireGuestSecret && authInfo.sessionSecret) {
    const provided = extractSessionSecret(req, body);
    if (!safeTokenEqual(provided, authInfo.sessionSecret)) {
      return { ok: false, status: 401, error: 'SESSION_SECRET_REQUIRED' };
    }
  } else if (authInfo.sessionSecret) {
    // If guest provided a secret header, verify it is not forged
    const provided = extractSessionSecret(req, body);
    if (provided && !safeTokenEqual(provided, authInfo.sessionSecret)) {
      return { ok: false, status: 401, error: 'INVALID_SESSION_SECRET' };
    }
  }

  return { ok: true };
}

function checkCatchRateLimit(sessionId: string): boolean {
  const now = Date.now();
  if (catchTimestampsBySession.size > MAX_CATCH_LIMITER_ENTRIES) {
    for (const [k, ts] of catchTimestampsBySession) {
      if (ts.length === 0 || now - ts[ts.length - 1]! >= CATCH_WINDOW_MS) {
        catchTimestampsBySession.delete(k);
      }
    }
  }
  const prev = catchTimestampsBySession.get(sessionId) ?? [];
  const recent = prev.filter((t) => now - t < CATCH_WINDOW_MS);
  if (recent.length >= MAX_CATCHES_PER_MINUTE) {
    catchTimestampsBySession.set(sessionId, recent);
    return false;
  }
  recent.push(now);
  catchTimestampsBySession.set(sessionId, recent);
  return true;
}

export async function handleEconomyRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: EconomyRouteDeps,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const pathname = url.pathname;
  const match = /^\/api\/economy\/([^/]+)(?:\/([a-z-]+))?$/.exec(pathname);
  if (!match) return false;

  const { store, mpStore, sendJson, readJsonBody } = deps;
  const sessionId = decodeURIComponent(match[1] ?? '');
  const action = match[2];

  if (!UUID_RE.test(sessionId)) {
    sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
    return true;
  }

  const body = method === 'POST' ? await readJsonBody(req) : undefined;
  const auth = await authorizeSessionAccess({
    req,
    sessionId,
    store,
    mpStore,
    body,
    requireGuestSecret: true,
  });
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return true;
  }

  // GET /api/economy/:sessionId — authoritative wallet, inventory, cabinUpgrades, keepnet
  if (method === 'GET' && !action) {
    const economy = await store.getEconomy(sessionId);
    if (!economy) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, 200, { ok: true, economy });
    return true;
  }

  if (method !== 'POST' || !action || !body) {
    return false;
  }

  if (action === 'buy') {
    const category = body['category'];
    const itemId = typeof body['itemId'] === 'string' ? body['itemId'].trim() : '';
    if (!isValidItemCategory(category) || !itemId) {
      sendJson(res, 400, { ok: false, error: 'INVALID_ITEM_REQUEST' });
      return true;
    }
    const rawHours = typeof body['currentSimHours'] === 'number' && Number.isFinite(body['currentSimHours'])
      ? body['currentSimHours']
      : undefined;
    const sessionRow = rawHours === undefined ? await store.getSession(sessionId, false) : null;
    const simHours = rawHours ?? (sessionRow ? (sessionRow.simDay - 1) * 24 + sessionRow.simHour : undefined);
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerBuyShopItem(eco, category, itemId, undefined, simHours);
      return r.ok
        ? {
            result: r,
            tx: {
              txType: 'shop_buy',
              moneyDelta: -r.spent,
              moneyAfter: r.economy.money,
              itemId,
              category,
              details: { name: r.name, instanceId: r.item.instanceId, quantity: r.item.quantity },
            },
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (action === 'cabin-upgrade') {
    const upgradeId = typeof body['upgradeId'] === 'string' ? body['upgradeId'].trim() : '';
    if (!upgradeId) {
      sendJson(res, 400, { ok: false, error: 'INVALID_UPGRADE_ID' });
      return true;
    }
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerBuyCabinUpgrade(eco, upgradeId);
      return r.ok
        ? {
            result: r,
            tx: {
              txType: 'cabin_upgrade',
              moneyDelta: -r.spent,
              moneyAfter: r.economy.money,
              itemId: upgradeId,
              category: 'cabin_upgrade',
              details: { name: r.name },
            },
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (action === 'sell-fish') {
    const fishId = Number(body['fishId']);
    if (!Number.isInteger(fishId) || fishId <= 0) {
      sendJson(res, 400, { ok: false, error: 'INVALID_FISH_ID' });
      return true;
    }
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerSellFish(eco, fishId);
      return r.ok
        ? {
            result: r,
            tx: {
              txType: 'sell_fish',
              moneyDelta: r.earned,
              moneyAfter: r.economy.money,
              details: { fishId },
            },
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (action === 'sell-all') {
    const skipDay =
      typeof body['skipBountyForSimDay'] === 'number' && Number.isFinite(body['skipBountyForSimDay'])
        ? Math.max(1, Math.floor(body['skipBountyForSimDay']))
        : undefined;
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerSellAllFish(eco, undefined, skipDay);
      return r.ok
        ? {
            result: r,
            tx:
              r.count > 0
                ? {
                    txType: 'sell_all',
                    moneyDelta: r.earned,
                    moneyAfter: r.economy.money,
                    details: { count: r.count, skippedBountyCount: r.skippedBountyCount },
                  }
                : undefined,
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, 200, result);
    return true;
  }

  if (action === 'fulfill-bounty') {
    const fishId = Number(body['fishId']);
    const orderId = typeof body['orderId'] === 'string' ? body['orderId'].trim() : '';
    const rawDay = typeof body['simDay'] === 'number' && Number.isFinite(body['simDay'])
      ? Math.max(1, Math.floor(body['simDay']))
      : undefined;
    if (!Number.isInteger(fishId) || fishId <= 0 || !orderId) {
      sendJson(res, 400, { ok: false, error: 'INVALID_BOUNTY_REQUEST' });
      return true;
    }
    const sessionRow = rawDay === undefined ? await store.getSession(sessionId, false) : null;
    const simDay = rawDay ?? sessionRow?.simDay ?? 1;
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerFulfillBounty(eco, fishId, orderId, simDay);
      return r.ok
        ? {
            result: r,
            tx: {
              txType: 'fulfill_bounty',
              moneyDelta: r.earned,
              moneyAfter: r.economy.money,
              itemId: orderId,
              category: 'bounty',
              details: { fishId, bonus: r.bonus, completed: r.completed, delivered: r.delivered },
            },
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (action === 'smoke-fish') {
    const fishId = Number(body['fishId']);
    if (!Number.isInteger(fishId) || fishId <= 0) {
      sendJson(res, 400, { ok: false, error: 'INVALID_FISH_ID' });
      return true;
    }
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerSmokeFish(eco, fishId);
      return r.ok
        ? {
            result: r,
            tx: {
              txType: 'smoke_fish',
              moneyDelta: 0,
              moneyAfter: r.economy.money,
              details: { fishId },
            },
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (action === 'live-bait') {
    const fishId = Number(body['fishId']);
    if (!Number.isInteger(fishId) || fishId <= 0) {
      sendJson(res, 400, { ok: false, error: 'INVALID_FISH_ID' });
      return true;
    }
    const rawHours = typeof body['currentSimHours'] === 'number' && Number.isFinite(body['currentSimHours'])
      ? body['currentSimHours']
      : undefined;
    const sessionRow = rawHours === undefined ? await store.getSession(sessionId, false) : null;
    const simHours = rawHours ?? (sessionRow ? (sessionRow.simDay - 1) * 24 + sessionRow.simHour : undefined);
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerConvertToLiveBait(eco, fishId, undefined, simHours);
      return r.ok
        ? {
            result: r,
            tx: {
              txType: 'live_bait',
              moneyDelta: 0,
              moneyAfter: r.economy.money,
              itemId: r.baitId,
              category: 'bait',
              details: { fishId },
            },
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (action === 'release-fish') {
    const fishId = Number(body['fishId']);
    if (!Number.isInteger(fishId) || fishId <= 0) {
      sendJson(res, 400, { ok: false, error: 'INVALID_FISH_ID' });
      return true;
    }
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerReleaseFish(eco, fishId);
      return { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, 200, result);
    return true;
  }

  if (action === 'daily-kit') {
    const simDay = Number(body['simDay'] ?? 1);
    const rawKitId = body['kitId'];
    if (rawKitId !== undefined && typeof rawKitId !== 'string') {
      sendJson(res, 400, { ok: false, error: 'INVALID_KIT' });
      return true;
    }
    const kitId = typeof rawKitId === 'string' && rawKitId.trim() ? rawKitId.trim() : undefined;
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerClaimDailyKit(eco, simDay, kitId);
      return r.ok
        ? {
            result: r,
            tx: {
              txType: 'daily_kit',
              moneyDelta: 0,
              moneyAfter: r.economy.money,
              details: { simDay, kitId: r.kitId, grantedRod: r.grantedRod },
            },
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (action === 'catch') {
    if (!checkCatchRateLimit(sessionId)) {
      deps.onCatchRateLimited?.(req, sessionId);
      sendJson(res, 429, { ok: false, error: 'CATCH_RATE_LIMITED' });
      return true;
    }
    const speciesId = typeof body['speciesId'] === 'string' ? body['speciesId'].trim() : '';
    const weightKg = Number(body['weightKg']);
    const caughtWaterbodyId =
      typeof body['caughtWaterbodyId'] === 'string' && body['caughtWaterbodyId'].trim()
        ? body['caughtWaterbodyId'].trim()
        : 'chiganak';
    const result = await store.runEconomyMutation(sessionId, (eco) => {
      const r = applyServerRegisterCatch(eco, {
        fishId: typeof body['fishId'] === 'number' ? body['fishId'] : undefined,
        speciesId,
        weightKg,
        lengthCm: typeof body['lengthCm'] === 'number' ? body['lengthCm'] : undefined,
        caughtDay: typeof body['caughtDay'] === 'number' ? body['caughtDay'] : undefined,
        caughtWaterbodyId,
        trackedFishId: typeof body['trackedFishId'] === 'string' ? body['trackedFishId'] : null,
        nickname: typeof body['nickname'] === 'string' ? body['nickname'] : null,
      });
      return r.ok
        ? {
            result: r,
            tx: {
              txType: 'catch_register',
              moneyDelta: 0,
              moneyAfter: r.economy.money,
              itemId: r.fish.speciesId,
              category: 'fish',
              details: { fishId: r.fish.id, weightKg: r.fish.weightKg, isTrophy: r.fish.isTrophy },
            },
          }
        : { result: r };
    });
    if (!result) {
      sendJson(res, 404, { ok: false, error: 'SESSION_NOT_FOUND' });
      return true;
    }
    sendJson(res, result.ok ? 201 : 400, result);
    return true;
  }

  return false;
}
