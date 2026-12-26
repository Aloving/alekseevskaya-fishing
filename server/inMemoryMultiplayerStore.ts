/**
 * In-memory implementation of MultiplayerStore for unit tests and local fallback.
 */
import { generateAuthToken, generateUuid, verifyPasswordAsync } from './authCrypto';
import type {
  AccountProfile,
  AuthResult,
  ChatMessageRecord,
  ChatMuteRecord,
  LeaderboardCatchRow,
  LeaderboardResponse,
  MultiplayerStore,
  NetworkEventRecord,
  PoolOutcomeInput,
  SessionDeleteResult,
  SpeciesRecordRow,
  TopAnglerRow,
  WaterbodyAdminReport,
  WaterbodyCatchLogEntry,
  WaterbodyPoolRecord,
} from './multiplayerTypes';
import {
  advancePoolDays,
  applyCatchOutcomeToPool,
  computePoolTotals,
  loadServerCatalogBundle,
  seedAllWaterbodyPools,
  seedSingleWaterbodyPool,
} from './waterbodyPoolLogic';

interface StoredAccount {
  accountId: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  isAdmin: boolean;
  createdAt: string;
  lastLoginAt: string;
  sessionId: string;
  stateJson: unknown | null;
}

export class InMemoryMultiplayerStore implements MultiplayerStore {
  private readonly accountsByLower = new Map<string, StoredAccount>();
  private readonly tokens = new Map<string, { sessionId: string; accountId: string }>();
  private readonly chat: ChatMessageRecord[] = [];
  private readonly mutes = new Map<string, ChatMuteRecord>();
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
      isAdmin: false,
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
        isAdmin: false,
        createdAt: now,
        lastLoginAt: now,
      },
      remoteState: stored.stateJson,
    };
  }

  async loginAccount(input: { usernameLower: string; password: string }): Promise<AuthResult> {
    const acc = this.accountsByLower.get(input.usernameLower);
    if (!acc || !(await verifyPasswordAsync(input.password, acc.passwordHash))) {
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
        isAdmin: acc.isAdmin,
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
            isAdmin: acc.isAdmin,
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

  async ensureAdminAccount(input: {
    username: string;
    usernameLower: string;
    passwordHash: string;
  }): Promise<{ accountId: string; username: string; created: boolean }> {
    const existing = this.accountsByLower.get(input.usernameLower);
    if (existing) {
      existing.isAdmin = true;
      return { accountId: existing.accountId, username: existing.username, created: false };
    }
    const now = new Date().toISOString();
    const accountId = generateUuid();
    this.accountsByLower.set(input.usernameLower, {
      accountId,
      username: input.username,
      usernameLower: input.usernameLower,
      passwordHash: input.passwordHash,
      isAdmin: true,
      createdAt: now,
      lastLoginAt: now,
      sessionId: generateUuid(),
      stateJson: null,
    });
    return { accountId, username: input.username, created: true };
  }

  private pruneByNode<T extends { readonly nodeId: string }>(
    list: T[],
    nodeId: string,
    perNodeLimit = 100,
    totalLimit = 1000,
  ): void {
    let nodeCount = 0;
    for (const item of list) {
      if (item.nodeId === nodeId) nodeCount += 1;
    }
    while (nodeCount > perNodeLimit) {
      const idx = list.findIndex((item) => item.nodeId === nodeId);
      if (idx < 0) break;
      list.splice(idx, 1);
      nodeCount -= 1;
    }
    if (list.length > totalLimit) {
      list.splice(0, list.length - totalLimit);
    }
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
    this.pruneByNode(this.chat, input.nodeId);
    return rec;
  }

  async getRecentChat(limit = 50, nodeId?: string): Promise<ChatMessageRecord[]> {
    const safeLimit = Math.max(1, Math.min(200, limit));
    const filtered = nodeId ? this.chat.filter((m) => m.nodeId === nodeId) : this.chat;
    return filtered.slice(-safeLimit);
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
    this.pruneByNode(this.events, input.nodeId);
    return rec;
  }

  async getRecentEvents(limit = 60, nodeId?: string): Promise<NetworkEventRecord[]> {
    const safeLimit = Math.max(1, Math.min(200, limit));
    const filtered = nodeId ? this.events.filter((e) => e.nodeId === nodeId) : this.events;
    return filtered.slice(-safeLimit);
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

  async getLeaderboard(): Promise<LeaderboardResponse> {
    const bundle = loadServerCatalogBundle();
    const spName = (id: string): string => bundle.speciesMap[id]?.name ?? id;
    const caught = this.catchLog.filter((c) => c.outcome === 'caught');

    const topCatches: LeaderboardCatchRow[] = [...caught]
      .sort((a, b) => b.weightKg - a.weightKg)
      .slice(0, 25)
      .map((c) => ({
        id: c.id,
        waterbodyId: c.waterbodyId,
        sessionId: c.sessionId,
        playerName: c.playerName,
        speciesId: c.speciesId,
        speciesName: spName(c.speciesId),
        weightKg: c.weightKg,
        createdAt: c.createdAt,
      }));

    const bestBySp = new Map<string, SpeciesRecordRow>();
    for (const c of caught) {
      const prev = bestBySp.get(c.speciesId);
      if (!prev || c.weightKg > prev.weightKg) {
        bestBySp.set(c.speciesId, {
          speciesId: c.speciesId,
          speciesName: spName(c.speciesId),
          playerName: c.playerName,
          waterbodyId: c.waterbodyId,
          weightKg: c.weightKg,
          createdAt: c.createdAt,
        });
      }
    }
    const speciesRecords = Array.from(bestBySp.values()).sort((a, b) => b.weightKg - a.weightKg);

    const anglerMap = new Map<string, { sessionId: string; playerName: string; isRegistered: boolean; total: number; bestKg: number; bestSp: string | null }>();
    for (const acc of this.accountsByLower.values()) {
      anglerMap.set(acc.sessionId, {
        sessionId: acc.sessionId,
        playerName: acc.username,
        isRegistered: true,
        total: 0,
        bestKg: 0,
        bestSp: null,
      });
    }
    for (const c of caught) {
      const cur = anglerMap.get(c.sessionId) ?? {
        sessionId: c.sessionId,
        playerName: c.playerName,
        isRegistered: false,
        total: 0,
        bestKg: 0,
        bestSp: null,
      };
      cur.playerName = c.playerName;
      cur.total += 1;
      if (c.weightKg > cur.bestKg) {
        cur.bestKg = c.weightKg;
        cur.bestSp = c.speciesId;
      }
      anglerMap.set(c.sessionId, cur);
    }
    const topAnglers: TopAnglerRow[] = Array.from(anglerMap.values())
      .sort((a, b) => b.total - a.total || b.bestKg - a.bestKg)
      .slice(0, 25)
      .map((a) => ({
        sessionId: a.sessionId,
        playerName: a.playerName,
        isRegistered: a.isRegistered,
        totalCaughtCount: a.total,
        personalBestWeightKg: a.bestKg,
        personalBestSpeciesId: a.bestSp,
        personalBestSpeciesName: a.bestSp ? spName(a.bestSp) : null,
        money: 0,
      }));

    return {
      generatedAt: new Date().toISOString(),
      topCatches,
      speciesRecords,
      topAnglers,
    };
  }

  async deleteChatMessage(id: number): Promise<boolean> {
    const idx = this.chat.findIndex((m) => m.id === id);
    if (idx < 0) return false;
    this.chat.splice(idx, 1);
    return true;
  }

  async getActiveChatMute(sessionId: string): Promise<ChatMuteRecord | null> {
    const mute = this.mutes.get(sessionId);
    if (!mute) return null;
    if (Date.parse(mute.mutedUntil) <= Date.now()) {
      this.mutes.delete(sessionId);
      return null;
    }
    return mute;
  }

  async listActiveChatMutes(): Promise<ChatMuteRecord[]> {
    const now = Date.now();
    const active: ChatMuteRecord[] = [];
    for (const [sid, m] of this.mutes) {
      if (Date.parse(m.mutedUntil) <= now) this.mutes.delete(sid);
      else active.push(m);
    }
    return active.sort((a, b) => Date.parse(b.mutedUntil) - Date.parse(a.mutedUntil));
  }

  async muteChatSession(input: {
    sessionId: string;
    playerName?: string;
    minutes: number;
    reason?: string;
  }): Promise<ChatMuteRecord> {
    const now = Date.now();
    const mins = Math.max(1, Math.min(43_200, Math.round(input.minutes)));
    const rec: ChatMuteRecord = {
      sessionId: input.sessionId,
      playerName: (input.playerName ?? '').trim().slice(0, 32),
      mutedUntil: new Date(now + mins * 60_000).toISOString(),
      reason: (input.reason ?? '').trim().slice(0, 160),
      createdAt: new Date(now).toISOString(),
    };
    this.mutes.set(input.sessionId, rec);
    return rec;
  }

  async unmuteChatSession(sessionId: string): Promise<boolean> {
    return this.mutes.delete(sessionId);
  }

  async deleteSessionCascade(sessionId: string, deleteAccount: boolean): Promise<SessionDeleteResult> {
    this.mutes.delete(sessionId);
    for (let i = this.chat.length - 1; i >= 0; i -= 1) {
      if (this.chat[i]?.sessionId === sessionId) this.chat.splice(i, 1);
    }
    for (let i = this.events.length - 1; i >= 0; i -= 1) {
      if (this.events[i]?.sessionId === sessionId) this.events.splice(i, 1);
    }
    let deletedAccountId: string | null = null;
    for (const [tok, info] of this.tokens) {
      if (info.sessionId === sessionId) this.tokens.delete(tok);
    }
    if (deleteAccount) {
      for (const [lower, acc] of this.accountsByLower) {
        if (acc.sessionId === sessionId) {
          this.accountsByLower.delete(lower);
          deletedAccountId = acc.accountId;
          break;
        }
      }
    }
    return { deletedSession: true, deletedAccountId };
  }
}
