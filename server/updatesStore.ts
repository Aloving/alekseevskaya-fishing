/**
 * Storage abstractions (InMemory + PostgreSQL) for the Player Updates Board.
 */
import type { Pool } from 'pg';

export type PlayerUpdateCategory = 'update' | 'feature' | 'balance' | 'fix' | 'event';

export const VALID_UPDATE_CATEGORIES = new Set<PlayerUpdateCategory>([
  'update',
  'feature',
  'balance',
  'fix',
  'event',
]);

export interface PlayerUpdateRecord {
  readonly id: number;
  readonly title: string;
  readonly body: string;
  readonly category: PlayerUpdateCategory;
  readonly version: string;
  readonly pinned: boolean;
  readonly author: string;
  readonly publishedAt: string;
  readonly updatedAt: string;
}

export interface CreatePlayerUpdateInput {
  readonly title: string;
  readonly body: string;
  readonly category: PlayerUpdateCategory;
  readonly version: string;
  readonly pinned: boolean;
  readonly author: string;
}

export interface PatchPlayerUpdateInput {
  readonly title?: string;
  readonly body?: string;
  readonly category?: PlayerUpdateCategory;
  readonly version?: string;
  readonly pinned?: boolean;
}

export interface UpdatesStore {
  list(limit?: number): Promise<PlayerUpdateRecord[]>;
  create(input: CreatePlayerUpdateInput): Promise<PlayerUpdateRecord>;
  update(id: number, patch: PatchPlayerUpdateInput): Promise<PlayerUpdateRecord | null>;
  remove(id: number): Promise<boolean>;
}

interface UpdateRow {
  readonly id: number | string;
  readonly title: string;
  readonly body: string;
  readonly category: string;
  readonly version: string;
  readonly pinned: boolean;
  readonly author: string;
  readonly published_at: Date | string;
  readonly updated_at: Date | string;
}

function toCategory(raw: string): PlayerUpdateCategory {
  return VALID_UPDATE_CATEGORIES.has(raw as PlayerUpdateCategory)
    ? (raw as PlayerUpdateCategory)
    : 'update';
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapRow(row: UpdateRow): PlayerUpdateRecord {
  return {
    id: Number(row.id),
    title: row.title,
    body: row.body,
    category: toCategory(row.category),
    version: row.version ?? '',
    pinned: Boolean(row.pinned),
    author: row.author || 'Администрация',
    publishedAt: toIso(row.published_at),
    updatedAt: toIso(row.updated_at),
  };
}

function sortUpdates(items: readonly PlayerUpdateRecord[]): PlayerUpdateRecord[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const tDiff = Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    if (tDiff !== 0) return tDiff;
    return b.id - a.id;
  });
}

export class InMemoryUpdatesStore implements UpdatesStore {
  private nextId = 1;
  private readonly items: PlayerUpdateRecord[] = [];

  async list(limit = 50): Promise<PlayerUpdateRecord[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.round(limit)));
    return sortUpdates(this.items).slice(0, safeLimit);
  }

  async create(input: CreatePlayerUpdateInput): Promise<PlayerUpdateRecord> {
    const now = new Date().toISOString();
    const record: PlayerUpdateRecord = {
      id: this.nextId++,
      title: input.title,
      body: input.body,
      category: toCategory(input.category),
      version: input.version,
      pinned: input.pinned,
      author: input.author,
      publishedAt: now,
      updatedAt: now,
    };
    this.items.push(record);
    return record;
  }

  async update(id: number, patch: PatchPlayerUpdateInput): Promise<PlayerUpdateRecord | null> {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx < 0) return null;
    const prev = this.items[idx]!;
    const next: PlayerUpdateRecord = {
      ...prev,
      title: patch.title !== undefined ? patch.title : prev.title,
      body: patch.body !== undefined ? patch.body : prev.body,
      category: patch.category !== undefined ? toCategory(patch.category) : prev.category,
      version: patch.version !== undefined ? patch.version : prev.version,
      pinned: patch.pinned !== undefined ? patch.pinned : prev.pinned,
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

export class PostgresUpdatesStore implements UpdatesStore {
  constructor(private readonly pool: Pool) {}

  async list(limit = 50): Promise<PlayerUpdateRecord[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.round(limit)));
    const result = await this.pool.query<UpdateRow>(
      `SELECT id, title, body, category, version, pinned, author, published_at, updated_at
       FROM player_updates
       ORDER BY pinned DESC, published_at DESC, id DESC
       LIMIT $1`,
      [safeLimit],
    );
    return result.rows.map(mapRow);
  }

  async create(input: CreatePlayerUpdateInput): Promise<PlayerUpdateRecord> {
    const result = await this.pool.query<UpdateRow>(
      `INSERT INTO player_updates (title, body, category, version, pinned, author)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, title, body, category, version, pinned, author, published_at, updated_at`,
      [input.title, input.body, toCategory(input.category), input.version, input.pinned, input.author],
    );
    return mapRow(result.rows[0]!);
  }

  async update(id: number, patch: PatchPlayerUpdateInput): Promise<PlayerUpdateRecord | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const push = (col: string, val: unknown): void => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (patch.title !== undefined) push('title', patch.title);
    if (patch.body !== undefined) push('body', patch.body);
    if (patch.category !== undefined) push('category', toCategory(patch.category));
    if (patch.version !== undefined) push('version', patch.version);
    if (patch.pinned !== undefined) push('pinned', patch.pinned);
    if (sets.length === 0) {
      const existing = await this.pool.query<UpdateRow>(
        `SELECT id, title, body, category, version, pinned, author, published_at, updated_at
         FROM player_updates WHERE id = $1`,
        [id],
      );
      return existing.rows[0] ? mapRow(existing.rows[0]) : null;
    }
    sets.push('updated_at = NOW()');
    params.push(id);
    const result = await this.pool.query<UpdateRow>(
      `UPDATE player_updates
       SET ${sets.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, title, body, category, version, pinned, author, published_at, updated_at`,
      params,
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async remove(id: number): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM player_updates WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }
}
