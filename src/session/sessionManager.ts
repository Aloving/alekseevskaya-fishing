/**
 * Orchestrates browser-local session persistence, painless local account auth, and PostgreSQL sync.
 */
import type { GameState } from '../core/types';
import { deserializeGameState, serializeGameState } from '../storage';
import { AuthApiClient, type AuthApiResult } from './authClient';
import { applyAuthoritativeEconomy, isAuthoritativeEconomySnapshot, type EconomyAuthCredentials } from './economyApiClient';
import { EconomyService } from './economyService';
import { extractProgressSummary, SessionApiClient, type FetchLike, type SessionSyncStatus } from './sessionApiClient';
import {
  generateRandomAnglerName, generateSessionUuid, getBrowserLocalStorage, getOrCreateLocalSession,
  saveLocalSessionMeta, SessionScopedStorageAdapter, type KeyValueStorage, type LocalSessionMeta, type SessionSource,
} from './sessionIdentity';

export interface SessionStatusSnapshot {
  readonly sessionId: string; readonly shortId: string; readonly playerName: string;
  readonly visitsCount: number; readonly syncStatus: SessionSyncStatus; readonly lastSyncedAt: string | null;
  readonly source: SessionSource; readonly isNewLocal: boolean; readonly isRegistered: boolean;
  readonly isAdmin: boolean; readonly accountId: string | null; readonly username: string | null;
  readonly savePromptDeclined: boolean;
}

export interface SessionManagerOptions {
  readonly apiBaseUrl?: string; readonly kv?: KeyValueStorage | null; readonly fetchFn?: FetchLike;
  readonly source?: SessionSource; readonly minSyncIntervalMs?: number; readonly nowMs?: () => number;
}

export class SessionManager {
  meta: LocalSessionMeta;
  readonly isNewLocal: boolean;
  readonly storage: SessionScopedStorageAdapter;
  readonly economy: EconomyService;
  private readonly kv: KeyValueStorage | null;
  private readonly api: SessionApiClient;
  private readonly auth: AuthApiClient;
  private readonly minSyncIntervalMs: number;
  private readonly nowMs: () => number;
  private syncStatus: SessionSyncStatus = 'idle';
  private visitsCount = 1;
  private lastSyncedAt: string | null = null;
  private lastSyncAttemptMs = 0;
  private lastPlayTickMs: number;
  private lastSyncedFingerprint = '';
  private inFlight = false;
  private bootstrapped = false;
  private latestState: GameState | null = null;
  private onStatusChange?: () => void;
  private unbindLifecycle?: () => void;

  constructor(opts: SessionManagerOptions = {}) {
    this.kv = opts.kv !== undefined ? opts.kv : getBrowserLocalStorage();
    const created = getOrCreateLocalSession(this.kv, opts.source ?? 'browser');
    this.meta = created.meta;
    this.isNewLocal = created.isNewLocal;
    this.storage = new SessionScopedStorageAdapter(this.meta.sessionId, this.kv);
    this.api = new SessionApiClient(opts.apiBaseUrl, opts.fetchFn);
    this.auth = new AuthApiClient(opts.apiBaseUrl, opts.fetchFn);
    this.minSyncIntervalMs = opts.minSyncIntervalMs ?? 12_000;
    this.nowMs = opts.nowMs ?? (() => Date.now());
    this.lastPlayTickMs = this.nowMs();
    this.economy = new EconomyService(
      {
        getSessionId: () => this.meta.sessionId,
        getCredentials: () => this.getCredentials(),
        saveLocalState: (st) => {
          this.latestState = st;
          this.storage.save(serializeGameState(st));
          this.lastSyncedFingerprint = this.buildFingerprint(st);
        },
        onReconciled: () => this.onStatusChange?.(),
      },
      { apiBaseUrl: opts.apiBaseUrl, fetchFn: opts.fetchFn },
    );
  }

  getAuthToken(): string | null { return this.meta.authToken ?? null; }

  getCredentials(): EconomyAuthCredentials {
    return { authToken: this.meta.authToken ?? null, sessionSecret: this.meta.sessionSecret ?? null };
  }

  getSnapshot(state?: GameState): SessionStatusSnapshot {
    const curState = state ?? this.latestState;
    return {
      sessionId: this.meta.sessionId, shortId: this.meta.sessionId.slice(0, 8),
      playerName: curState?.player.name || this.meta.username || this.meta.defaultName,
      visitsCount: this.visitsCount, syncStatus: this.syncStatus, lastSyncedAt: this.lastSyncedAt,
      source: this.meta.source, isNewLocal: this.isNewLocal,
      isRegistered: Boolean(this.meta.isRegistered && this.meta.authToken), isAdmin: Boolean(this.meta.isAdmin && this.meta.isRegistered && this.meta.authToken),
      accountId: this.meta.accountId ?? null, username: this.meta.username ?? null,
      savePromptDeclined: Boolean(this.meta.savePromptDeclined),
    };
  }

  async bootstrap(
    state: GameState,
    hooks?: { readonly onRemoteHydrate?: (restored: GameState) => void; readonly onStatusChange?: () => void },
  ): Promise<void> {
    this.latestState = state;
    this.onStatusChange = hooks?.onStatusChange;
    if (!this.storage.hadLocalSave() && (!state.player.name || state.player.name === 'Рыбак')) {
      state.player.name = this.meta.username || this.meta.defaultName;
      this.storage.save(serializeGameState(state));
    }
    this.bindBrowserLifecycle();
    this.syncStatus = 'syncing';
    this.onStatusChange?.();
    if (this.meta.authToken) {
      const me = await this.auth.verifyMe(this.meta.authToken);
      if (me) {
        this.updateMeta({ isRegistered: true, isAdmin: Boolean(me.account.isAdmin), accountId: me.account.accountId, username: me.account.username, source: 'account' });
        state.player.name = me.account.username;
      } else {
        this.updateMeta({ authToken: null, isRegistered: false, isAdmin: false, accountId: null, username: null });
      }
    }
    const includeState = !this.storage.hadLocalSave();
    let res = await this.api.initSession(this.meta, state, includeState);
    if (!res || !res.ok) { this.syncStatus = 'offline'; this.onStatusChange?.(); return; }
    if (!res.isNew && isAuthoritativeEconomySnapshot(res.economy) && !res.sessionSecret && !this.meta.sessionSecret && !this.meta.isRegistered && !this.meta.authToken) {
      const freshId = generateSessionUuid();
      const freshName = generateRandomAnglerName(freshId);
      const wasDefault = state.player.name === this.meta.defaultName;
      this.updateMeta({ sessionId: freshId, defaultName: freshName, sessionSecret: null });
      if (wasDefault) state.player.name = freshName;
      res = await this.api.initSession(this.meta, state, false);
      if (!res || !res.ok) { this.syncStatus = 'offline'; this.onStatusChange?.(); return; }
    }
    this.visitsCount = res.session.visitsCount;
    this.lastSyncedAt = res.session.lastSeenAt;
    this.lastSyncAttemptMs = this.nowMs();
    this.lastPlayTickMs = this.nowMs();
    this.syncStatus = 'synced';
    this.bootstrapped = true;
    if (res.sessionSecret) this.updateMeta({ sessionSecret: res.sessionSecret });
    if (includeState && res.remoteState && typeof res.remoteState === 'object') {
      const restored = deserializeGameState(JSON.stringify(res.remoteState));
      if (restored) {
        if (isAuthoritativeEconomySnapshot(res.economy)) applyAuthoritativeEconomy(restored, res.economy);
        this.storage.save(serializeGameState(restored));
        hooks?.onRemoteHydrate?.(restored);
      }
    } else {
      if (res.session.playerName && this.storage.hadLocalSave() && state.player.name === 'Рыбак') state.player.name = res.session.playerName;
      if (isAuthoritativeEconomySnapshot(res.economy)) { applyAuthoritativeEconomy(state, res.economy); this.storage.save(serializeGameState(state)); }
    }
    this.lastSyncedFingerprint = this.buildFingerprint(state);
    this.onStatusChange?.();
  }

  async register(state: GameState, username: string, password: string): Promise<AuthApiResult> {
    this.latestState = state;
    const res = await this.auth.register(this.meta.sessionId, username.trim(), password, state);
    if (res.ok) {
      state.player.name = res.account.username;
      if (isAuthoritativeEconomySnapshot(res.economy)) applyAuthoritativeEconomy(state, res.economy);
      this.storage.save(serializeGameState(state));
      this.updateMeta({
        authToken: res.authToken, sessionSecret: res.sessionSecret ?? this.meta.sessionSecret ?? null,
        accountId: res.account.accountId, username: res.account.username,
        isRegistered: true, isAdmin: Boolean(res.account.isAdmin), source: 'account', savePromptDeclined: false,
      });
      this.syncStatus = 'synced'; this.lastSyncedAt = new Date(this.nowMs()).toISOString();
      this.lastSyncedFingerprint = this.buildFingerprint(state); this.onStatusChange?.();
    }
    return res;
  }

  async login(username: string, password: string, onHydrate?: (restored: GameState) => void): Promise<AuthApiResult> {
    const res = await this.auth.login(username.trim(), password);
    if (res.ok) {
      this.updateMeta({
        sessionId: res.sessionId || this.meta.sessionId, authToken: res.authToken,
        sessionSecret: res.sessionSecret ?? this.meta.sessionSecret ?? null,
        accountId: res.account.accountId, username: res.account.username,
        isRegistered: true, isAdmin: Boolean(res.account.isAdmin), source: 'account', savePromptDeclined: false,
      });
      if (res.remoteState && typeof res.remoteState === 'object') {
        const restored = deserializeGameState(JSON.stringify(res.remoteState));
        if (restored) {
          restored.player.name = res.account.username;
          if (isAuthoritativeEconomySnapshot(res.economy)) applyAuthoritativeEconomy(restored, res.economy);
          this.storage.save(serializeGameState(restored)); this.latestState = restored; onHydrate?.(restored);
        }
      } else if (this.latestState) {
        this.latestState.player.name = res.account.username;
        if (isAuthoritativeEconomySnapshot(res.economy)) applyAuthoritativeEconomy(this.latestState, res.economy);
        this.storage.save(serializeGameState(this.latestState));
      }
      this.syncStatus = 'synced'; this.onStatusChange?.();
    }
    return res;
  }

  async logout(): Promise<void> {
    if (this.meta.authToken) await this.auth.logout(this.meta.authToken);
    this.updateMeta({ authToken: null, accountId: null, username: null, isRegistered: false, isAdmin: false, source: 'browser' });
    this.onStatusChange?.();
  }

  declineSavePrompt(): void { this.updateMeta({ savePromptDeclined: true }); this.onStatusChange?.(); }

  private updateMeta(patch: Partial<LocalSessionMeta>): void {
    this.meta = { ...this.meta, ...patch };
    saveLocalSessionMeta(this.kv, this.meta);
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
    const elapsed = this.nowMs() - this.lastSyncAttemptMs;
    if (!opts?.immediate && this.buildFingerprint(state) === this.lastSyncedFingerprint && elapsed < this.minSyncIntervalMs) return;
    if (!opts?.immediate && elapsed < 2500) return;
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
    const res = await this.api.syncSession(this.meta.sessionId, state, delta, this.meta.source, this.getCredentials());
    this.inFlight = false;
    if (!res || !res.ok) { this.syncStatus = 'offline'; this.onStatusChange?.(); return false; }
    if (isAuthoritativeEconomySnapshot(res.economy)) {
      applyAuthoritativeEconomy(state, res.economy);
      this.storage.save(serializeGameState(state));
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
    if (!cleaned) return { ok: false, name: state.player.name, synced: false };
    state.player.name = cleaned;
    this.latestState = state;
    this.storage.save(serializeGameState(state));
    let synced = await this.api.renameSession(this.meta.sessionId, cleaned, this.getCredentials());
    if (!synced) synced = await this.syncNow(state);
    else { this.lastSyncedAt = new Date(this.nowMs()).toISOString(); this.lastSyncedFingerprint = this.buildFingerprint(state); this.syncStatus = 'synced'; this.onStatusChange?.(); }
    return { ok: true, name: cleaned, synced };
  }

  flushBeacon(state?: GameState): void {
    if (!this.bootstrapped || this.inFlight) return;
    const st = state ?? this.latestState;
    if (st) this.api.syncSessionBeacon(this.meta.sessionId, st, this.consumePlaySeconds(), this.meta.source, this.getCredentials());
  }

  private bindBrowserLifecycle(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined' || this.unbindLifecycle) return;
    const onHide = (): void => { if (document.visibilityState === 'hidden') this.flushBeacon(); };
    const onPageHide = (): void => { this.flushBeacon(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    this.unbindLifecycle = () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onPageHide); };
  }

  destroy(finalState?: GameState): void {
    this.flushBeacon(finalState);
    this.unbindLifecycle?.();
    this.unbindLifecycle = undefined;
  }
}
