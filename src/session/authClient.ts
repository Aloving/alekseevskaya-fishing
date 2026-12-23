/**
 * Lightweight HTTP client for painless local registration/login (username + password, no OAuth).
 */
import type { GameState } from '../core/types';
import { serializeGameState } from '../storage';
import type { AuthoritativeEconomySnapshot } from './economyApiClient';
import { extractProgressSummary, type FetchLike } from './sessionApiClient';

export interface AuthAccountInfo {
  readonly accountId: string;
  readonly username: string;
  readonly isAdmin?: boolean;
  readonly createdAt: string;
  readonly lastLoginAt: string;
}

export interface AuthResponseOk {
  readonly ok: true;
  readonly sessionId: string;
  readonly authToken: string;
  readonly sessionSecret?: string;
  readonly account: AuthAccountInfo;
  readonly remoteState: unknown | null;
  readonly economy?: AuthoritativeEconomySnapshot;
}

export interface AuthResponseErr {
  readonly ok: false;
  readonly error: string;
}

export type AuthApiResult = AuthResponseOk | AuthResponseErr;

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

interface RawAuthJson {
  readonly ok?: boolean;
  readonly sessionId?: string;
  readonly authToken?: string;
  readonly sessionSecret?: string;
  readonly account?: AuthAccountInfo;
  readonly remoteState?: unknown | null;
  readonly economy?: AuthoritativeEconomySnapshot;
  readonly error?: string;
}

export class AuthApiClient {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike | null;

  constructor(apiBaseUrl?: string, fetchFn?: FetchLike) {
    this.baseUrl = (apiBaseUrl ?? resolveDefaultApiBase()).replace(/\/+$/, '');
    this.fetchFn = fetchFn ?? (typeof fetch === 'function' ? (u, init) => fetch(u, init) : null);
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  async register(
    sessionId: string,
    username: string,
    password: string,
    state: GameState,
  ): Promise<AuthApiResult> {
    if (!this.fetchFn) return { ok: false, error: 'OFFLINE' };
    try {
      const res = await this.fetchFn(this.url('/api/auth/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          username,
          password,
          summary: extractProgressSummary(state),
          state: JSON.parse(serializeGameState(state)) as unknown,
        }),
      });
      const json = (await res.json()) as RawAuthJson;
      if (!res.ok || !json.ok || !json.authToken || !json.account) {
        return { ok: false, error: json.error ?? `HTTP_${res.status}` };
      }
      return {
        ok: true,
        sessionId: json.sessionId ?? '',
        authToken: json.authToken,
        sessionSecret: json.sessionSecret,
        account: json.account,
        remoteState: json.remoteState ?? null,
        economy: json.economy,
      };
    } catch {
      return { ok: false, error: 'OFFLINE' };
    }
  }

  async login(username: string, password: string): Promise<AuthApiResult> {
    if (!this.fetchFn) return { ok: false, error: 'OFFLINE' };
    try {
      const res = await this.fetchFn(this.url('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const json = (await res.json()) as RawAuthJson;
      if (!res.ok || !json.ok || !json.authToken || !json.account) {
        return { ok: false, error: json.error ?? `HTTP_${res.status}` };
      }
      return {
        ok: true,
        sessionId: json.sessionId ?? '',
        authToken: json.authToken,
        sessionSecret: json.sessionSecret,
        account: json.account,
        remoteState: json.remoteState ?? null,
        economy: json.economy,
      };
    } catch {
      return { ok: false, error: 'OFFLINE' };
    }
  }

  async verifyMe(token: string): Promise<{ sessionId: string; account: AuthAccountInfo } | null> {
    if (!this.fetchFn || !token) return null;
    try {
      const res = await this.fetchFn(this.url('/api/auth/me'), {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { ok?: boolean; sessionId?: string; account?: AuthAccountInfo };
      if (!json.ok || !json.sessionId || !json.account) return null;
      return { sessionId: json.sessionId, account: json.account };
    } catch {
      return null;
    }
  }

  async logout(token: string): Promise<void> {
    if (!this.fetchFn || !token) return;
    try {
      await this.fetchFn(this.url('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Best effort
    }
  }
}
