/**
 * Admin moderation routes: chat inspection/deletion, persistent session chat mutes,
 * and cascade session/account deletion (GDPR / PRIVACY.md requests).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type AdminAuthChecker, sendAdminUnauthorized } from './adminAuth';
import { InMemorySessionStore } from './inMemorySessionStore';
import type { MultiplayerHub } from './multiplayerHub';
import type { MultiplayerStore } from './multiplayerTypes';
import type { SessionStore } from './types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface AdminModerationDeps {
  readonly store: SessionStore;
  readonly mpStore: MultiplayerStore;
  readonly hub: MultiplayerHub;
  readonly sendJson: (res: ServerResponse, status: number, payload: unknown) => void;
  readonly readJsonBody: (req: IncomingMessage) => Promise<Record<string, unknown>>;
  readonly checkAdminAuth: AdminAuthChecker;
}

export async function handleAdminModerationRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: AdminModerationDeps,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const pathname = url.pathname;
  const { store, mpStore, hub, sendJson, readJsonBody, checkAdminAuth } = deps;

  if (method === 'GET' && pathname === '/api/admin/chat') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const rawLimit = Number(url.searchParams.get('limit') ?? '60');
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.round(rawLimit))) : 60;
    const nodeId = url.searchParams.get('nodeId')?.trim() || undefined;
    const [messages, mutes] = await Promise.all([
      mpStore.getRecentChat(limit, nodeId),
      mpStore.listActiveChatMutes ? mpStore.listActiveChatMutes() : Promise.resolve([]),
    ]);
    sendJson(res, 200, { ok: true, messages: [...messages].reverse(), mutes });
    return true;
  }

  const chatDelMatch = /^\/api\/admin\/chat\/(\d+)$/.exec(pathname);
  if (method === 'DELETE' && chatDelMatch) {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const id = Number(chatDelMatch[1]);
    if (!Number.isSafeInteger(id) || id <= 0 || !mpStore.deleteChatMessage) {
      sendJson(res, 400, { ok: false, error: 'INVALID_MESSAGE_ID' });
      return true;
    }
    const deleted = await mpStore.deleteChatMessage(id);
    if (deleted) hub.broadcast('chat_deleted', { id });
    sendJson(res, deleted ? 200 : 404, { ok: deleted, id });
    return true;
  }

  if (method === 'POST' && pathname === '/api/admin/mute') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    if (!mpStore.muteChatSession) {
      sendJson(res, 501, { ok: false, error: 'UNSUPPORTED' });
      return true;
    }
    const body = await readJsonBody(req);
    const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'].trim() : '';
    if (!UUID_RE.test(sessionId)) {
      sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
      return true;
    }
    const minutes = Number(body['minutes'] ?? 60);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 43_200) {
      sendJson(res, 400, { ok: false, error: 'INVALID_MUTE_DURATION' });
      return true;
    }
    const playerName = typeof body['playerName'] === 'string' ? body['playerName'] : '';
    const reason = typeof body['reason'] === 'string' ? body['reason'] : '';
    const mute = await mpStore.muteChatSession({ sessionId, playerName, minutes, reason });
    sendJson(res, 200, { ok: true, mute });
    return true;
  }

  const unmuteMatch = /^\/api\/admin\/mute\/([^/]+)$/.exec(pathname);
  if (method === 'DELETE' && unmuteMatch) {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const sessionId = unmuteMatch[1] ?? '';
    if (!UUID_RE.test(sessionId) || !mpStore.unmuteChatSession) {
      sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
      return true;
    }
    const unmuted = await mpStore.unmuteChatSession(sessionId);
    sendJson(res, 200, { ok: true, unmuted, sessionId });
    return true;
  }

  const sessDelMatch = /^\/api\/admin\/sessions\/([^/]+)$/.exec(pathname);
  if (method === 'DELETE' && sessDelMatch) {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const sessionId = sessDelMatch[1] ?? '';
    if (!UUID_RE.test(sessionId)) {
      sendJson(res, 400, { ok: false, error: 'INVALID_SESSION_ID' });
      return true;
    }
    const deleteAccount = url.searchParams.get('deleteAccount') !== 'false';
    const mpRes = mpStore.deleteSessionCascade
      ? await mpStore.deleteSessionCascade(sessionId, deleteAccount)
      : { deletedSession: false, deletedAccountId: null };
    let deletedSession = mpRes.deletedSession;
    if (store instanceof InMemorySessionStore) {
      deletedSession = store.deleteSession(sessionId) || deletedSession;
    }
    hub.removePresence(sessionId);
    sendJson(res, deletedSession ? 200 : 404, {
      ok: deletedSession,
      sessionId,
      deletedSession,
      deletedAccountId: mpRes.deletedAccountId,
    });
    return true;
  }

  return false;
}
