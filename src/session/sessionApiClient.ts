/**
 * Non-blocking HTTP client for syncing browser sessions and player progress to the PostgreSQL backend.
 */
import type { GameState } from '../core/types';
import { serializeGameState } from '../storage';
import type { AuthoritativeEconomySnapshot, EconomyAuthCredentials } from './economyApiClient';
import type { LocalSessionMeta, SessionSource } from './sessionIdentity';

export type SessionSyncStatus = 'idle' | 'syncing' | 'synced' | 'offline';

export interface SessionProgressSummary {
  readonly money: number;
  readonly simDay: number;
  readonly simHour: number;
  readonly currentNodeId: string;
  readonly totalCaughtCount: number;
  readonly keepnetCount: number;
  readonly personalBestWeightKg: number;
  readonly personalBestSpeciesId: string | null;
  readonly saveVersion: number;
}

export interface RemoteSessionInfo {
  readonly sessionId: string;
  readonly playerName: string;
  readonly visitsCount: number;
  readonly createdAt: string;
  readonly lastSeenAt: string;
}

export interface InitSessionApiResponse {
  readonly ok: boolean;
  readonly isNew: boolean;
  readonly session: RemoteSessionInfo;
  readonly remoteState: unknown | null;
  readonly economy?: AuthoritativeEconomySnapshot;
  readonly sessionSecret?: string;
}

export interface SyncSessionApiResponse {
  readonly ok: boolean;
  readonly savedAt: string;
  readonly session: RemoteSessionInfo;
  readonly economy?: AuthoritativeEconomySnapshot;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function extractProgressSummary(state: GameState): SessionProgressSummary {
  return {
    money: Math.round(state.player.money),
    simDay: state.player.simDay,
    simHour: Number(state.player.simHour.toFixed(2)),
    currentNodeId: state.player.currentNodeId,
    totalCaughtCount: state.player.totalCaughtCount,
    keepnetCount: state.keepnet.length,
    personalBestWeightKg: Number(state.player.personalBestWeightKg.toFixed(3)),
    personalBestSpeciesId: state.player.personalBestSpeciesId,
    saveVersion: state.version,
  };
}

function resolveDefaultApiBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (env?.['VITE_API_BASE_URL']) {
      return env['VITE_API_BASE_URL'].replace(/\/+$/, '');
    }
  } catch {
    // Ignore outside Vite
  }
  return '';
}

function collectBrowserMeta(): { locale: string | null; referrer: string | null } {
  const locale = typeof navigator !== 'undefined' ? navigator.language ?? null : null;
  const referrer = typeof document !== 'undefined' && document.referrer ? document.referrer : null;
  return { locale, referrer };
}

export class SessionApiClient {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike | null;

  constructor(apiBaseUrl?: string, fetchFn?: FetchLike) {
    this.baseUrl = (apiBaseUrl ?? resolveDefaultApiBase()).replace(/\/+$/, '');
    this.fetchFn = fetchFn ?? (typeof fetch === 'function' ? (u, init) => fetch(u, init) : null);
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  async initSession(
    meta: LocalSessionMeta,
    state: GameState,
    includeState: boolean,
  ): Promise<InitSessionApiResponse | null> {
    if (!this.fetchFn) return null;
    try {
      const payload = {
        sessionId: meta.sessionId,
        playerName: state.player.name || meta.defaultName,
        source: meta.source,
        summary: extractProgressSummary(state),
        state: JSON.parse(serializeGameState(state)) as unknown,
        includeState,
        meta: collectBrowserMeta(),
      };
      const res = await this.fetchFn(this.url('/api/sessions/init'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      return (await res.json()) as InitSessionApiResponse;
    } catch {
      return null;
    }
  }

  private buildAuthHeaders(creds?: EconomyAuthCredentials): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (creds?.authToken) h['Authorization'] = `Bearer ${creds.authToken}`;
    if (creds?.sessionSecret) h['X-Session-Secret'] = creds.sessionSecret;
    return h;
  }

  async syncSession(
    sessionId: string,
    state: GameState,
    playSecondsDelta: number,
    source: SessionSource,
    creds?: EconomyAuthCredentials,
  ): Promise<SyncSessionApiResponse | null> {
    if (!this.fetchFn) return null;
    try {
      const payload = {
        playerName: state.player.name,
        source,
        playSecondsDelta: Math.max(0, Math.round(playSecondsDelta)),
        summary: extractProgressSummary(state),
        state: JSON.parse(serializeGameState(state)) as unknown,
        meta: collectBrowserMeta(),
      };
      const res = await this.fetchFn(this.url(`/api/sessions/${encodeURIComponent(sessionId)}/sync`), {
        method: 'PUT',
        headers: this.buildAuthHeaders(creds),
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      return (await res.json()) as SyncSessionApiResponse;
    } catch {
      return null;
    }
  }

  syncSessionBeacon(
    sessionId: string,
    state: GameState,
    playSecondsDelta: number,
    source: SessionSource,
    creds?: EconomyAuthCredentials,
  ): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return false;
    try {
      const payload = JSON.stringify({
        playerName: state.player.name,
        source,
        playSecondsDelta: Math.max(0, Math.round(playSecondsDelta)),
        summary: extractProgressSummary(state),
        state: JSON.parse(serializeGameState(state)) as unknown,
        meta: collectBrowserMeta(),
        ...(creds?.authToken ? { authToken: creds.authToken } : {}),
        ...(creds?.sessionSecret ? { sessionSecret: creds.sessionSecret } : {}),
      });
      const blob = new Blob([payload], { type: 'application/json' });
      return navigator.sendBeacon(this.url(`/api/sessions/${encodeURIComponent(sessionId)}/sync`), blob);
    } catch {
      return false;
    }
  }

  async renameSession(sessionId: string, playerName: string, creds?: EconomyAuthCredentials): Promise<boolean> {
    if (!this.fetchFn) return false;
    try {
      const res = await this.fetchFn(this.url(`/api/sessions/${encodeURIComponent(sessionId)}/profile`), {
        method: 'PATCH',
        headers: this.buildAuthHeaders(creds),
        body: JSON.stringify({ playerName }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
