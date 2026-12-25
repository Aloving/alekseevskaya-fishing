/**
 * Client service for the Player Updates Board: fetches announcements, tracks unread state
 * in localStorage, and lets signed-in admins publish/delete announcements in-game.
 */
import type { FetchLike } from './sessionApiClient';
import { getBrowserLocalStorage, type KeyValueStorage } from './sessionIdentity';

export type PlayerUpdateCategory = 'update' | 'feature' | 'balance' | 'fix' | 'event';

export interface PlayerUpdateItem {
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

export interface UpdatesSnapshot {
  readonly updates: readonly PlayerUpdateItem[];
  readonly latestId: number | null;
  readonly hasUnread: boolean;
  readonly loaded: boolean;
  readonly loading: boolean;
  readonly error: string;
}

export interface PublishUpdatePayload {
  readonly title: string;
  readonly body: string;
  readonly category: PlayerUpdateCategory;
  readonly version?: string;
  readonly pinned?: boolean;
}

export const UPDATE_CATEGORY_META: Record<
  PlayerUpdateCategory,
  { readonly icon: string; readonly label: string; readonly color: string }
> = {
  update: { icon: '📢', label: 'Обновление', color: '#38bdf8' },
  feature: { icon: '✨', label: 'Новое', color: '#4ade80' },
  balance: { icon: '⚖️', label: 'Баланс', color: '#facc15' },
  fix: { icon: '🛠', label: 'Исправление', color: '#fb923c' },
  event: { icon: '🎉', label: 'Событие', color: '#e879f9' },
};

const LAST_SEEN_KEY = 'af_updates_last_seen_id_v1';

function resolveDefaultApiBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (env?.['VITE_API_BASE_URL']) return env['VITE_API_BASE_URL'].replace(/\/+$/, '');
  } catch {
    // Ignore outside Vite
  }
  return '';
}

function readSeenId(kv: KeyValueStorage | null): number {
  if (!kv) return 0;
  try {
    const raw = kv.getItem(LAST_SEEN_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeSeenId(kv: KeyValueStorage | null, id: number): void {
  if (!kv || id <= 0) return;
  try {
    kv.setItem(LAST_SEEN_KEY, String(id));
  } catch {
    // Ignore storage quota errors
  }
}

export class UpdatesClient {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike | null;
  private readonly kv: KeyValueStorage | null;
  private updates: PlayerUpdateItem[] = [];
  private latestId: number | null = null;
  private lastSeenId: number;
  private loaded = false;
  private loading = false;
  private error = '';
  private readonly listeners = new Set<(snap: UpdatesSnapshot) => void>();

  constructor(opts: { readonly apiBaseUrl?: string; readonly fetchFn?: FetchLike; readonly kv?: KeyValueStorage | null } = {}) {
    this.baseUrl = (opts.apiBaseUrl ?? resolveDefaultApiBase()).replace(/\/+$/, '');
    this.fetchFn = opts.fetchFn ?? (typeof fetch === 'function' ? (u, init) => fetch(u, init) : null);
    this.kv = opts.kv !== undefined ? opts.kv : getBrowserLocalStorage();
    this.lastSeenId = readSeenId(this.kv);
  }

  getSnapshot(): UpdatesSnapshot {
    return {
      updates: this.updates,
      latestId: this.latestId,
      hasUnread: this.latestId !== null && this.latestId > this.lastSeenId,
      loaded: this.loaded,
      loading: this.loading,
      error: this.error,
    };
  }

  subscribe(listener: (snap: UpdatesSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  markSeen(): void {
    if (this.latestId === null || this.latestId <= this.lastSeenId) return;
    this.lastSeenId = this.latestId;
    writeSeenId(this.kv, this.latestId);
    this.emit();
  }

  async refresh(): Promise<UpdatesSnapshot> {
    if (!this.fetchFn) {
      this.loaded = true;
      this.error = 'Сервер обновлений недоступен.';
      this.emit();
      return this.getSnapshot();
    }
    this.loading = true;
    this.error = '';
    this.emit();
    try {
      const res = await this.fetchFn(`${this.baseUrl}/api/updates`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { ok?: boolean; updates?: PlayerUpdateItem[]; latestId?: number | null };
      this.updates = Array.isArray(data.updates) ? data.updates : [];
      this.latestId = typeof data.latestId === 'number'
        ? data.latestId
        : this.updates.reduce<number | null>((m, u) => (m === null || u.id > m ? u.id : m), null);
      this.loaded = true;
    } catch {
      this.error = 'Не удалось загрузить доску обновлений (сервер недоступен).';
    } finally {
      this.loading = false;
      this.emit();
    }
    return this.getSnapshot();
  }

  async publish(authToken: string, payload: PublishUpdatePayload): Promise<{ ok: boolean; error?: string }> {
    if (!this.fetchFn || !authToken) return { ok: false, error: 'UNAUTHORIZED' };
    try {
      const res = await this.fetchFn(`${this.baseUrl}/api/admin/updates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) return { ok: false, error: data.error ?? `HTTP_${res.status}` };
      await this.refresh();
      return { ok: true };
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' };
    }
  }

  async remove(authToken: string, id: number): Promise<boolean> {
    if (!this.fetchFn || !authToken) return false;
    try {
      const res = await this.fetchFn(`${this.baseUrl}/api/admin/updates/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return false;
      await this.refresh();
      return true;
    } catch {
      return false;
    }
  }
}
