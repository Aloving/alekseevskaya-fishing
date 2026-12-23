/**
 * PostgreSQL implementation of SessionStore.
 * Uses strictly parameterized queries and keeps extracted progress columns in sync with JSONB state.
 */
import type { Pool } from 'pg';
import type {
  AdminOverview,
  AdminSortField,
  AdminStatsQuery,
  AdminStatsResponse,
  DailyActivityPoint,
  InitSessionInput,
  InitSessionResult,
  LocationBreakdownItem,
  SessionRecord,
  SessionSource,
  SessionStore,
  SessionWithState,
  SyncSessionInput,
  SyncSessionResult,
} from './types';

interface SessionDbRow {
  session_id: string;
  account_id: string | null;
  source: string;
  player_name: string;
  created_at: Date | string;
  last_seen_at: Date | string;
  visits_count: number;
  play_seconds: number;
  money: number;
  sim_day: number;
  sim_hour: number;
  current_node_id: string;
  total_caught_count: number;
  keepnet_count: number;
  personal_best_weight_kg: number;
  personal_best_species_id: string | null;
  save_version: number;
  state_updated_at: Date | string | null;
  has_remote_state: boolean;
  is_registered?: boolean;
  user_agent: string | null;
  locale: string | null;
  referrer: string | null;
  state_json?: unknown;
}

const SESSION_COLUMNS = `
  session_id, account_id, source, player_name, created_at, last_seen_at,
  visits_count, play_seconds, money, sim_day, sim_hour, current_node_id,
  total_caught_count, keepnet_count, personal_best_weight_kg,
  personal_best_species_id, save_version, state_updated_at,
  (state_json IS NOT NULL) AS has_remote_state,
  is_registered,
  user_agent, locale, referrer
`;

const SORT_SQL: Record<AdminSortField, string> = {
  last_seen: 'last_seen_at DESC',
  created: 'created_at DESC',
  caught: 'total_caught_count DESC, last_seen_at DESC',
  money: 'money DESC, last_seen_at DESC',
  record: 'personal_best_weight_kg DESC, last_seen_at DESC',
  visits: 'visits_count DESC, last_seen_at DESC',
  play_seconds: 'play_seconds DESC, last_seen_at DESC',
};

function toIso(val: Date | string | null): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function normalizeSource(src: string): SessionSource {
  if (src === 'extension' || src === 'account') return src;
  return 'browser';
}

function mapRow(row: SessionDbRow): SessionRecord {
  return {
    sessionId: row.session_id,
    accountId: row.account_id,
    source: normalizeSource(row.source),
    playerName: row.player_name,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    lastSeenAt: toIso(row.last_seen_at) ?? new Date().toISOString(),
    visitsCount: Number(row.visits_count) || 1,
    playSeconds: Number(row.play_seconds) || 0,
    money: Number(row.money) || 0,
    simDay: Number(row.sim_day) || 1,
    simHour: Number(row.sim_hour) || 5.5,
    currentNodeId: row.current_node_id,
    totalCaughtCount: Number(row.total_caught_count) || 0,
    keepnetCount: Number(row.keepnet_count) || 0,
    personalBestWeightKg: Number(row.personal_best_weight_kg) || 0,
    personalBestSpeciesId: row.personal_best_species_id,
    saveVersion: Number(row.save_version) || 1,
    stateUpdatedAt: toIso(row.state_updated_at),
    hasRemoteState: Boolean(row.has_remote_state),
    isRegistered: Boolean(row.is_registered),
    userAgent: row.user_agent,
    locale: row.locale,
    referrer: row.referrer,
  };
}

export class PostgresSessionStore implements SessionStore {
  constructor(private readonly pool: Pool) {}

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async initSession(input: InitSessionInput): Promise<InitSessionResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existingRes = await client.query<SessionDbRow>(
        `SELECT ${SESSION_COLUMNS}${input.includeState ? ', state_json' : ''} FROM player_sessions WHERE session_id = $1 FOR UPDATE`,
        [input.sessionId],
      );

      if (existingRes.rows[0]) {
        const updatedRes = await client.query<SessionDbRow>(
          `UPDATE player_sessions
           SET visits_count = visits_count + 1,
               last_seen_at = NOW(),
               user_agent = COALESCE($2, user_agent),
               locale = COALESCE($3, locale),
               referrer = COALESCE($4, referrer)
           WHERE session_id = $1
           RETURNING ${SESSION_COLUMNS}`,
          [input.sessionId, input.meta?.userAgent ?? null, input.meta?.locale ?? null, input.meta?.referrer ?? null],
        );
        await client.query(
          `INSERT INTO session_events (session_id, event_type, payload) VALUES ($1, 'session_resume', $2::jsonb)`,
          [input.sessionId, JSON.stringify({ source: input.source })],
        );
        await client.query('COMMIT');
        const updated = updatedRes.rows[0]!;
        return {
          isNew: false,
          session: mapRow(updated),
          remoteState: input.includeState ? (existingRes.rows[0].state_json ?? null) : null,
        };
      }

      const s = input.summary;
      const stateSerialized = input.stateJson !== undefined ? JSON.stringify(input.stateJson) : null;
      const insertedRes = await client.query<SessionDbRow>(
        `INSERT INTO player_sessions (
           session_id, source, player_name,
           money, sim_day, sim_hour, current_node_id,
           total_caught_count, keepnet_count,
           personal_best_weight_kg, personal_best_species_id, save_version,
           state_json, state_updated_at,
           user_agent, locale, referrer
         ) VALUES (
           $1, $2, $3,
           $4, $5, $6, $7,
           $8, $9,
           $10, $11, $12,
           $13::jsonb, CASE WHEN $13 IS NOT NULL THEN NOW() ELSE NULL END,
           $14, $15, $16
         )
         RETURNING ${SESSION_COLUMNS}`,
        [
          input.sessionId,
          input.source,
          input.playerName,
          s?.money ?? 350,
          s?.simDay ?? 1,
          s?.simHour ?? 5.5,
          s?.currentNodeId ?? 'spot_buzuluk_bridge',
          s?.totalCaughtCount ?? 0,
          s?.keepnetCount ?? 0,
          s?.personalBestWeightKg ?? 0,
          s?.personalBestSpeciesId ?? null,
          s?.saveVersion ?? 1,
          stateSerialized,
          input.meta?.userAgent ?? null,
          input.meta?.locale ?? null,
          input.meta?.referrer ?? null,
        ],
      );
      await client.query(
        `INSERT INTO session_events (session_id, event_type, payload) VALUES ($1, 'session_start', $2::jsonb)`,
        [input.sessionId, JSON.stringify({ source: input.source, playerName: input.playerName })],
      );
      await client.query('COMMIT');
      return { isNew: true, session: mapRow(insertedRes.rows[0]!), remoteState: null };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getSession(sessionId: string, includeState: boolean): Promise<SessionWithState | null> {
    const res = await this.pool.query<SessionDbRow>(
      `SELECT ${SESSION_COLUMNS}${includeState ? ', state_json' : ''} FROM player_sessions WHERE session_id = $1`,
      [sessionId],
    );
    const row = res.rows[0];
    if (!row) return null;
    return { ...mapRow(row), stateJson: includeState ? (row.state_json ?? null) : null };
  }

  async syncSession(input: SyncSessionInput): Promise<SyncSessionResult> {
    const delta = Math.max(0, Math.min(300, Math.round(input.playSecondsDelta ?? 0)));
    const s = input.summary;
    const stateSerialized = input.stateJson !== undefined ? JSON.stringify(input.stateJson) : null;
    const res = await this.pool.query<SessionDbRow>(
      `INSERT INTO player_sessions (
         session_id, source, player_name, play_seconds,
         money, sim_day, sim_hour, current_node_id,
         total_caught_count, keepnet_count,
         personal_best_weight_kg, personal_best_species_id, save_version,
         state_json, state_updated_at, user_agent, locale, referrer
       ) VALUES (
         $1, $2, $3, $4,
         $5, $6, $7, $8,
         $9, $10,
         $11, $12, $13,
         $14::jsonb, CASE WHEN $14 IS NOT NULL THEN NOW() ELSE NULL END,
         $15, $16, $17
       )
       ON CONFLICT (session_id) DO UPDATE SET
         last_seen_at = NOW(),
         player_name = COALESCE($18, player_sessions.player_name),
         play_seconds = player_sessions.play_seconds + $4,
         money = $5,
         sim_day = $6,
         sim_hour = $7,
         current_node_id = $8,
         total_caught_count = $9,
         keepnet_count = $10,
         personal_best_weight_kg = $11,
         personal_best_species_id = $12,
         save_version = $13,
         state_json = COALESCE($14::jsonb, player_sessions.state_json),
         state_updated_at = CASE WHEN $14 IS NOT NULL THEN NOW() ELSE player_sessions.state_updated_at END,
         user_agent = COALESCE($15, player_sessions.user_agent),
         locale = COALESCE($16, player_sessions.locale)
       RETURNING ${SESSION_COLUMNS}`,
      [
        input.sessionId,
        input.source ?? 'browser',
        input.playerName ?? 'Рыбак',
        delta,
        s.money,
        s.simDay,
        s.simHour,
        s.currentNodeId,
        s.totalCaughtCount,
        s.keepnetCount,
        s.personalBestWeightKg,
        s.personalBestSpeciesId,
        s.saveVersion,
        stateSerialized,
        input.meta?.userAgent ?? null,
        input.meta?.locale ?? null,
        input.meta?.referrer ?? null,
        input.playerName ?? null,
      ],
    );
    const session = mapRow(res.rows[0]!);
    return { savedAt: session.stateUpdatedAt ?? session.lastSeenAt, session };
  }

  async renameSession(sessionId: string, playerName: string): Promise<SessionRecord | null> {
    const res = await this.pool.query<SessionDbRow>(
      `UPDATE player_sessions
       SET player_name = $2, last_seen_at = NOW()
       WHERE session_id = $1
       RETURNING ${SESSION_COLUMNS}`,
      [sessionId, playerName],
    );
    const row = res.rows[0];
    if (!row) return null;
    await this.pool.query(
      `INSERT INTO session_events (session_id, event_type, payload) VALUES ($1, 'rename', $2::jsonb)`,
      [sessionId, JSON.stringify({ playerName })],
    );
    return mapRow(row);
  }

  async getAdminStats(query: AdminStatsQuery): Promise<AdminStatsResponse> {
    const limit = Math.max(1, Math.min(250, query.limit ?? 100));
    const orderBy = SORT_SQL[query.sort ?? 'last_seen'] ?? SORT_SQL.last_seen;
    const search = query.search?.trim() ? `%${query.search.trim()}%` : null;

    const [overviewRes, recordRes, dailyRes, locRes, sessionsRes] = await Promise.all([
      this.pool.query<{
        total_sessions: string;
        returning_sessions: string;
        active_15m: string;
        active_today: string;
        new_today: string;
        active_7d: string;
        total_fish: string;
        total_play_sec: string;
        avg_money: string;
      }>(`
        SELECT
          COUNT(*)::text AS total_sessions,
          COUNT(*) FILTER (WHERE visits_count > 1)::text AS returning_sessions,
          COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '15 minutes')::text AS active_15m,
          COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '24 hours')::text AS active_today,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::text AS new_today,
          COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '7 days')::text AS active_7d,
          COALESCE(SUM(total_caught_count), 0)::text AS total_fish,
          COALESCE(SUM(play_seconds), 0)::text AS total_play_sec,
          COALESCE(ROUND(AVG(money)), 0)::text AS avg_money
        FROM player_sessions
      `),
      this.pool.query<{
        player_name: string;
        personal_best_weight_kg: number;
        personal_best_species_id: string | null;
      }>(`
        SELECT player_name, personal_best_weight_kg, personal_best_species_id
        FROM player_sessions
        WHERE personal_best_weight_kg > 0
        ORDER BY personal_best_weight_kg DESC
        LIMIT 1
      `),
      this.pool.query<{ day: string; new_sessions: string; total_visits: string }>(`
        WITH days AS (
          SELECT generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, INTERVAL '1 day')::date AS d
        ),
        created AS (
          SELECT created_at::date AS d, COUNT(*) AS cnt FROM player_sessions
          WHERE created_at >= CURRENT_DATE - INTERVAL '13 days' GROUP BY 1
        ),
        visits AS (
          SELECT created_at::date AS d, COUNT(*) AS cnt FROM session_events
          WHERE event_type IN ('session_start', 'session_resume')
            AND created_at >= CURRENT_DATE - INTERVAL '13 days' GROUP BY 1
        )
        SELECT
          to_char(days.d, 'YYYY-MM-DD') AS day,
          COALESCE(created.cnt, 0)::text AS new_sessions,
          COALESCE(visits.cnt, 0)::text AS total_visits
        FROM days
        LEFT JOIN created ON created.d = days.d
        LEFT JOIN visits ON visits.d = days.d
        ORDER BY days.d ASC
      `),
      this.pool.query<{ current_node_id: string; cnt: string }>(`
        SELECT current_node_id, COUNT(*)::text AS cnt
        FROM player_sessions
        GROUP BY current_node_id
        ORDER BY COUNT(*) DESC
        LIMIT 12
      `),
      search
        ? this.pool.query<SessionDbRow>(
            `SELECT ${SESSION_COLUMNS} FROM player_sessions
             WHERE player_name ILIKE $1 OR session_id::text ILIKE $1 OR current_node_id ILIKE $1
             ORDER BY ${orderBy}
             LIMIT $2`,
            [search, limit],
          )
        : this.pool.query<SessionDbRow>(
            `SELECT ${SESSION_COLUMNS} FROM player_sessions
             ORDER BY ${orderBy}
             LIMIT $1`,
            [limit],
          ),
    ]);

    const ov = overviewRes.rows[0];
    const rec = recordRes.rows[0];
    const overview: AdminOverview = {
      totalSessions: Number(ov?.total_sessions ?? 0),
      returningSessions: Number(ov?.returning_sessions ?? 0),
      activeLast15m: Number(ov?.active_15m ?? 0),
      activeToday: Number(ov?.active_today ?? 0),
      newToday: Number(ov?.new_today ?? 0),
      activeLast7d: Number(ov?.active_7d ?? 0),
      totalFishCaught: Number(ov?.total_fish ?? 0),
      totalPlaySeconds: Number(ov?.total_play_sec ?? 0),
      avgMoney: Number(ov?.avg_money ?? 0),
      topRecordWeightKg: Number(rec?.personal_best_weight_kg ?? 0),
      topRecordSpeciesId: rec?.personal_best_species_id ?? null,
      topRecordPlayerName: rec?.player_name ?? null,
    };

    const dailyActivity: DailyActivityPoint[] = dailyRes.rows.map((r) => ({
      day: r.day,
      newSessions: Number(r.new_sessions) || 0,
      totalVisits: Number(r.total_visits) || 0,
    }));

    const locationBreakdown: LocationBreakdownItem[] = locRes.rows.map((r) => ({
      nodeId: r.current_node_id,
      count: Number(r.cnt) || 0,
    }));

    return {
      generatedAt: new Date().toISOString(),
      overview,
      dailyActivity,
      locationBreakdown,
      sessions: sessionsRes.rows.map(mapRow),
    };
  }
}
