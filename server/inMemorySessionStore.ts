/**
 * In-memory implementation of SessionStore with authoritative economy reconciliation,
 * per-session async mutex locking (mirrors PostgreSQL FOR UPDATE), and transaction log.
 */
import { generateAuthToken } from './authCrypto';
import {
  cloneServerEconomy,
  createInitialServerEconomy,
  reconcileClientSync,
  stampEconomyOntoStateJson,
} from './economyLogic';
import type { EconomyOpResult, EconomyTxLogInput, ServerEconomyState } from './economyTypes';
import type {
  AdminStatsQuery,
  AdminStatsResponse,
  InitSessionInput,
  InitSessionResult,
  SessionAuthInfo,
  SessionRecord,
  SessionStore,
  SessionWithState,
  SyncSessionInput,
  SyncSessionResult,
} from './types';

interface StoredSessionRow extends SessionWithState {
  economy: ServerEconomyState;
  sessionSecret: string;
  authToken: string | null;
}

export class InMemorySessionStore implements SessionStore {
  private readonly rows = new Map<string, StoredSessionRow>();
  private readonly locks = new Map<string, Promise<void>>();
  readonly transactions: Array<EconomyTxLogInput & { sessionId: string; createdAt: string }> = [];

  private async withSessionLock<R>(sessionId: string, fn: () => Promise<R> | R): Promise<R> {
    const prev = this.locks.get(sessionId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chain = prev.then(() => next);
    this.locks.set(sessionId, chain);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(sessionId) === chain) {
        this.locks.delete(sessionId);
      }
    }
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async initSession(input: InitSessionInput): Promise<InitSessionResult> {
    return this.withSessionLock(input.sessionId, () => {
      const now = new Date().toISOString();
      const existing = this.rows.get(input.sessionId);
      if (existing) {
        const updated: StoredSessionRow = {
          ...existing,
          visitsCount: existing.visitsCount + 1,
          lastSeenAt: now,
          money: existing.economy.money,
          keepnetCount: existing.economy.keepnet.length,
        };
        this.rows.set(input.sessionId, updated);
        const { stateJson, economy, sessionSecret: _s, authToken: _a, ...record } = updated;
        return {
          isNew: false,
          session: record,
          remoteState: input.includeState && stateJson ? stampEconomyOntoStateJson(stateJson, economy) : null,
          economy: cloneServerEconomy(economy),
        };
      }

      const baseEco = createInitialServerEconomy();
      const { economy: initialEco, sanitizedState } =
        input.stateJson !== undefined
          ? reconcileClientSync(baseEco, input.stateJson)
          : { economy: baseEco, sanitizedState: undefined };
      const sessionSecret = generateAuthToken();
      const s = input.summary;

      const created: StoredSessionRow = {
        sessionId: input.sessionId,
        accountId: null,
        source: input.source,
        playerName: input.playerName,
        createdAt: now,
        lastSeenAt: now,
        visitsCount: 1,
        playSeconds: 0,
        money: initialEco.money,
        simDay: s?.simDay ?? 1,
        simHour: s?.simHour ?? 5.5,
        currentNodeId: s?.currentNodeId ?? 'spot_chiganak',
        totalCaughtCount: s?.totalCaughtCount ?? 0,
        keepnetCount: initialEco.keepnet.length,
        personalBestWeightKg: s?.personalBestWeightKg ?? 0,
        personalBestSpeciesId: s?.personalBestSpeciesId ?? null,
        saveVersion: s?.saveVersion ?? 1,
        stateUpdatedAt: sanitizedState !== undefined ? now : null,
        hasRemoteState: sanitizedState !== undefined,
        isRegistered: false,
        userAgent: input.meta?.userAgent ?? null,
        locale: input.meta?.locale ?? null,
        referrer: input.meta?.referrer ?? null,
        stateJson: sanitizedState ?? null,
        economy: initialEco,
        sessionSecret,
        authToken: null,
      };
      this.rows.set(input.sessionId, created);
      const { stateJson: _omit, economy: _e, sessionSecret: _sec, authToken: _a, ...record } = created;
      return {
        isNew: true,
        session: record,
        remoteState: null,
        economy: cloneServerEconomy(initialEco),
        sessionSecret,
      };
    });
  }

  async getSession(sessionId: string, includeState: boolean): Promise<SessionWithState | null> {
    const row = this.rows.get(sessionId);
    if (!row) return null;
    const { economy, sessionSecret: _s, authToken: _a, ...rest } = row;
    return includeState
      ? { ...rest, stateJson: row.stateJson ? stampEconomyOntoStateJson(row.stateJson, economy) : null }
      : { ...rest, stateJson: null };
  }

  async getSessionAuth(sessionId: string): Promise<SessionAuthInfo | null> {
    const row = this.rows.get(sessionId);
    if (!row) return null;
    return {
      sessionId: row.sessionId,
      isRegistered: Boolean(row.isRegistered),
      authToken: row.authToken,
      sessionSecret: row.sessionSecret,
    };
  }

  async getEconomy(sessionId: string): Promise<ServerEconomyState | null> {
    const row = this.rows.get(sessionId);
    return row ? cloneServerEconomy(row.economy) : null;
  }

  async runEconomyMutation<T extends object>(
    sessionId: string,
    mutator: (eco: ServerEconomyState) => { readonly result: EconomyOpResult<T>; readonly tx?: EconomyTxLogInput },
  ): Promise<EconomyOpResult<T> | null> {
    return this.withSessionLock(sessionId, () => {
      const row = this.rows.get(sessionId);
      if (!row) return null;
      const working = cloneServerEconomy(row.economy);
      const { result, tx } = mutator(working);
      if (!result.ok) {
        return result;
      }
      const now = new Date().toISOString();
      const updatedRow: StoredSessionRow = {
        ...row,
        economy: working,
        money: working.money,
        keepnetCount: working.keepnet.length,
        lastSeenAt: now,
        stateUpdatedAt: now,
        stateJson: row.stateJson ? stampEconomyOntoStateJson(row.stateJson, working) : row.stateJson,
      };
      this.rows.set(sessionId, updatedRow);
      if (tx) {
        this.transactions.push({ ...tx, sessionId, createdAt: now });
      }
      return result;
    });
  }

  /** Helper used by tests/in-memory multiplayer sync when registering an account on a session. */
  bindRegisteredAccount(sessionId: string, accountId: string, username: string, authToken: string): void {
    const row = this.rows.get(sessionId);
    if (row) {
      this.rows.set(sessionId, {
        ...row,
        accountId,
        playerName: username,
        isRegistered: true,
        authToken,
        source: 'account',
      });
    }
  }

  deleteSession(sessionId: string): boolean {
    return this.rows.delete(sessionId);
  }

  async syncSession(input: SyncSessionInput): Promise<SyncSessionResult> {
    return this.withSessionLock(input.sessionId, () => {
      const now = new Date().toISOString();
      const existing = this.rows.get(input.sessionId);
      const baseEco = existing ? cloneServerEconomy(existing.economy) : createInitialServerEconomy();
      const { economy: reconciledEco, sanitizedState } =
        input.stateJson !== undefined
          ? reconcileClientSync(baseEco, input.stateJson)
          : { economy: baseEco, sanitizedState: undefined };

      const base: StoredSessionRow = existing ?? {
        sessionId: input.sessionId,
        accountId: null,
        source: input.source ?? 'browser',
        playerName: input.playerName ?? 'Рыбак',
        createdAt: now,
        lastSeenAt: now,
        visitsCount: 1,
        playSeconds: 0,
        money: reconciledEco.money,
        simDay: 1,
        simHour: 5.5,
        currentNodeId: 'spot_chiganak',
        totalCaughtCount: 0,
        keepnetCount: reconciledEco.keepnet.length,
        personalBestWeightKg: 0,
        personalBestSpeciesId: null,
        saveVersion: 1,
        stateUpdatedAt: null,
        hasRemoteState: false,
        isRegistered: false,
        userAgent: null,
        locale: null,
        referrer: null,
        stateJson: null,
        economy: reconciledEco,
        sessionSecret: generateAuthToken(),
        authToken: null,
      };
      const updated: StoredSessionRow = {
        ...base,
        playerName: input.playerName ?? base.playerName,
        lastSeenAt: now,
        playSeconds: base.playSeconds + Math.max(0, Math.round(input.playSecondsDelta ?? 0)),
        money: reconciledEco.money,
        simDay: input.summary.simDay,
        simHour: input.summary.simHour,
        currentNodeId: input.summary.currentNodeId,
        totalCaughtCount: input.summary.totalCaughtCount,
        keepnetCount: reconciledEco.keepnet.length,
        personalBestWeightKg: input.summary.personalBestWeightKg,
        personalBestSpeciesId: input.summary.personalBestSpeciesId,
        saveVersion: input.summary.saveVersion,
        stateJson: sanitizedState !== undefined ? sanitizedState : base.stateJson,
        hasRemoteState: sanitizedState !== undefined || base.hasRemoteState,
        stateUpdatedAt: sanitizedState !== undefined ? now : base.stateUpdatedAt,
        economy: reconciledEco,
      };
      this.rows.set(input.sessionId, updated);
      const { stateJson: _omit, economy: _e, sessionSecret: _s, authToken: _a, ...record } = updated;
      return { savedAt: now, session: record, economy: cloneServerEconomy(reconciledEco) };
    });
  }

  async renameSession(sessionId: string, playerName: string): Promise<SessionRecord | null> {
    const existing = this.rows.get(sessionId);
    if (!existing) return null;
    const updated: StoredSessionRow = { ...existing, playerName, lastSeenAt: new Date().toISOString() };
    this.rows.set(sessionId, updated);
    const { stateJson: _omit, economy: _e, sessionSecret: _s, authToken: _a, ...record } = updated;
    return record;
  }

  async getAdminStats(query: AdminStatsQuery): Promise<AdminStatsResponse> {
    const all = Array.from(this.rows.values()).map(({ stateJson: _o, economy: _e, sessionSecret: _s, authToken: _a, ...r }) => r);
    const filtered = query.search
      ? all.filter((r) => r.playerName.toLowerCase().includes(query.search!.toLowerCase()))
      : all;
    const topRec = all.reduce<SessionRecord | null>(
      (best, cur) => (!best || cur.personalBestWeightKg > best.personalBestWeightKg ? cur : best),
      null,
    );
    return {
      generatedAt: new Date().toISOString(),
      overview: {
        totalSessions: all.length,
        returningSessions: all.filter((r) => r.visitsCount > 1).length,
        activeLast15m: all.length,
        activeToday: all.length,
        newToday: all.length,
        activeLast7d: all.length,
        totalFishCaught: all.reduce((sum, r) => sum + r.totalCaughtCount, 0),
        totalPlaySeconds: all.reduce((sum, r) => sum + r.playSeconds, 0),
        avgMoney: all.length ? Math.round(all.reduce((sum, r) => sum + r.money, 0) / all.length) : 0,
        topRecordWeightKg: topRec?.personalBestWeightKg ?? 0,
        topRecordSpeciesId: topRec?.personalBestSpeciesId ?? null,
        topRecordPlayerName: topRec?.playerName ?? null,
      },
      dailyActivity: [{ day: '2026-12-23', newSessions: all.length, totalVisits: all.reduce((s, r) => s + r.visitsCount, 0) }],
      locationBreakdown: [{ nodeId: 'spot_chiganak', count: all.length }],
      sessions: filtered.slice(0, query.limit ?? 100),
    };
  }
}
