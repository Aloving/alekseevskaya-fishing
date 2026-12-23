/**
 * Orchestrates browser-local session persistence and resilient PostgreSQL backend sync.
 * LocalStorage always stays authoritative for zero-latency gameplay; backend syncs progress & analytics.
 */
import type { GameState } from '../core/types';
import { deserializeGameState, serializeGameState } from '../storage';
import {
  extractProgressSummary,
  SessionApiClient,
  type FetchLike,
  type SessionSyncStatus,
} from './sessionApiClient';
import {
  getBrowserLocalStorage,
  getOrCreateLocalSession,
  SessionScopedStorageAdapter,
  type KeyValueStorage,
  type LocalSessionMeta,
  type SessionSource,
} from './sessionIdentity';

export interface SessionStatusSnapshot {
  readonly sessionId: string;
  readonly shortId: string;
  readonly playerName: string;
  readonly visitsCount: number;
  readonly syncStatus: SessionSyncStatus;
  readonly lastSyncedAt: string | null;
  readonly source: SessionSource;
  readonly isNewLocal: boolean;
}

export interface SessionManagerOptions {
  readonly apiBaseUrl?: string;
  readonly kv?: KeyValueStorage | null;
  readonly fetchFn?: FetchLike;
  readonly source?: SessionSource;
  readonly minSyncIntervalMs?: number;
  readonly nowMs?: () => number;
}

export class SessionManager {
  readonly meta: LocalSessionMeta;
  readonly isNewLocal: boolean;
  readonly storage: SessionScopedStorageAdapter;
  private readonly api: SessionApiClient;
  private readonly minSyncIntervalMs: number;
  private readonly nowMs: () => number;

  private syncStatus: SessionSyncStatus = 'idle';
  private visitsCount = 1;
  private lastSyncedAt: string | null = null;
  private lastSyncAttemptMs = 0;
  private lastPlayTickMs: number;
  private lastSyncedFingerprint = '';
  private inFlight = false;
  private latestState: GameState | null = null;
  private onStatusChange?: () => void;
  private unbindLifecycle?: () => void;

  constructor(opts: SessionManagerOptions = {}) {
    const kv = opts.kv !== undefined ? opts.kv : getBrowserLocalStorage();
    const created = getOrCreateLocalSession(kv, opts.source ?? 'browser');
    this.meta = created.meta;
    this.isNewLocal = created.isNewLocal;
    this.storage = new SessionScopedStorageAdapter(this.meta.sessionId, kv);
    this.api = new SessionApiClient(opts.apiBaseUrl, opts.fetchFn);
    this.minSyncIntervalMs = opts.minSyncIntervalMs ?? 12_000;
    this.nowMs = opts.nowMs ?? (() => Date.now());
    this.lastPlayTickMs = this.nowMs();
  }

  getSnapshot(state?: GameState): SessionStatusSnapshot {
    const curState = state ?? this.latestState;
    return {
      sessionId: this.meta.sessionId,
      shortId: this.meta.sessionId.slice(0, 8),
      playerName: curState?.player.name || this.meta.defaultName,
      visitsCount: this.visitsCount,
      syncStatus: this.syncStatus,
      lastSyncedAt: this.lastSyncedAt,
      source: this.meta.source,
      isNewLocal: this.isNewLocal,
    };
  }

  async bootstrap(
    state: GameState,
    hooks?: {
      readonly onRemoteHydrate?: (restored: GameState) => void;
      readonly onStatusChange?: () => void;
    },
  ): Promise<void> {
    this.latestState = state;
    this.onStatusChange = hooks?.onStatusChange;

    if (!this.storage.hadLocalSave() && (!state.player.name || state.player.name === 'Рыбак')) {
      state.player.name = this.meta.defaultName;
      this.storage.save(serializeGameState(state));
    }

    this.bindBrowserLifecycle();
    this.syncStatus = 'syncing';
    this.onStatusChange?.();

    const includeState = !this.storage.hadLocalSave();
    const res = await this.api.initSession(this.meta, state, includeState);
    if (!res || !res.ok) {
      this.syncStatus = 'offline';
      this.onStatusChange?.();
      return;
    }

    this.visitsCount = res.session.visitsCount;
    this.lastSyncedAt = res.session.lastSeenAt;
    this.lastSyncAttemptMs = this.nowMs();
    this.lastPlayTickMs = this.nowMs();
    this.syncStatus = 'synced';

    if (includeState && res.remoteState && typeof res.remoteState === 'object') {
      const restored = deserializeGameState(JSON.stringify(res.remoteState));
      if (restored) {
        this.storage.save(serializeGameState(restored));
        hooks?.onRemoteHydrate?.(restored);
      }
    } else if (res.session.playerName && this.storage.hadLocalSave() && state.player.name === 'Рыбак') {
      state.player.name = res.session.playerName;
      this.storage.save(serializeGameState(state));
    }

    this.lastSyncedFingerprint = this.buildFingerprint(state);
    this.onStatusChange?.();
  }

  private buildFingerprint(state: GameState): string {
    const s = extractProgressSummary(state);
    return `${state.player.name}|${s.money}|${s.simDay}|${s.currentNodeId}|${s.totalCaughtCount}|${s.keepnetCount}|${s.personalBestWeightKg}`;
  }

  private consumePlaySeconds(): number {
    const now = this.nowMs();
    const deltaSec = Math.max(0, Math.min(300, Math.round((now - this.lastPlayTickMs) / 1000)));
    this.lastPlayTickMs = now;
    return deltaSec;
  }

  notifySaved(state: GameState, opts?: { readonly immediate?: boolean }): void {
    this.latestState = state;
    const now = this.nowMs();
    const fp = this.buildFingerprint(state);
    const milestoneChanged = fp !== this.lastSyncedFingerprint;
    const elapsed = now - this.lastSyncAttemptMs;
    if (!opts?.immediate && !milestoneChanged && elapsed < this.minSyncIntervalMs) {
      return;
    }
    if (!opts?.immediate && elapsed < 2500) {
      return;
    }
    void this.syncNow(state);
  }

  async syncNow(state: GameState): Promise<boolean> {
    this.latestState = state;
    if (this.inFlight) return false;
    this.inFlight = true;
    this.lastSyncAttemptMs = this.nowMs();
    const delta = this.consumePlaySeconds();
    this.syncStatus = 'syncing';
    this.onStatusChange?.();

    const res = await this.api.syncSession(this.meta.sessionId, state, delta, this.meta.source);
    this.inFlight = false;

    if (!res || !res.ok) {
      this.syncStatus = 'offline';
      this.onStatusChange?.();
      return false;
    }

    this.visitsCount = Math.max(this.visitsCount, res.session.visitsCount);
    this.lastSyncedAt = res.savedAt;
    this.lastSyncedFingerprint = this.buildFingerprint(state);
    this.syncStatus = 'synced';
    this.onStatusChange?.();
    return true;
  }

  async renamePlayer(state: GameState, rawName: string): Promise<{ ok: boolean; name: string; synced: boolean }> {
    const cleaned = rawName.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 32);
    if (!cleaned) {
      return { ok: false, name: state.player.name, synced: false };
    }
    state.player.name = cleaned;
    this.latestState = state;
    this.storage.save(serializeGameState(state));

    let synced = await this.api.renameSession(this.meta.sessionId, cleaned);
    if (!synced) {
      synced = await this.syncNow(state);
    } else {
      this.lastSyncedAt = new Date(this.nowMs()).toISOString();
      this.lastSyncedFingerprint = this.buildFingerprint(state);
      this.syncStatus = 'synced';
      this.onStatusChange?.();
    }
    return { ok: true, name: cleaned, synced };
  }

  flushBeacon(state?: GameState): void {
    const st = state ?? this.latestState;
    if (!st) return;
    const delta = this.consumePlaySeconds();
    this.api.syncSessionBeacon(this.meta.sessionId, st, delta, this.meta.source);
  }

  private bindBrowserLifecycle(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined' || this.unbindLifecycle) return;
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') this.flushBeacon();
    };
    const onPageHide = (): void => {
      this.flushBeacon();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    this.unbindLifecycle = () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }

  destroy(finalState?: GameState): void {
    this.flushBeacon(finalState);
    this.unbindLifecycle?.();
    this.unbindLifecycle = undefined;
  }
}
