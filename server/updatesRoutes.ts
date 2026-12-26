/**
 * HTTP routes for the Player Updates Board:
 * - GET /api/updates (public feed for Main Menu & Hunter Cabin)
 * - POST /api/admin/updates (admin create)
 * - PATCH /api/admin/updates/:id (admin edit / pin)
 * - DELETE /api/admin/updates/:id (admin delete)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { MultiplayerStore } from './multiplayerTypes';
import {
  VALID_UPDATE_CATEGORIES,
  type PatchPlayerUpdateInput,
  type PlayerUpdateCategory,
  type PlayerUpdateRecord,
  type UpdatesStore,
} from './updatesStore';

const UPDATES_CACHE_TTL_MS = 30_000;
const updatesCacheByStore = new WeakMap<
  UpdatesStore,
  Map<number, { updates: PlayerUpdateRecord[]; latestId: number | null; expiresAtMs: number }>
>();

function invalidateUpdatesCache(store: UpdatesStore): void {
  updatesCacheByStore.delete(store);
}

export interface UpdatesRouteDeps {
  readonly updatesStore: UpdatesStore;
  readonly mpStore: MultiplayerStore;
  readonly sendJson: (res: ServerResponse, status: number, payload: unknown) => void;
  readonly readJsonBody: (req: IncomingMessage) => Promise<Record<string, unknown>>;
  readonly checkAdminAuth: (req: IncomingMessage, url: URL) => boolean;
}

function extractBearer(req: IncomingMessage): string {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

async function authorizeAdmin(
  req: IncomingMessage,
  url: URL,
  deps: UpdatesRouteDeps,
): Promise<{ ok: true; author: string } | { ok: false }> {
  if (deps.checkAdminAuth(req, url)) {
    return { ok: true, author: 'Администрация' };
  }
  const bearer = extractBearer(req);
  if (bearer) {
    const verified = await deps.mpStore.verifyAuthToken(bearer);
    if (verified?.account.isAdmin) {
      return { ok: true, author: verified.account.username };
    }
  }
  return { ok: false };
}

function sanitizeLine(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeBody(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .trim()
    .slice(0, maxLen);
}

function parseCategory(raw: unknown): PlayerUpdateCategory {
  if (typeof raw === 'string' && VALID_UPDATE_CATEGORIES.has(raw as PlayerUpdateCategory)) {
    return raw as PlayerUpdateCategory;
  }
  return 'update';
}

export async function handleUpdatesRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: UpdatesRouteDeps,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const pathname = url.pathname;
  const { updatesStore, sendJson, readJsonBody } = deps;

  if (method === 'GET' && pathname === '/api/updates') {
    const rawLimit = Number(url.searchParams.get('limit') ?? '50');
    const safeLimit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.round(rawLimit))) : 50;
    const now = Date.now();
    let byLimit = updatesCacheByStore.get(updatesStore);
    const hit = byLimit?.get(safeLimit);
    if (hit && hit.expiresAtMs > now) {
      sendJson(res, 200, { ok: true, updates: hit.updates, latestId: hit.latestId });
      return true;
    }
    const updates = await updatesStore.list(safeLimit);
    const latestId = updates.reduce<number | null>(
      (max, item) => (max === null || item.id > max ? item.id : max),
      null,
    );
    if (!byLimit) {
      byLimit = new Map();
      updatesCacheByStore.set(updatesStore, byLimit);
    }
    if (byLimit.size > 16) byLimit.clear();
    byLimit.set(safeLimit, { updates, latestId, expiresAtMs: now + UPDATES_CACHE_TTL_MS });
    sendJson(res, 200, { ok: true, updates, latestId });
    return true;
  }

  if (method === 'GET' && pathname === '/api/admin/updates') {
    const auth = await authorizeAdmin(req, url, deps);
    if (!auth.ok) {
      sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
      return true;
    }
    const updates = await updatesStore.list(100);
    sendJson(res, 200, { ok: true, updates });
    return true;
  }

  if (method === 'POST' && pathname === '/api/admin/updates') {
    const auth = await authorizeAdmin(req, url, deps);
    if (!auth.ok) {
      sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
      return true;
    }
    const body = await readJsonBody(req);
    const title = sanitizeLine(body['title'], 120);
    const text = sanitizeBody(body['body'], 4000);
    if (title.length < 2) {
      sendJson(res, 400, { ok: false, error: 'INVALID_TITLE' });
      return true;
    }
    if (text.length < 2) {
      sendJson(res, 400, { ok: false, error: 'INVALID_BODY' });
      return true;
    }
    const authorOverride = sanitizeLine(body['author'], 40);
    const record = await updatesStore.create({
      title,
      body: text,
      category: parseCategory(body['category']),
      version: sanitizeLine(body['version'], 24),
      pinned: Boolean(body['pinned']),
      author: authorOverride || auth.author,
    });
    invalidateUpdatesCache(updatesStore);
    sendJson(res, 201, { ok: true, update: record });
    return true;
  }

  const itemMatch = /^\/api\/admin\/updates\/(\d+)$/.exec(pathname);
  if (itemMatch && (method === 'PATCH' || method === 'DELETE')) {
    const auth = await authorizeAdmin(req, url, deps);
    if (!auth.ok) {
      sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
      return true;
    }
    const id = Number(itemMatch[1]);
    if (!Number.isSafeInteger(id) || id <= 0) {
      sendJson(res, 400, { ok: false, error: 'INVALID_UPDATE_ID' });
      return true;
    }
    if (method === 'DELETE') {
      const removed = await updatesStore.remove(id);
      if (!removed) {
        sendJson(res, 404, { ok: false, error: 'UPDATE_NOT_FOUND' });
        return true;
      }
      invalidateUpdatesCache(updatesStore);
      sendJson(res, 200, { ok: true, deletedId: id });
      return true;
    }

    const body = await readJsonBody(req);
    const patch: {
      title?: string;
      body?: string;
      category?: PlayerUpdateCategory;
      version?: string;
      pinned?: boolean;
    } = {};
    if (body['title'] !== undefined) {
      const title = sanitizeLine(body['title'], 120);
      if (title.length < 2) {
        sendJson(res, 400, { ok: false, error: 'INVALID_TITLE' });
        return true;
      }
      patch.title = title;
    }
    if (body['body'] !== undefined) {
      const text = sanitizeBody(body['body'], 4000);
      if (text.length < 2) {
        sendJson(res, 400, { ok: false, error: 'INVALID_BODY' });
        return true;
      }
      patch.body = text;
    }
    if (body['category'] !== undefined) patch.category = parseCategory(body['category']);
    if (body['version'] !== undefined) patch.version = sanitizeLine(body['version'], 24);
    if (body['pinned'] !== undefined) patch.pinned = Boolean(body['pinned']);

    const updated = await updatesStore.update(id, patch as PatchPlayerUpdateInput);
    if (!updated) {
      sendJson(res, 404, { ok: false, error: 'UPDATE_NOT_FOUND' });
      return true;
    }
    invalidateUpdatesCache(updatesStore);
    sendJson(res, 200, { ok: true, update: updated });
    return true;
  }

  return false;
}
