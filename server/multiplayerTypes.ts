/**
 * Shared server-side types for multiplayer presence, local accounts, chat,
 * network activity log, and authoritative shared waterbody fish pools.
 */

import type { ServerEconomyState } from './economyTypes';

export type TimeSlot = 'morning' | 'day' | 'evening' | 'night';

export type ScreenKind = 'menu' | 'base' | 'fishing';

export interface OnlinePlayerPresence {
  readonly sessionId: string;
  readonly playerName: string;
  readonly isRegistered: boolean;
  readonly currentNodeId: string;
  readonly screen: ScreenKind;
  readonly simDay: number;
  readonly simHour: number;
  readonly timeSlot: TimeSlot;
  readonly rodPhase: string;
  readonly totalCaughtCount: number;
  readonly personalBestWeightKg: number;
  readonly lastHeartbeatAt: string;
}

export interface ChatMessageRecord {
  readonly id: number;
  readonly sessionId: string;
  readonly accountId: string | null;
  readonly playerName: string;
  readonly channel: string;
  readonly nodeId: string;
  readonly simHour: number;
  readonly text: string;
  readonly createdAt: string;
}

export type NetworkEventKind =
  | 'catch'
  | 'trophy'
  | 'line_break'
  | 'rod_break'
  | 'bite_off'
  | 'release'
  | 'join';

export interface NetworkEventRecord {
  readonly id: number;
  readonly sessionId: string;
  readonly playerName: string;
  readonly eventKind: NetworkEventKind;
  readonly nodeId: string;
  readonly waterbodyId: string | null;
  readonly speciesId: string | null;
  readonly weightKg: number | null;
  readonly message: string;
  readonly createdAt: string;
}

export interface AccountProfile {
  readonly accountId: string;
  readonly username: string;
  readonly isAdmin: boolean;
  readonly createdAt: string;
  readonly lastLoginAt: string;
}

export interface AuthResultOk {
  readonly ok: true;
  readonly sessionId: string;
  readonly authToken: string;
  readonly sessionSecret?: string;
  readonly account: AccountProfile;
  readonly remoteState: unknown | null;
  readonly economy?: ServerEconomyState;
}

export interface AuthResultErr {
  readonly ok: false;
  readonly error: 'USERNAME_TAKEN' | 'INVALID_CREDENTIALS' | 'INVALID_INPUT' | 'INTERNAL_ERROR';
}

export type AuthResult = AuthResultOk | AuthResultErr;

export interface WaterbodyCohort {
  speciesId: string;
  ageYears: number;
  count: number;
  avgWeightKg: number;
}

export interface WaterbodyTrackedFish {
  id: string;
  waterbodyId: string;
  speciesId: string;
  nickname: string;
  ageYears: number;
  lengthCm: number;
  weightKg: number;
  geneticCeiling: number;
  caution: number;
  aggression: number;
  homeX: number;
  homeY: number;
  roamRadiusNorm: number;
  hunger: number;
  stressHoursLeft: number;
  escapeCount: number;
  crCount: number;
  baitTrauma: Record<string, number>;
  lineTrauma: number;
  embeddedGear: string[];
  alive: boolean;
}

export interface WaterbodyPoolRecord {
  readonly waterbodyId: string;
  readonly name: string;
  simDay: number;
  readonly areaHa: number;
  readonly carryingCapacityKgHa: number;
  readonly spawningQuality: number;
  readonly npcFishingPressure: number;
  readonly initialBiomassKg: number;
  cohorts: WaterbodyCohort[];
  trackedFish: WaterbodyTrackedFish[];
  totalCaughtCount: number;
  totalCaughtKg: number;
  totalReleasedCount: number;
  nextEntitySeq: number;
  updatedAt: string;
}

export interface PoolSpeciesSummary {
  readonly speciesId: string;
  readonly name: string;
  readonly role: 'prey' | 'predator';
  readonly count: number;
  readonly biomassKg: number;
  readonly initialBiomassKg: number;
  readonly deltaPct: number;
}

export interface WaterbodyPoolSummary {
  readonly waterbodyId: string;
  readonly name: string;
  readonly simDay: number;
  readonly areaHa: number;
  readonly carryingCapacityKgHa: number;
  readonly capacityKg: number;
  readonly initialBiomassKg: number;
  readonly totalBiomassKg: number;
  readonly preyBiomassKg: number;
  readonly predBiomassKg: number;
  readonly fillPct: number;
  readonly depletionPct: number;
  readonly foodAvail: number;
  readonly predatorSharePct: number;
  readonly totalCaughtCount: number;
  readonly totalCaughtKg: number;
  readonly totalReleasedCount: number;
  readonly aliveTrackedCount: number;
  readonly totalTrackedCount: number;
  readonly species: readonly PoolSpeciesSummary[];
  readonly trackedFish: readonly WaterbodyTrackedFish[];
  readonly updatedAt: string;
}

export interface WaterbodyCatchLogEntry {
  readonly id: number;
  readonly waterbodyId: string;
  readonly sessionId: string;
  readonly playerName: string;
  readonly speciesId: string;
  readonly weightKg: number;
  readonly outcome: string;
  readonly trackedFishId: string | null;
  readonly biomassBeforeKg: number;
  readonly biomassAfterKg: number;
  readonly createdAt: string;
}

export interface WaterbodyAdminReport {
  readonly generatedAt: string;
  readonly pools: readonly WaterbodyPoolSummary[];
  readonly recentCatchLog: readonly WaterbodyCatchLogEntry[];
}

export interface PoolOutcomeInput {
  readonly waterbodyId: string;
  readonly sessionId: string;
  readonly playerName: string;
  readonly speciesId: string;
  readonly weightKg: number;
  readonly outcome: 'caught' | 'released' | 'escaped' | 'line_break' | 'rod_break';
  readonly trackedFishId?: string | null;
  readonly nickname?: string | null;
}

export interface LeaderboardCatchRow {
  readonly id: number;
  readonly waterbodyId: string;
  readonly sessionId: string;
  readonly playerName: string;
  readonly speciesId: string;
  readonly speciesName: string;
  readonly weightKg: number;
  readonly createdAt: string;
}

export interface SpeciesRecordRow {
  readonly speciesId: string;
  readonly speciesName: string;
  readonly playerName: string;
  readonly waterbodyId: string;
  readonly weightKg: number;
  readonly createdAt: string;
}

export interface TopAnglerRow {
  readonly sessionId: string;
  readonly playerName: string;
  readonly isRegistered: boolean;
  readonly totalCaughtCount: number;
  readonly personalBestWeightKg: number;
  readonly personalBestSpeciesId: string | null;
  readonly personalBestSpeciesName: string | null;
  readonly money: number;
}

export interface LeaderboardResponse {
  readonly generatedAt: string;
  readonly topCatches: readonly LeaderboardCatchRow[];
  readonly speciesRecords: readonly SpeciesRecordRow[];
  readonly topAnglers: readonly TopAnglerRow[];
}

export interface ChatMuteRecord {
  readonly sessionId: string;
  readonly playerName: string;
  readonly mutedUntil: string;
  readonly reason: string;
  readonly createdAt: string;
}

export interface SessionDeleteResult {
  readonly deletedSession: boolean;
  readonly deletedAccountId: string | null;
}

export interface MultiplayerStore {
  registerAccount(input: {
    sessionId: string;
    username: string;
    usernameLower: string;
    passwordHash: string;
    stateJson?: unknown;
    summary?: {
      money: number;
      simDay: number;
      simHour: number;
      currentNodeId: string;
      totalCaughtCount: number;
      keepnetCount: number;
      personalBestWeightKg: number;
      personalBestSpeciesId: string | null;
      saveVersion: number;
    };
  }): Promise<AuthResult>;
  loginAccount(input: {
    usernameLower: string;
    password: string;
  }): Promise<AuthResult>;
  verifyAuthToken(token: string): Promise<{ sessionId: string; account: AccountProfile } | null>;
  logoutSession(token: string): Promise<void>;
  ensureAdminAccount(input: {
    username: string;
    usernameLower: string;
    passwordHash: string;
  }): Promise<{ accountId: string; username: string; created: boolean }>;

  addChatMessage(input: {
    sessionId: string;
    accountId: string | null;
    playerName: string;
    channel: string;
    nodeId: string;
    simHour: number;
    text: string;
  }): Promise<ChatMessageRecord>;
  getRecentChat(limit?: number, nodeId?: string): Promise<ChatMessageRecord[]>;

  addNetworkEvent(input: {
    sessionId: string;
    playerName: string;
    eventKind: NetworkEventKind;
    nodeId: string;
    waterbodyId: string | null;
    speciesId: string | null;
    weightKg: number | null;
    message: string;
  }): Promise<NetworkEventRecord>;
  getRecentEvents(limit?: number, nodeId?: string): Promise<NetworkEventRecord[]>;

  ensureWaterbodyPools(): Promise<void>;
  getAllWaterbodyPools(): Promise<WaterbodyPoolRecord[]>;
  getWaterbodyPool(waterbodyId: string): Promise<WaterbodyPoolRecord | null>;
  recordPoolOutcome(input: PoolOutcomeInput): Promise<{ pool: WaterbodyPoolRecord; biomassBeforeKg: number; biomassAfterKg: number } | null>;
  advanceAllPools(dtDays: number): Promise<WaterbodyPoolRecord[]>;
  resetWaterbodyPool(waterbodyId: string): Promise<WaterbodyPoolRecord | null>;
  getAdminEcosystemReport(): Promise<WaterbodyAdminReport>;
  getLeaderboard(): Promise<LeaderboardResponse>;
  grantSessionMoney?(sessionId: string, amount: number): Promise<{ sessionId: string; money: number } | null>;
  deleteChatMessage?(id: number): Promise<boolean>;
  getActiveChatMute?(sessionId: string): Promise<ChatMuteRecord | null>;
  listActiveChatMutes?(): Promise<ChatMuteRecord[]>;
  muteChatSession?(input: {
    sessionId: string;
    playerName?: string;
    minutes: number;
    reason?: string;
  }): Promise<ChatMuteRecord>;
  unmuteChatSession?(sessionId: string): Promise<boolean>;
  deleteSessionCascade?(sessionId: string, deleteAccount: boolean): Promise<SessionDeleteResult>;
}
