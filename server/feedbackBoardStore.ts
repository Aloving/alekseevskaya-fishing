/**
 * Storage abstractions (InMemory + PostgreSQL) for the Co-creation Feedback Board (/board).
 * Guests submit items in `new` status; only authenticated admins can approve or transition statuses.
 */
import type { Pool } from 'pg';

export type FeedbackCategory = 'idea' | 'ui' | 'balance' | 'bug';
export type FeedbackStatus = 'new' | 'approved' | 'in_progress' | 'deployed' | 'rejected';

export const VALID_FEEDBACK_CATEGORIES = new Set<FeedbackCategory>(['idea', 'ui', 'balance', 'bug']);
export const VALID_FEEDBACK_STATUSES = new Set<FeedbackStatus>([
  'new',
  'approved',
  'in_progress',
  'deployed',
  'rejected',
]);

export interface FeedbackItemRecord {
  readonly id: number;
  readonly author: string;
  readonly category: FeedbackCategory;
  readonly message: string;
  readonly status: FeedbackStatus;
  readonly adminNote: string;
  readonly approvedBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateFeedbackInput {
  readonly author: string;
  readonly category: FeedbackCategory;
  readonly message: string;
}

export interface PatchFeedbackInput {
  readonly status?: FeedbackStatus;
  readonly adminNote?: string;
  readonly approvedBy?: string;
  readonly message?: string;
  readonly category?: FeedbackCategory;
}

export interface ListFeedbackOptions {
  readonly status?: FeedbackStatus;
  readonly limit?: number;
}

export interface FeedbackBoardStore {
  list(opts?: ListFeedbackOptions): Promise<FeedbackItemRecord[]>;
  create(input: CreateFeedbackInput): Promise<FeedbackItemRecord>;
  update(id: number, patch: PatchFeedbackInput): Promise<FeedbackItemRecord | null>;
  remove(id: number): Promise<boolean>;
}

interface FeedbackRow {
  readonly id: number | string;
  readonly author: string;
  readonly category: string;
  readonly message: string;
  readonly status: string;
  readonly admin_note: string;
  readonly approved_by: string;
  readonly created_at: Date | string;
  readonly updated_at: Date | string;
}

function toCategory(raw: string): FeedbackCategory {
  return VALID_FEEDBACK_CATEGORIES.has(raw as FeedbackCategory) ? (raw as FeedbackCategory) : 'idea';
}

function toStatus(raw: string): FeedbackStatus {
  return VALID_FEEDBACK_STATUSES.has(raw as FeedbackStatus) ? (raw as FeedbackStatus) : 'new';
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapRow(row: FeedbackRow): FeedbackItemRecord {
  return {
    id: Number(row.id),
    author: row.author || 'Гость',
    category: toCategory(row.category),
    message: row.message,
    status: toStatus(row.status),
    adminNote: row.admin_note ?? '',
    approvedBy: row.approved_by ?? '',
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export class InMemoryFeedbackBoardStore implements FeedbackBoardStore {
  private nextId = 1;
  private readonly items: FeedbackItemRecord[] = [];

  async list(opts: ListFeedbackOptions = {}): Promise<FeedbackItemRecord[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.round(opts.limit ?? 100)));
    const filtered = opts.status ? this.items.filter((i) => i.status === opts.status) : this.items;
    return [...filtered]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id)
      .slice(0, safeLimit);
  }

  async create(input: CreateFeedbackInput): Promise<FeedbackItemRecord> {
    const now = new Date().toISOString();
    const record: FeedbackItemRecord = {
      id: this.nextId++,
      author: input.author || 'Гость',
      category: toCategory(input.category),
      message: input.message,
      status: 'new',
      adminNote: '',
      approvedBy: '',
      createdAt: now,
      updatedAt: now,
    };
    this.items.push(record);
    return record;
  }

  async update(id: number, patch: PatchFeedbackInput): Promise<FeedbackItemRecord | null> {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx < 0) return null;
    const prev = this.items[idx]!;
    const next: FeedbackItemRecord = {
      ...prev,
      status: patch.status !== undefined ? toStatus(patch.status) : prev.status,
      adminNote: patch.adminNote !== undefined ? patch.adminNote : prev.adminNote,
      approvedBy: patch.approvedBy !== undefined ? patch.approvedBy : prev.approvedBy,
      message: patch.message !== undefined ? patch.message : prev.message,
      category: patch.category !== undefined ? toCategory(patch.category) : prev.category,
      updatedAt: new Date().toISOString(),
    };
    this.items[idx] = next;
    return next;
  }

  async remove(id: number): Promise<boolean> {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx < 0) return false;
    this.items.splice(idx, 1);
    return true;
  }
}

export class PostgresFeedbackBoardStore implements FeedbackBoardStore {
  constructor(private readonly pool: Pool) {}

  async list(opts: ListFeedbackOptions = {}): Promise<FeedbackItemRecord[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.round(opts.limit ?? 100)));
    if (opts.status) {
      const result = await this.pool.query<FeedbackRow>(
        `SELECT id, author, category, message, status, admin_note, approved_by, created_at, updated_at
         FROM feedback_board_items
         WHERE status = $1
         ORDER BY created_at DESC, id DESC
         LIMIT $2`,
        [opts.status, safeLimit],
      );
      return result.rows.map(mapRow);
    }
    const result = await this.pool.query<FeedbackRow>(
      `SELECT id, author, category, message, status, admin_note, approved_by, created_at, updated_at
       FROM feedback_board_items
       ORDER BY created_at DESC, id DESC
       LIMIT $1`,
      [safeLimit],
    );
    return result.rows.map(mapRow);
  }

  async create(input: CreateFeedbackInput): Promise<FeedbackItemRecord> {
    const result = await this.pool.query<FeedbackRow>(
      `INSERT INTO feedback_board_items (author, category, message, status)
       VALUES ($1, $2, $3, 'new')
       RETURNING id, author, category, message, status, admin_note, approved_by, created_at, updated_at`,
      [input.author || 'Гость', toCategory(input.category), input.message],
    );
    return mapRow(result.rows[0]!);
  }

  async update(id: number, patch: PatchFeedbackInput): Promise<FeedbackItemRecord | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const push = (col: string, val: unknown): void => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (patch.status !== undefined) push('status', toStatus(patch.status));
    if (patch.adminNote !== undefined) push('admin_note', patch.adminNote);
    if (patch.approvedBy !== undefined) push('approved_by', patch.approvedBy);
    if (patch.message !== undefined) push('message', patch.message);
    if (patch.category !== undefined) push('category', toCategory(patch.category));
    if (sets.length === 0) {
      const existing = await this.pool.query<FeedbackRow>(
        `SELECT id, author, category, message, status, admin_note, approved_by, created_at, updated_at
         FROM feedback_board_items WHERE id = $1`,
        [id],
      );
      return existing.rows[0] ? mapRow(existing.rows[0]) : null;
    }
    sets.push('updated_at = NOW()');
    params.push(id);
    const result = await this.pool.query<FeedbackRow>(
      `UPDATE feedback_board_items
       SET ${sets.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, author, category, message, status, admin_note, approved_by, created_at, updated_at`,
      params,
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async remove(id: number): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM feedback_board_items WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }
}
