/**
 * Browser-local anonymous session identity, friendly random angler name generator,
 * optional painless account token persistence, and session-scoped StorageAdapter.
 */
import type { StorageAdapter } from '../core/types';

export type SessionSource = 'browser' | 'extension' | 'account';

export interface LocalSessionMeta {
  readonly sessionId: string;
  readonly createdAt: string;
  readonly defaultName: string;
  readonly source: SessionSource;
  readonly authToken?: string | null;
  readonly sessionSecret?: string | null;
  readonly accountId?: string | null;
  readonly username?: string | null;
  readonly isRegistered?: boolean;
  readonly isAdmin?: boolean;
  readonly savePromptDeclined?: boolean;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SESSION_META_KEY = 'alekseevskaya_fishing_session_v1';
export const LEGACY_SAVE_KEY = 'alekseevskaya_fishing_save_v1';

const ANGLER_PREFIXES = [
  'Щукарь',
  'Карасятник',
  'Судачник',
  'Поплавочник',
  'Окунёк',
  'Лещатник',
  'Донщик',
  'Рыбак',
  'Карпятник',
  'Голавль',
] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidSessionUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function generateRandomAnglerName(sessionId: string): string {
  const hexByte = Number.parseInt(sessionId.slice(0, 2), 16);
  const idx = Number.isFinite(hexByte) ? hexByte % ANGLER_PREFIXES.length : 0;
  const prefix = ANGLER_PREFIXES[idx] ?? 'Рыбак';
  return `${prefix}-${sessionId.slice(0, 4).toUpperCase()}`;
}

export function generateSessionUuid(): string {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getBrowserLocalStorage(): KeyValueStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getSessionSaveKey(sessionId: string): string {
  return `${LEGACY_SAVE_KEY}:${sessionId}`;
}

export function saveLocalSessionMeta(kv: KeyValueStorage | null, meta: LocalSessionMeta): void {
  if (!kv) return;
  try {
    kv.setItem(SESSION_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function getOrCreateLocalSession(
  kv: KeyValueStorage | null = getBrowserLocalStorage(),
  source: SessionSource = 'browser',
): { readonly meta: LocalSessionMeta; readonly isNewLocal: boolean } {
  if (kv) {
    try {
      const raw = kv.getItem(SESSION_META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalSessionMeta>;
        if (typeof parsed.sessionId === 'string' && isValidSessionUuid(parsed.sessionId)) {
          return {
            meta: {
              sessionId: parsed.sessionId,
              createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
              defaultName:
                typeof parsed.defaultName === 'string' && parsed.defaultName.trim()
                  ? parsed.defaultName.trim()
                  : generateRandomAnglerName(parsed.sessionId),
              source: parsed.source === 'extension' || parsed.source === 'account' ? parsed.source : source,
              authToken: typeof parsed.authToken === 'string' ? parsed.authToken : null,
              sessionSecret: typeof parsed.sessionSecret === 'string' ? parsed.sessionSecret : null,
              accountId: typeof parsed.accountId === 'string' ? parsed.accountId : null,
              username: typeof parsed.username === 'string' ? parsed.username : null,
              isRegistered: Boolean(parsed.isRegistered && parsed.authToken),
              isAdmin: Boolean(parsed.isAdmin && parsed.isRegistered && parsed.authToken),
              savePromptDeclined: Boolean(parsed.savePromptDeclined),
            },
            isNewLocal: false,
          };
        }
      }
    } catch {
      // Fall through and create a fresh session
    }
  }

  const sessionId = generateSessionUuid();
  const meta: LocalSessionMeta = {
    sessionId,
    createdAt: new Date().toISOString(),
    defaultName: generateRandomAnglerName(sessionId),
    source,
    authToken: null,
    sessionSecret: null,
    accountId: null,
    username: null,
    isRegistered: false,
    isAdmin: false,
    savePromptDeclined: false,
  };
  saveLocalSessionMeta(kv, meta);
  return { meta, isNewLocal: true };
}

export class SessionScopedStorageAdapter implements StorageAdapter {
  private readonly key: string;
  private loadedExisting = false;

  constructor(
    readonly sessionId: string,
    private readonly kv: KeyValueStorage | null = getBrowserLocalStorage(),
  ) {
    this.key = getSessionSaveKey(sessionId);
  }

  hadLocalSave(): boolean {
    return this.loadedExisting;
  }

  load(): string | null {
    if (!this.kv) return null;
    try {
      const scoped = this.kv.getItem(this.key);
      if (scoped) {
        this.loadedExisting = true;
        return scoped;
      }
      const legacy = this.kv.getItem(LEGACY_SAVE_KEY);
      if (legacy) {
        this.loadedExisting = true;
        try {
          this.kv.setItem(this.key, legacy);
        } catch {
          // Ignore quota error during migration
        }
        return legacy;
      }
      return null;
    } catch {
      return null;
    }
  }

  save(serialized: string): void {
    if (!this.kv) return;
    try {
      this.kv.setItem(this.key, serialized);
    } catch {
      // Ignore quota errors gracefully
    }
  }

  clear(): void {
    if (!this.kv) return;
    try {
      this.kv.removeItem(this.key);
    } catch {
      // Ignore storage errors gracefully
    }
  }
}
