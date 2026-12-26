/**
 * HTTP routes for the Co-creation Feedback Board (/board):
 * - GET /api/board (public feed + status counts, filterable by ?status=approved for future scheduling)
 * - POST /api/board (rate-limited guest submission, always starts in `new` status)
 * - GET /api/admin/board/me (verify admin token/session without lockout noise on page load)
 * - PATCH /api/admin/board/:id (admin approve / status transitions / reply note)
 * - DELETE /api/admin/board/:id (admin delete)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type AdminAuthChecker, sendAdminUnauthorized } from './adminAuth';
import {
  VALID_FEEDBACK_CATEGORIES,
  VALID_FEEDBACK_STATUSES,
  type FeedbackBoardStore,
  type FeedbackCategory,
  type FeedbackItemRecord,
  type FeedbackStatus,
  type PatchFeedbackInput,
} from './feedbackBoardStore';
import { RateLimiter } from './rateLimiter';

export interface FeedbackBoardRouteDeps {
  readonly feedbackBoardStore: FeedbackBoardStore;
  readonly clientIp: (req: IncomingMessage) => string;
  readonly submitLimiter: RateLimiter;
  readonly sendJson: (res: ServerResponse, status: number, payload: unknown) => void;
  readonly readJsonBody: (req: IncomingMessage) => Promise<Record<string, unknown>>;
  readonly checkAdminAuth: AdminAuthChecker;
}

function sanitizeLine(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMessage(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .trim()
    .slice(0, maxLen);
}

function parseCategory(raw: unknown): FeedbackCategory {
  if (typeof raw === 'string' && VALID_FEEDBACK_CATEGORIES.has(raw as FeedbackCategory)) {
    return raw as FeedbackCategory;
  }
  return 'idea';
}

function parseOptionalStatus(raw: unknown): FeedbackStatus | null {
  if (typeof raw === 'string' && VALID_FEEDBACK_STATUSES.has(raw as FeedbackStatus)) {
    return raw as FeedbackStatus;
  }
  return null;
}

function computeStatusCounts(items: readonly FeedbackItemRecord[]): Record<FeedbackStatus | 'all', number> {
  const counts: Record<FeedbackStatus | 'all', number> = {
    all: items.length,
    new: 0,
    approved: 0,
    in_progress: 0,
    deployed: 0,
    rejected: 0,
  };
  for (const item of items) {
    counts[item.status] += 1;
  }
  return counts;
}

export function createFeedbackSubmitLimiter(): RateLimiter {
  // 8 submissions per 5 minutes per IP — generous for live demos, blocks flood spam.
  return new RateLimiter({ max: 8, windowMs: 5 * 60_000 });
}

export async function handleFeedbackBoardRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: FeedbackBoardRouteDeps,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const pathname = url.pathname;
  const { feedbackBoardStore, sendJson, readJsonBody } = deps;

  if (method === 'GET' && pathname === '/api/board') {
    const rawStatus = url.searchParams.get('status');
    const statusFilter = rawStatus ? parseOptionalStatus(rawStatus) : null;
    if (rawStatus && !statusFilter) {
      sendJson(res, 400, { ok: false, error: 'INVALID_STATUS' });
      return true;
    }
    const rawLimit = Number(url.searchParams.get('limit') ?? '100');
    const safeLimit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.round(rawLimit))) : 100;
    const allItems = await feedbackBoardStore.list({ limit: 200 });
    const counts = computeStatusCounts(allItems);
    const items = (statusFilter ? allItems.filter((i) => i.status === statusFilter) : allItems).slice(0, safeLimit);
    sendJson(res, 200, { ok: true, items, counts });
    return true;
  }

  if (method === 'POST' && pathname === '/api/board') {
    const ip = deps.clientIp(req);
    const rate = deps.submitLimiter.hit(ip);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      sendJson(res, 429, {
        ok: false,
        error: 'RATE_LIMITED',
        retryAfterSec: rate.retryAfterSec,
      });
      return true;
    }
    const body = await readJsonBody(req);
    const message = sanitizeMessage(body['message'], 1000);
    if (message.length < 3) {
      sendJson(res, 400, { ok: false, error: 'INVALID_MESSAGE' });
      return true;
    }
    const author = sanitizeLine(body['author'], 40) || 'Гость';
    const category = parseCategory(body['category']);
    const item = await feedbackBoardStore.create({ author, category, message });
    sendJson(res, 201, { ok: true, item });
    return true;
  }

  if (method === 'GET' && pathname === '/api/admin/board/me') {
    const auth = await deps.checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    sendJson(res, 200, { ok: true, author: auth.author });
    return true;
  }

  const itemMatch = /^\/api\/admin\/board\/(\d+)$/.exec(pathname);
  if (itemMatch && (method === 'PATCH' || method === 'DELETE')) {
    const auth = await deps.checkAdminAuth(req);
    if (!auth.ok) {
      sendAdminUnauthorized(sendJson, res, auth);
      return true;
    }
    const id = Number(itemMatch[1]);
    if (!Number.isSafeInteger(id) || id <= 0) {
      sendJson(res, 400, { ok: false, error: 'INVALID_BOARD_ITEM_ID' });
      return true;
    }
    if (method === 'DELETE') {
      const removed = await feedbackBoardStore.remove(id);
      if (!removed) {
        sendJson(res, 404, { ok: false, error: 'BOARD_ITEM_NOT_FOUND' });
        return true;
      }
      sendJson(res, 200, { ok: true, deletedId: id });
      return true;
    }

    const body = await readJsonBody(req);
    const patch: {
      status?: FeedbackStatus;
      adminNote?: string;
      approvedBy?: string;
      message?: string;
      category?: FeedbackCategory;
    } = {};

    if (body['status'] !== undefined) {
      const st = parseOptionalStatus(body['status']);
      if (!st) {
        sendJson(res, 400, { ok: false, error: 'INVALID_STATUS' });
        return true;
      }
      patch.status = st;
      if (st === 'approved') {
        patch.approvedBy = auth.author;
      }
    }
    if (body['adminNote'] !== undefined) {
      patch.adminNote = sanitizeMessage(body['adminNote'], 600);
    }
    if (body['message'] !== undefined) {
      const msg = sanitizeMessage(body['message'], 1000);
      if (msg.length < 3) {
        sendJson(res, 400, { ok: false, error: 'INVALID_MESSAGE' });
        return true;
      }
      patch.message = msg;
    }
    if (body['category'] !== undefined) {
      patch.category = parseCategory(body['category']);
    }

    const updated = await feedbackBoardStore.update(id, patch as PatchFeedbackInput);
    if (!updated) {
      sendJson(res, 404, { ok: false, error: 'BOARD_ITEM_NOT_FOUND' });
      return true;
    }
    sendJson(res, 200, { ok: true, item: updated });
    return true;
  }

  return false;
}
