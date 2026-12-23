/**
 * Shared server-side types for player sessions, progress summaries, authoritative economy, and analytics.
 */
import type { EconomyOpResult, EconomyTxLogInput, ServerEconomyState } from './economyTypes';

export type SessionSource = 'browser' | 'extension' | 'account';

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

export interface SessionVisitMeta {
  readonly userAgent?: string | null;
  readonly locale?: string | null;
  readonly referrer?: string | null;
}

export interface SessionRecord {
  readonly sessionId: string;
  readonly accountId: string | null;
  readonly source: SessionSource;
  readonly playerName: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly visitsCount: number;
  readonly playSeconds: number;
  readonly money: number;
  readonly simDay: number;
  readonly simHour: number;
  readonly currentNodeId: string;
  readonly totalCaughtCount: number;
  readonly keepnetCount: number;
  readonly personalBestWeightKg: number;
  readonly personalBestSpeciesId: string | null;
  readonly saveVersion: number;
  readonly stateUpdatedAt: string | null;
  readonly hasRemoteState: boolean;
  readonly isRegistered?: boolean;
  readonly userAgent: string | null;
  readonly locale: string | null;
  readonly referrer: string | null;
}

export interface SessionWithState extends SessionRecord {
  readonly stateJson: unknown | null;
}

export interface InitSessionInput {
  readonly sessionId: string;
  readonly playerName: string;
  readonly source: SessionSource;
  readonly summary?: SessionProgressSummary;
  readonly stateJson?: unknown;
  readonly includeState?: boolean;
  readonly meta?: SessionVisitMeta;
}

export interface InitSessionResult {
  readonly isNew: boolean;
  readonly session: SessionRecord;
  readonly remoteState: unknown | null;
  readonly economy: ServerEconomyState;
  readonly sessionSecret?: string;
}

export interface SyncSessionInput {
  readonly sessionId: string;
  readonly playerName?: string;
  readonly source?: SessionSource;
  readonly playSecondsDelta?: number;
  readonly summary: SessionProgressSummary;
  readonly stateJson?: unknown;
  readonly meta?: SessionVisitMeta;
}

export interface SyncSessionResult {
  readonly savedAt: string;
  readonly session: SessionRecord;
  readonly economy: ServerEconomyState;
}

export interface SessionAuthInfo {
  readonly sessionId: string;
  readonly isRegistered: boolean;
  readonly authToken: string | null;
  readonly sessionSecret: string | null;
}

export type AdminSortField = 'last_seen' | 'created' | 'caught' | 'money' | 'record' | 'visits' | 'play_seconds';

export interface AdminStatsQuery {
  readonly search?: string;
  readonly sort?: AdminSortField;
  readonly limit?: number;
}

export interface AdminOverview {
  readonly totalSessions: number;
  readonly returningSessions: number;
  readonly activeLast15m: number;
  readonly activeToday: number;
  readonly newToday: number;
  readonly activeLast7d: number;
  readonly totalFishCaught: number;
  readonly totalPlaySeconds: number;
  readonly avgMoney: number;
  readonly topRecordWeightKg: number;
  readonly topRecordSpeciesId: string | null;
  readonly topRecordPlayerName: string | null;
}

export interface DailyActivityPoint {
  readonly day: string;
  readonly newSessions: number;
  readonly totalVisits: number;
}

export interface LocationBreakdownItem {
  readonly nodeId: string;
  readonly count: number;
}

export interface AdminStatsResponse {
  readonly generatedAt: string;
  readonly overview: AdminOverview;
  readonly dailyActivity: readonly DailyActivityPoint[];
  readonly locationBreakdown: readonly LocationBreakdownItem[];
  readonly sessions: readonly SessionRecord[];
}

export interface SessionStore {
  ping(): Promise<boolean>;
  initSession(input: InitSessionInput): Promise<InitSessionResult>;
  getSession(sessionId: string, includeState: boolean): Promise<SessionWithState | null>;
  syncSession(input: SyncSessionInput): Promise<SyncSessionResult>;
  renameSession(sessionId: string, playerName: string): Promise<SessionRecord | null>;
  getAdminStats(query: AdminStatsQuery): Promise<AdminStatsResponse>;
  getSessionAuth(sessionId: string): Promise<SessionAuthInfo | null>;
  getEconomy(sessionId: string): Promise<ServerEconomyState | null>;
  runEconomyMutation<T extends object>(
    sessionId: string,
    mutator: (eco: ServerEconomyState) => { readonly result: EconomyOpResult<T>; readonly tx?: EconomyTxLogInput },
  ): Promise<EconomyOpResult<T> | null>;
}
