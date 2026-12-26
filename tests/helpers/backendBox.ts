/**
 * Isolated Backend Test Box ("Изолированный бэкенд-бокс"):
 * spins up an ephemeral production HTTP server (`createAppHandler` + `InMemorySessionStore` +
 * `InMemoryMultiplayerStore` + `MultiplayerHub`) on 127.0.0.1:0 so client↔server mechanics
 * (economy, bounties, reload/beforeunload hydration, guest secret recovery, shared pools)
 * can be tested in complete isolation without touching PostgreSQL.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { applyServerRegisterCatch } from '../../server/economyLogic';
import type { RegisterCatchInput, ServerEconomyState } from '../../server/economyTypes';
import { InMemoryMultiplayerStore } from '../../server/inMemoryMultiplayerStore';
import { InMemorySessionStore } from '../../server/inMemorySessionStore';
import { MultiplayerHub } from '../../server/multiplayerHub';
import { createAppHandler } from '../../server/router';
import { GameController } from '../../src/app/gameController';
import type { GameEvent, KeepnetFish } from '../../src/core/types';
import { loadGameData, type LoadedGameData } from '../../src/data/catalogs';
import type { EconomyPort } from '../../src/session/economyPort';
import {
  SESSION_META_KEY,
  type KeyValueStorage,
  type LocalSessionMeta,
} from '../../src/session/sessionIdentity';
import { SessionManager } from '../../src/session/sessionManager';
import { serializeGameState } from '../../src/storage';
import { MemoryStorageAdapter } from '../../src/testkit/memoryStorage';
import type { FlowContext } from '../../src/testkit/flow/flowContext';

export class MemoryKvStorage implements KeyValueStorage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
}

export interface BackendBoxClient {
  manager: SessionManager;
  economy: EconomyPort;
  ctrl: GameController;
  readonly kv: MemoryKvStorage;
  readonly events: GameEvent[];
  readonly catches: KeepnetFish[];
  readonly pendingCatchSyncs: Promise<unknown>[];
  readonly getSessionId: () => string;
  readonly waitForPendingCatches: () => Promise<void>;
  readonly syncNow: () => Promise<boolean>;
  readonly reload: (opts?: { readonly sendStaleSyncBeforeReload?: boolean }) => Promise<void>;
  readonly corruptGuestSecret: () => void;
  readonly toFlowContext: () => FlowContext;
}

export interface BackendTestBox {
  readonly baseUrl: string;
  readonly adminToken: string;
  readonly store: InMemorySessionStore;
  readonly mpStore: InMemoryMultiplayerStore;
  readonly hub: MultiplayerHub;
  readonly data: LoadedGameData;
  readonly spawnClient: (opts?: { readonly initialNodeId?: string; readonly kv?: MemoryKvStorage }) => Promise<BackendBoxClient>;
  readonly seedServerCatch: (sessionId: string, input: RegisterCatchInput) => Promise<KeepnetFish>;
  readonly grantServerMoney: (sessionId: string, moneyDelta: number) => Promise<void>;
  readonly getServerEconomy: (sessionId: string) => Promise<ServerEconomyState | null>;
  readonly close: () => Promise<void>;
}

export async function createBackendTestBox(opts?: {
  readonly adminToken?: string;
  readonly data?: LoadedGameData;
}): Promise<BackendTestBox> {
  const data = opts?.data ?? loadGameData();
  const adminToken = opts?.adminToken ?? 'box-admin-token-test';
  const store = new InMemorySessionStore();
  const mpStore = new InMemoryMultiplayerStore();
  await mpStore.ensureWaterbodyPools();
  const hub = new MultiplayerHub();

  const handler = createAppHandler(store, {
    multiplayerStore: mpStore,
    hub,
    adminToken,
  });

  const server: Server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const spawnClient = async (clientOpts?: {
    readonly initialNodeId?: string;
    readonly kv?: MemoryKvStorage;
  }): Promise<BackendBoxClient> => {
    const kv = clientOpts?.kv ?? new MemoryKvStorage();
    const events: GameEvent[] = [];
    const catches: KeepnetFish[] = [];
    const pendingCatchSyncs: Promise<unknown>[] = [];

    const mountPair = async (initialNodeId?: string) => {
      const manager = new SessionManager({
        apiBaseUrl: baseUrl,
        kv,
        fetchFn: (u, init) => fetch(u, init),
        minSyncIntervalMs: 0,
      });
      const ctrl = new GameController(data.catalogs, data.waterbodies, {
        initialNodeId,
        storage: manager.storage,
        onEvents: (evs) => {
          for (const e of evs) events.push(e);
        },
        onCatch: (fish) => {
          catches.push(fish);
          const p = manager.economy.registerCatch(ctrl.state, fish);
          pendingCatchSyncs.push(p);
        },
      });
      await manager.bootstrap(ctrl.state, {
        onRemoteHydrate: (restored) => ctrl.hydrateState(restored),
      });
      return { manager, ctrl };
    };

    let active = await mountPair(clientOpts?.initialNodeId);

    const client: BackendBoxClient = {
      get manager() { return active.manager; },
      set manager(v) { active.manager = v; },
      get economy() { return active.manager.economy; },
      set economy(_) { /* derived from manager */ },
      get ctrl() { return active.ctrl; },
      set ctrl(v) { active.ctrl = v; },
      kv,
      events,
      catches,
      pendingCatchSyncs,
      getSessionId: () => active.manager.meta.sessionId,
      waitForPendingCatches: async () => {
        await Promise.all(pendingCatchSyncs.splice(0, pendingCatchSyncs.length));
      },
      syncNow: async () => active.manager.syncNow(active.ctrl.state),
      reload: async (reloadOpts) => {
        await client.waitForPendingCatches();
        if (reloadOpts?.sendStaleSyncBeforeReload) {
          await active.manager.syncNow(active.ctrl.state);
        }
        active.manager.destroy();
        active = await mountPair();
      },
      corruptGuestSecret: () => {
        const raw = kv.getItem(SESSION_META_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as LocalSessionMeta;
        kv.setItem(SESSION_META_KEY, JSON.stringify({ ...parsed, sessionSecret: null }));
      },
      toFlowContext: (): FlowContext => ({
        ctrl: active.ctrl,
        economy: active.manager.economy,
        data,
        storage: new MemoryStorageAdapter(serializeGameState(active.ctrl.state)),
        events,
        catches,
        simMs: 0,
      }),
    };

    return client;
  };

  const seedServerCatch = async (sessionId: string, input: RegisterCatchInput): Promise<KeepnetFish> => {
    const res = await store.runEconomyMutation(sessionId, (eco) => ({
      result: applyServerRegisterCatch(eco, input),
    }));
    if (!res || !res.ok) {
      throw new Error(`seedServerCatch failed: ${res ? res.error : 'SESSION_NOT_FOUND'}`);
    }
    return res.fish;
  };

  const grantServerMoney = async (sessionId: string, amount: number): Promise<void> => {
    const res = await fetch(`${baseUrl}/api/admin/sessions/${encodeURIComponent(sessionId)}/grant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': adminToken,
      },
      body: JSON.stringify({ amount }),
    });
    if (!res.ok) {
      throw new Error(`grantServerMoney failed: HTTP ${res.status} ${await res.text()}`);
    }
  };

  const getServerEconomy = async (sessionId: string): Promise<ServerEconomyState | null> =>
    store.getEconomy(sessionId);

  const close = async (): Promise<void> => {
    hub.stopTimers();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };

  return {
    baseUrl,
    adminToken,
    store,
    mpStore,
    hub,
    data,
    spawnClient,
    seedServerCatch,
    grantServerMoney,
    getServerEconomy,
    close,
  };
}
