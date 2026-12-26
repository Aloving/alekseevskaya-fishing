/**
 * Builds the JSON payload for GET /api/admin/activity: live connections, online players,
 * recent connection events and a persisted minute/hour timeline for the dashboard charts.
 */
import type { Pool } from 'pg';
import type {
  ActivityAlertEvent,
  ActivityEvent,
  ActivityMonitor,
  ActivityTimelinePoint,
  ActivityVisitorSummary,
} from './activityMonitor';
import type { ActivityRepository, ActivitySessionSummary } from './activityRepository';
import type { MultiplayerHub } from './multiplayerHub';
import type { OnlinePlayerPresence } from './multiplayerTypes';
import { collectServerHealthMetrics, type ServerHealthMetrics } from './serverMetrics';
import type { SessionStore } from './types';

export interface ActivitySseStats {
  readonly total: number;
  readonly byNode: Record<string, number>;
}

export interface ActivityLiveView {
  readonly onlinePlayers: readonly OnlinePlayerPresence[];
  readonly sse: ActivitySseStats;
  readonly uniqueIps15m: number;
  readonly apiRequestsLastMinute: number;
  readonly pageViewsLastMinute: number;
  readonly errorsLast15m: number;
  readonly alertsLast15m: number;
  readonly topVisitors: readonly ActivityVisitorSummary[];
  readonly recentEvents: readonly ActivityEvent[];
  readonly recentAlerts: readonly ActivityAlertEvent[];
}

export interface ActivityResponse {
  readonly generatedAt: string;
  readonly windowMinutes: number;
  readonly stepMinutes: number;
  readonly live: ActivityLiveView;
  readonly timeline: readonly ActivityTimelinePoint[];
  readonly summary: ActivitySessionSummary | null;
  readonly system: ServerHealthMetrics;
}

const ALLOWED_WINDOWS = [60, 360, 1440, 10080];

function emptyTimelinePoint(bucket: string): ActivityTimelinePoint {
  return {
    bucket,
    apiRequests: 0,
    pageViews: 0,
    sseConnects: 0,
    errors: 0,
    uniqueIps: 0,
    onlinePeak: 0,
    ssePeak: 0,
  };
}

/**
 * Make the timeline dense: every minute/hour of the window gets a point (zeros when idle).
 * Without this the chart would compress gaps and connect unrelated active minutes as neighbours.
 */
function fillTimelineGaps(
  points: readonly ActivityTimelinePoint[],
  windowMinutes: number,
  stepMinutes: number,
  nowMs: number,
): ActivityTimelinePoint[] {
  const stepMs = Math.max(1, stepMinutes) * 60_000;
  const end = Math.floor(nowMs / stepMs) * stepMs;
  const count = Math.max(1, Math.ceil(windowMinutes / stepMinutes));
  const start = end - (count - 1) * stepMs;
  const byBucket = new Map<number, ActivityTimelinePoint>();
  for (const point of points) {
    const at = new Date(point.bucket).getTime();
    if (Number.isFinite(at)) byBucket.set(Math.floor(at / stepMs) * stepMs, point);
  }
  const result: ActivityTimelinePoint[] = [];
  for (let key = start; key <= end; key += stepMs) {
    result.push(byBucket.get(key) ?? emptyTimelinePoint(new Date(key).toISOString()));
  }
  return result;
}

/** Allowed dashboard windows: 1 час / 6 часов / 24 часа / 7 дней. Unknown values fall back to one hour. */
export function parseActivityWindow(raw: string | null): { windowMinutes: number; stepMinutes: number } {
  const parsed = Number(raw);
  const windowMinutes = ALLOWED_WINDOWS.includes(parsed) ? parsed : 60;
  return { windowMinutes, stepMinutes: windowMinutes > 1440 ? 60 : 1 };
}

export async function buildActivityResponse(input: {
  readonly monitor: ActivityMonitor;
  readonly repository?: ActivityRepository | null;
  readonly hub: MultiplayerHub;
  readonly pool?: Pool | null;
  readonly store?: SessionStore;
  readonly windowMinutes: number;
  readonly stepMinutes: number;
}): Promise<ActivityResponse> {
  const { monitor, repository = null, hub, pool = null, store, windowMinutes, stepMinutes } = input;
  const nowMs = Date.now();
  // Polling the dashboard is also a free chance to refresh live peaks (the index timer samples every 10s).
  monitor.setGauges(hub.getOnlinePlayers().length, hub.getSseClientCount());
  const snapshot = monitor.getLiveSnapshot();
  let timeline: ActivityTimelinePoint[];
  let summary: ActivitySessionSummary | null = null;

  const systemPromise = collectServerHealthMetrics(pool, store);
  if (repository) {
    // Persist the latest in-memory minutes first so the DB query includes the current minute.
    await repository.persist(monitor.getSampleRows(5));
    timeline = await repository.getTimeline(windowMinutes, stepMinutes);
    summary = await repository.getSessionSummary();
  } else {
    timeline = monitor.getLocalTimeline(windowMinutes, stepMinutes);
  }
  const system = await systemPromise;

  return {
    generatedAt: new Date(nowMs).toISOString(),
    windowMinutes,
    stepMinutes,
    live: {
      onlinePlayers: hub.getOnlinePlayers(),
      sse: hub.getSseStats(),
      uniqueIps15m: snapshot.uniqueIps15m,
      apiRequestsLastMinute: snapshot.apiRequestsLastMinute,
      pageViewsLastMinute: snapshot.pageViewsLastMinute,
      errorsLast15m: snapshot.errorsLast15m,
      alertsLast15m: snapshot.alertsLast15m,
      topVisitors: snapshot.topVisitors,
      recentEvents: snapshot.recentEvents,
      recentAlerts: snapshot.recentAlerts,
    },
    timeline: fillTimelineGaps(timeline, windowMinutes, stepMinutes, nowMs),
    summary,
    system,
  };
}
