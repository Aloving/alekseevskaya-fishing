import { describe, expect, it } from 'vitest';
import { createInitialGameState } from '../src/core/inventory';
import { loadGameData } from '../src/data/catalogs';
import {
  getOrCreateLocalSession,
  getSessionSaveKey,
  isValidSessionUuid,
  LEGACY_SAVE_KEY,
  SESSION_META_KEY,
  SessionScopedStorageAdapter,
  type KeyValueStorage,
} from '../src/session/sessionIdentity';
import { SessionManager } from '../src/session/sessionManager';
import { serializeGameState } from '../src/storage';

const { catalogs, waterbodies } = loadGameData();

class MemoryKv implements KeyValueStorage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('Client Local Session & Backend Sync', () => {
  it('creates a persistent UUID on first visit and reuses it on returning visits', () => {
    const kv = new MemoryKv();
    const first = getOrCreateLocalSession(kv);
    expect(first.isNewLocal).toBe(true);
    expect(isValidSessionUuid(first.meta.sessionId)).toBe(true);
    expect(first.meta.defaultName).toMatch(/^[А-ЯЁа-яё]+-[0-9A-F]{4}$/);
    expect(kv.getItem(SESSION_META_KEY)).not.toBeNull();

    const second = getOrCreateLocalSession(kv);
    expect(second.isNewLocal).toBe(false);
    expect(second.meta.sessionId).toBe(first.meta.sessionId);
    expect(second.meta.defaultName).toBe(first.meta.defaultName);
  });

  it('migrates legacy single-key save into session-scoped save key transparently', () => {
    const kv = new MemoryKv();
    const state = createInitialGameState(catalogs, waterbodies, 101);
    state.player.money = 1234;
    const raw = serializeGameState(state);
    kv.setItem(LEGACY_SAVE_KEY, raw);

    const { meta } = getOrCreateLocalSession(kv);
    const adapter = new SessionScopedStorageAdapter(meta.sessionId, kv);
    const loaded = adapter.load();
    expect(loaded).toBe(raw);
    expect(adapter.hadLocalSave()).toBe(true);
    expect(kv.getItem(getSessionSaveKey(meta.sessionId))).toBe(raw);
  });

  it('bootstraps a new session to backend, syncs progress milestones, and renames player', async () => {
    const kv = new MemoryKv();
    let clockMs = 1_700_000_000_000;
    const calls: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];

    const mockFetch = async (url: string, init?: RequestInit): Promise<Response> => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ url, method, body });

      if (url.endsWith('/api/sessions/init')) {
        return new Response(
          JSON.stringify({
            ok: true,
            isNew: true,
            session: {
              sessionId: body['sessionId'],
              playerName: body['playerName'],
              visitsCount: 1,
              createdAt: '2026-12-23T07:00:00.000Z',
              lastSeenAt: '2026-12-23T07:00:00.000Z',
            },
            remoteState: null,
          }),
          { status: 201 },
        );
      }

      if (url.endsWith('/sync')) {
        return new Response(
          JSON.stringify({
            ok: true,
            savedAt: '2026-12-23T07:01:00.000Z',
            session: {
              sessionId: manager.meta.sessionId,
              playerName: body['playerName'],
              visitsCount: 1,
              createdAt: '2026-12-23T07:00:00.000Z',
              lastSeenAt: '2026-12-23T07:01:00.000Z',
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/profile')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const manager = new SessionManager({
      apiBaseUrl: 'http://test.local',
      kv,
      fetchFn: mockFetch,
      nowMs: () => clockMs,
    });

    const state = createInitialGameState(catalogs, waterbodies, 555);
    await manager.bootstrap(state);

    expect(state.player.name).toBe(manager.meta.defaultName);
    expect(manager.getSnapshot(state).syncStatus).toBe('synced');
    expect(calls[0]?.url).toBe('http://test.local/api/sessions/init');
    expect(calls[0]?.body['sessionId']).toBe(manager.meta.sessionId);

    // Advance time & mutate progress -> immediate sync on milestone
    clockMs += 20_000;
    state.player.money = 990;
    state.player.totalCaughtCount = 4;
    const synced = await manager.syncNow(state);
    expect(synced).toBe(true);
    const syncCall = calls.find((c) => c.url.endsWith('/sync'));
    expect(syncCall?.method).toBe('PUT');
    expect(syncCall?.body['playSecondsDelta']).toBe(20);
    expect((syncCall?.body['summary'] as Record<string, unknown>)['money']).toBe(990);

    // Rename fisherman
    const renamed = await manager.renamePlayer(state, 'Степан Бузулукский');
    expect(renamed.ok).toBe(true);
    expect(renamed.synced).toBe(true);
    expect(state.player.name).toBe('Степан Бузулукский');
    expect(calls.some((c) => c.method === 'PATCH' && c.url.endsWith('/profile'))).toBe(true);
  });

  it('degrades gracefully to offline local mode when backend is unreachable', async () => {
    const kv = new MemoryKv();
    const failingFetch = async (): Promise<Response> => {
      throw new Error('ECONNREFUSED');
    };
    const manager = new SessionManager({
      apiBaseUrl: 'http://offline.local',
      kv,
      fetchFn: failingFetch,
    });
    const state = createInitialGameState(catalogs, waterbodies, 777);
    await manager.bootstrap(state);
    expect(manager.getSnapshot(state).syncStatus).toBe('offline');
    expect(kv.getItem(getSessionSaveKey(manager.meta.sessionId))).not.toBeNull();
  });
});
