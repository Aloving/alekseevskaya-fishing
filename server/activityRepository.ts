/**
 * PostgreSQL persistence for the connection activity monitor.
 * Stores one row per minute (upserted by the server every few seconds) plus small session-summary queries.
 */
import type { Pool } from 'pg';
import type { ActivitySampleRow, ActivityTimelinePoint } from './activityMonitor';

export interface ActivitySessionSummary {
  readonly activeLast15m: number;
  readonly activeLast24h: number;
  readonly newLast24h: number;
  readonly totalSessions: number;
}

interface TimelineRow {
  readonly bucket: Date | string;
  readonly api_requests: number | string;
  readonly page_views: number | string;
  readonly sse_connects: number | string;
  readonly errors: number | string;
  readonly unique_ips: number | string;
  readonly online_peak: number | string;
  readonly sse_peak: number | string;
}

interface SummaryRow {
  readonly active_15m: number | string;
  readonly active_24h: number | string;
  readonly new_24h: number | string;
  readonly total_sessions: number | string;
}

function num(value: number | string | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export class ActivityRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  /** Upsert the given minute buckets (the monitor sends the last few minutes so late counters are not lost). */
  async persist(rows: readonly ActivitySampleRow[]): Promise<void> {
    if (rows.length === 0) return;
    const columns = 8;
    const values: Array<string | number> = [];
    const tuples: string[] = [];
    rows.forEach((row, index) => {
      const p = index * columns;
      values.push(
        row.bucket,
        row.apiRequests,
        row.pageViews,
        row.sseConnects,
        row.errors,
        row.uniqueIps,
        row.onlinePeak,
        row.ssePeak,
      );
      tuples.push(
        `($${p + 1}::timestamptz, $${p + 2}::int, $${p + 3}::int, $${p + 4}::int, ` +
          `$${p + 5}::int, $${p + 6}::int, $${p + 7}::int, $${p + 8}::int)`,
      );
    });
    await this.pool.query(
      `INSERT INTO activity_minute_samples
         (bucket, api_requests, page_views, sse_connects, errors, unique_ips, online_peak, sse_peak)
       VALUES ${tuples.join(', ')}
       ON CONFLICT (bucket) DO UPDATE SET
         api_requests = EXCLUDED.api_requests,
         page_views = EXCLUDED.page_views,
         sse_connects = EXCLUDED.sse_connects,
         errors = EXCLUDED.errors,
         unique_ips = EXCLUDED.unique_ips,
         online_peak = EXCLUDED.online_peak,
         sse_peak = EXCLUDED.sse_peak,
         updated_at = NOW()`,
      values,
    );
  }

  /**
   * Minute rows for windows up to 24 hours and hourly aggregates for multi-day windows.
   * The current (incomplete) minute is included because the caller persists the monitor snapshot first.
   */
  async getTimeline(windowMinutes: number, stepMinutes: number): Promise<ActivityTimelinePoint[]> {
    let result;
    if (stepMinutes >= 60) {
      result = await this.pool.query<TimelineRow>(
        `SELECT date_trunc('hour', bucket, 'UTC') AS bucket,
                SUM(api_requests)::int AS api_requests,
                SUM(page_views)::int AS page_views,
                SUM(sse_connects)::int AS sse_connects,
                SUM(errors)::int AS errors,
                SUM(unique_ips)::int AS unique_ips,
                MAX(online_peak)::int AS online_peak,
                MAX(sse_peak)::int AS sse_peak
         FROM activity_minute_samples
         WHERE bucket >= date_trunc('minute', NOW()) - ($1::int * INTERVAL '1 minute')
         GROUP BY 1
         ORDER BY 1`,
        [windowMinutes],
      );
    } else {
      result = await this.pool.query<TimelineRow>(
        `SELECT bucket,
                api_requests, page_views, sse_connects, errors, unique_ips, online_peak, sse_peak
         FROM activity_minute_samples
         WHERE bucket >= date_trunc('minute', NOW()) - ($1::int * INTERVAL '1 minute')
         ORDER BY bucket
         LIMIT 11000`,
        [windowMinutes],
      );
    }
    return result.rows.map((row) => ({
      bucket: iso(row.bucket),
      apiRequests: num(row.api_requests),
      pageViews: num(row.page_views),
      sseConnects: num(row.sse_connects),
      errors: num(row.errors),
      uniqueIps: num(row.unique_ips),
      onlinePeak: num(row.online_peak),
      ssePeak: num(row.sse_peak),
    }));
  }

  /** Small summary from player_sessions: active players and new sessions. */
  async getSessionSummary(): Promise<ActivitySessionSummary> {
    const result = await this.pool.query<SummaryRow>(
      `SELECT
         COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '15 minutes')::int AS active_15m,
         COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '24 hours')::int AS active_24h,
         COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS new_24h,
         COUNT(*)::int AS total_sessions
       FROM player_sessions`,
    );
    const row = result.rows[0];
    if (!row) return { activeLast15m: 0, activeLast24h: 0, newLast24h: 0, totalSessions: 0 };
    return {
      activeLast15m: num(row.active_15m),
      activeLast24h: num(row.active_24h),
      newLast24h: num(row.new_24h),
      totalSessions: num(row.total_sessions),
    };
  }

  /** Delete samples older than the retention window. */
  async prune(retentionDays = 30): Promise<void> {
    await this.pool.query(
      `DELETE FROM activity_minute_samples WHERE bucket < NOW() - ($1::int * INTERVAL '1 day')`,
      [retentionDays],
    );
  }
}
