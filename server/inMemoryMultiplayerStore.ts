/**
 * In-memory implementation of MultiplayerStore for unit tests and local fallback.
 */
import { generateAuthToken, generateUuid, verifyPassword } from './authCrypto';
import type {
  AccountProfile,
  AuthResult,
  ChatMessageRecord,
  MultiplayerStore,
  NetworkEventRecord,
  PoolOutcomeInput,
  WaterbodyAdminReport,
  WaterbodyCatchLogEntry,
  WaterbodyPoolRecord,
} from './multiplayerTypes';
import {
  advancePoolDays,
  applyCatchOutcomeToPool,
  computePoolTotals,
  seedAllWaterbodyPools,
  seedSingleWaterbodyPool,
} from './waterbodyPoolLogic';

interface StoredAccount {
  accountId: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string;
  sessionId: string;
  stateJson: unknown | null;
}

export class InMemoryMultiplayerStore implements MultiplayerStore {
  private readonly accountsByLower = new Map<string, StoredAccount>();
  private readonly tokens = new Map<string, { sessionId: string; accountId: string }>();
  private readonly chat: ChatMessageRecord[] = [];
  private readonly events: NetworkEventRecord[] = [];
  private readonly pools = new Map<string, WaterbodyPoolRecord>();
  private readonly catchLog: WaterbodyCatchLogEntry[] = [];
  private chatSeq = 1;
  private eventSeq = 1;
  private logSeq = 1;

  constructor() {
    for (const p of seedAllWaterbodyPools()) {
      this.pools.set(p.waterbodyId, p);
    }
  }

  async registerAccount(input: Parameters<MultiplayerStore['registerAccount']>[0]): Promise<AuthResult> {
    if (this.accountsByLower.has(input.usernameLower)) {
      return { ok: false, error: 'USERNAME_TAKEN' };
    }
    const now = new Date().toISOString();
    const accountId = generateUuid();
    const authToken = generateAuthToken();
    const stored: StoredAccount = {
      accountId,
      username: input.username,
      usernameLower: input.usernameLower,
      passwordHash: input.passwordHash,
      createdAt: now,
      lastLoginAt: now,
      sessionId: input.sessionId,
      stateJson: input.stateJson ?? null,
    };
    this.accountsByLower.set(input.usernameLower, stored);
    this.tokens.set(authToken, { sessionId: input.sessionId, accountId });
    return {
      ok: true,
      sessionId: input.sessionId,
      authToken,
      account: {
        accountId,
        username: stored.username,
        createdAt: now,
        lastLoginAt: now,
      },
      remoteState: stored.stateJson,
    };
  }

  async loginAccount(input: { usernameLower: string; password: string }): Promise<AuthResult> {
    const acc = this.accountsByLower.get(input.usernameLower);
    if (!acc || !verifyPassword(input.password, acc.passwordHash)) {
      return { ok: false, error: 'INVALID_CREDENTIALS' };
    }
    acc.lastLoginAt = new Date().toISOString();
    const authToken = generateAuthToken();
    this.tokens.set(authToken, { sessionId: acc.sessionId, accountId: acc.accountId });
    return {
      ok: true,
      sessionId: acc.sessionId,
      authToken,
      account: {
        accountId: acc.accountId,
        username: acc.username,
        createdAt: acc.createdAt,
        lastLoginAt: acc.lastLoginAt,
      },
      remoteState: acc.stateJson,
    };
  }

  async verifyAuthToken(token: string): Promise<{ sessionId: string; account: AccountProfile } | null> {
    const entry = this.tokens.get(token);
    if (!entry) return null;
    for (const acc of this.accountsByLower.values()) {
      if (acc.accountId === entry.accountId) {
        return {
          sessionId: entry.sessionId,
          account: {
            accountId: acc.accountId,
            username: acc.username,
            createdAt: acc.createdAt,
            lastLoginAt: acc.lastLoginAt,
          },
        };
      }
    }
    return null;
  }

  async logoutSession(token: string): Promise<void> {
    this.tokens.delete(token);
  }

  async addChatMessage(input: Parameters<MultiplayerStore['addChatMessage']>[0]): Promise<ChatMessageRecord> {
    const rec: ChatMessageRecord = {
      id: this.chatSeq++,
      sessionId: input.sessionId,
      accountId: input.accountId,
      playerName: input.playerName,
      channel: input.channel,
      nodeId: input.nodeId,
      simHour: input.simHour,
      text: input.text,
      createdAt: new Date().toISOString(),
    };
    this.chat.push(rec);
    if (this.chat.length > 200) this.chat.shift();
    return rec;
  }

  async getRecentChat(limit = 50): Promise<ChatMessageRecord[]> {
    return this.chat.slice(-Math.max(1, Math.min(200, limit)));
  }

  async addNetworkEvent(input: Parameters<MultiplayerStore['addNetworkEvent']>[0]): Promise<NetworkEventRecord> {
    const rec: NetworkEventRecord = {
      id: this.eventSeq++,
      sessionId: input.sessionId,
      playerName: input.playerName,
      eventKind: input.eventKind,
      nodeId: input.nodeId,
      waterbodyId: input.waterbodyId,
      speciesId: input.speciesId,
      weightKg: input.weightKg,
      message: input.message,
      createdAt: new Date().toISOString(),
    };
    this.events.push(rec);
    if (this.events.length > 200) this.events.shift();
    return rec;
  }

  async getRecentEvents(limit = 60): Promise<NetworkEventRecord[]> {
    return this.events.slice(-Math.max(1, Math.min(200, limit)));
  }

  async ensureWaterbodyPools(): Promise<void> {
    if (this.pools.size > 0) return;
    for (const p of seedAllWaterbodyPools()) {
      this.pools.set(p.waterbodyId, p);
    }
  }

  async getAllWaterbodyPools(): Promise<WaterbodyPoolRecord[]> {
    return Array.from(this.pools.values()).sort((a, b) => a.waterbodyId.localeCompare(b.waterbodyId));
  }

  async getWaterbodyPool(waterbodyId: string): Promise<WaterbodyPoolRecord | null> {
    return this.pools.get(waterbodyId) ?? null;
  }

  async recordPoolOutcome(input: PoolOutcomeInput) {
    const pool = this.pools.get(input.waterbodyId);
    if (!pool) return null;
    const { biomassBeforeKg, biomassAfterKg } = applyCatchOutcomeToPool(pool, input);
    this.catchLog.unshift({
      id: this.logSeq++,
      waterbodyId: input.waterbodyId,
      sessionId: input.sessionId,
      playerName: input.playerName,
      speciesId: input.speciesId,
      weightKg: input.weightKg,
      outcome: input.outcome,
      trackedFishId: input.trackedFishId ?? null,
      biomassBeforeKg,
      biomassAfterKg,
      createdAt: new Date().toISOString(),
    });
    if (this.catchLog.length > 100) this.catchLog.length = 100;
    return { pool, biomassBeforeKg, biomassAfterKg };
  }

  async advanceAllPools(dtDays: number): Promise<WaterbodyPoolRecord[]> {
    const all = Array.from(this.pools.values());
    for (const p of all) {
      advancePoolDays(p, dtDays);
    }
    return all;
  }

  async resetWaterbodyPool(waterbodyId: string): Promise<WaterbodyPoolRecord | null> {
    const seeded = seedSingleWaterbodyPool(waterbodyId);
    if (!seeded) return null;
    this.pools.set(waterbodyId, seeded);
    return seeded;
  }

  async getAdminEcosystemReport(): Promise<WaterbodyAdminReport> {
    const pools = await this.getAllWaterbodyPools();
    return {
      generatedAt: new Date().toISOString(),
      pools: pools.map((p) => computePoolTotals(p)),
      recentCatchLog: this.catchLog.slice(0, 40),
    };
  }
}
