/**
 * In-memory tracker for HTTP connection activity of the fishing server.
 * Counts API requests, page opens, SSE connections, unique IPs and online peaks per minute,
 * keeps a short ring of recent connection events and exposes aggregates for the admin dashboard.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolveClientIp } from './clientIp';

export type ActivitySource = 'funnel' | 'tailnet' | 'proxy' | 'local';
export type ActivityEventKind = 'page' | 'api' | 'sse';
export type ActivityAlertKind =
  | 'server_error'
  | 'auth_rate_limit'
  | 'admin_auth_fail'
  | 'chat_rate_limit'
  | 'catch_rate_limit'
  | 'chat_muted';

export interface ActivityAlertEvent {
  readonly at: string;
  readonly kind: ActivityAlertKind;
  readonly ip: string;
  readonly path: string;
  readonly status: number;
  readonly detail: string;
}

export interface ActivityEvent {
  at: string;
  ip: string;
  source: ActivitySource;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  userAgent: string | null;
  kind: ActivityEventKind;
}

export interface ActivitySampleRow {
  readonly bucket: string;
  readonly apiRequests: number;
  readonly pageViews: number;
  readonly sseConnects: number;
  readonly errors: number;
  readonly uniqueIps: number;
  readonly onlinePeak: number;
  readonly ssePeak: number;
}

export type ActivityTimelinePoint = ActivitySampleRow;

export interface ActivityVisitorSummary {
  readonly ip: string;
  readonly source: ActivitySource;
  readonly requests: number;
  readonly lastSeenAt: string;
  readonly userAgent: string | null;
}

export interface ActivityLiveSnapshot {
  readonly uniqueIps15m: number;
  readonly apiRequestsLastMinute: number;
  readonly pageViewsLastMinute: number;
  readonly errorsLast15m: number;
  readonly alertsLast15m: number;
  readonly topVisitors: readonly ActivityVisitorSummary[];
  readonly recentEvents: readonly ActivityEvent[];
  readonly recentAlerts: readonly ActivityAlertEvent[];
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const MAX_BUCKETS = 180;
const MAX_EVENTS = 150;
const MAX_ALERTS = 100;
const MAX_VISITORS = 5_000;
const MAX_IPS_PER_BUCKET = 256;
const MAX_EVENT_FIELD_LENGTH = 300;

interface MutableBucket {
  readonly bucketMs: number;
  apiRequests: number;
  pageViews: number;
  sseConnects: number;
  errors: number;
  onlinePeak: number;
  ssePeak: number;
  readonly ipCounts: Map<string, number>;
}

interface VisitorEntry {
  readonly ip: string;
  source: ActivitySource;
  userAgent: string | null;
  readonly firstSeenMs: number;
  lastSeenMs: number;
  requests: number;
}

interface ClientInfo {
  readonly ip: string;
  readonly source: ActivitySource;
  readonly userAgent: string | null;
}

function headerValue(req: IncomingMessage, name: string): string {
  const raw = req.headers[name];
  if (Array.isArray(raw)) return raw[0] ?? '';
  return typeof raw === 'string' ? raw : '';
}

function normalizeIp(raw: string): string {
  const trimmed = raw.trim().slice(0, 64);
  return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

function extractClient(req: IncomingMessage, trustProxyHops: number): ClientInfo {
  const socketIp = normalizeIp(req.socket?.remoteAddress ?? '');
  const isFunnel = Boolean(headerValue(req, 'tailscale-funnel-request'));
  const tailnetLogin = headerValue(req, 'tailscale-user-login');
  const hasForwarded = Boolean(headerValue(req, 'x-forwarded-for').trim());

  let source: ActivitySource;
  let ip = socketIp;
  if (isFunnel) {
    source = 'funnel';
    const forwarded = normalizeIp(headerValue(req, 'x-forwarded-for').split(',')[0] ?? '');
    if (forwarded) ip = forwarded;
  } else if (tailnetLogin) {
    source = 'tailnet';
    const forwarded = normalizeIp(headerValue(req, 'x-forwarded-for').split(',')[0] ?? '');
    if (forwarded) ip = forwarded;
  } else if (trustProxyHops > 0 && hasForwarded) {
    source = 'proxy';
    ip = resolveClientIp(req, trustProxyHops);
  } else {
    source = 'local';
  }
  const ua = headerValue(req, 'user-agent').trim().slice(0, MAX_EVENT_FIELD_LENGTH);
  return { ip: ip || 'unknown', source, userAgent: ua || null };
}

function createEmptyBucket(bucketMs: number): MutableBucket {
  return {
    bucketMs,
    apiRequests: 0,
    pageViews: 0,
    sseConnects: 0,
    errors: 0,
    onlinePeak: 0,
    ssePeak: 0,
    ipCounts: new Map<string, number>(),
  };
}

export class ActivityMonitor {
  private readonly buckets = new Map<number, MutableBucket>();
  private readonly events: ActivityEvent[] = [];
  private readonly alerts: ActivityAlertEvent[] = [];
  private readonly visitors = new Map<string, VisitorEntry>();
  private readonly nowMs: () => number;
  private readonly trustProxyHops: number;

  constructor(nowMs: () => number = () => Date.now(), trustProxyHops = 0) {
    this.nowMs = nowMs;
    this.trustProxyHops = trustProxyHops;
  }

  /**
   * Call once for every incoming HTTP request, before any route handling.
   * Only API/page/SSE traffic is counted: static assets, healthchecks and the admin API itself are ignored.
   */
  observe(req: IncomingMessage, res: ServerResponse, method: string, pathname: string): void {
    if (method === 'OPTIONS') return;
    if (pathname === '/api/health') return;
    if (pathname.startsWith('/api/admin/')) return;

    const isStream = method === 'GET' && pathname === '/api/multiplayer/stream';
    const isApi = pathname.startsWith('/api/');
    const isPage = method === 'GET' && (pathname === '/' || pathname === '/index.html');
    if (!isStream && !isApi && !isPage) return;

    const startedMs = this.nowMs();
    const bucket = this.bucketFor(startedMs);
    const client = extractClient(req, this.trustProxyHops);
    const kind: ActivityEventKind = isStream ? 'sse' : isApi ? 'api' : 'page';

    this.touchVisitor(client, startedMs);
    if (bucket.ipCounts.size < MAX_IPS_PER_BUCKET || bucket.ipCounts.has(client.ip)) {
      bucket.ipCounts.set(client.ip, (bucket.ipCounts.get(client.ip) ?? 0) + 1);
    }
    if (isStream) bucket.sseConnects += 1;
    else if (isApi) bucket.apiRequests += 1;
    else bucket.pageViews += 1;

    // Heartbeats are counted but intentionally omitted from the recent-connections feed to keep it readable.
    const shouldLog = kind !== 'api' || pathname !== '/api/multiplayer/heartbeat';

    if (isStream) {
      const event: ActivityEvent = {
        at: new Date(startedMs).toISOString(),
        ip: client.ip,
        source: client.source,
        method,
        path: pathname,
        status: 200,
        durationMs: 0,
        userAgent: client.userAgent,
        kind,
      };
      if (shouldLog) this.pushEvent(event);
      res.once('close', () => {
        event.durationMs = Math.max(0, this.nowMs() - startedMs);
      });
      return;
    }

    res.once('finish', () => {
      const status = res.statusCode;
      if (status >= 400) bucket.errors += 1;
      if (status >= 500) {
        this.recordAlert({
          kind: 'server_error',
          ip: client.ip,
          path: pathname,
          status,
          detail: `${method} ${pathname} → HTTP ${status}`,
        });
      }
      if (shouldLog) {
        this.pushEvent({
          at: new Date(startedMs).toISOString(),
          ip: client.ip,
          source: client.source,
          method,
          path: pathname,
          status,
          durationMs: Math.max(0, this.nowMs() - startedMs),
          userAgent: client.userAgent,
          kind,
        });
      }
    });
  }

  /** Records a security or server-error alert (rate limit, failed admin auth, muted chat, 5xx). */
  recordAlert(input: {
    readonly kind: ActivityAlertKind;
    readonly ip: string;
    readonly path: string;
    readonly status: number;
    readonly detail: string;
  }): void {
    const alert: ActivityAlertEvent = {
      at: new Date(this.nowMs()).toISOString(),
      kind: input.kind,
      ip: input.ip.slice(0, 64) || 'unknown',
      path: input.path.slice(0, 128),
      status: input.status,
      detail: input.detail.slice(0, MAX_EVENT_FIELD_LENGTH),
    };
    this.alerts.unshift(alert);
    if (this.alerts.length > MAX_ALERTS) this.alerts.length = MAX_ALERTS;
  }

  /** Periodic gauges: online players (presence hub) and currently open SSE connections. */
  setGauges(onlinePlayers: number, sseConnections: number): void {
    const bucket = this.bucketFor(this.nowMs());
    bucket.onlinePeak = Math.max(bucket.onlinePeak, Math.max(0, Math.floor(onlinePlayers)));
    bucket.ssePeak = Math.max(bucket.ssePeak, Math.max(0, Math.floor(sseConnections)));
  }

  /** Rows for the recent minutes, suitable for an idempotent upsert into PostgreSQL. */
  getSampleRows(minutesBack = 5): ActivitySampleRow[] {
    const current = Math.floor(this.nowMs() / MINUTE_MS) * MINUTE_MS;
    const count = Math.max(1, Math.floor(minutesBack));
    const earliest = current - (count - 1) * MINUTE_MS;
    return [...this.buckets.values()]
      .filter((b) => b.bucketMs >= earliest && b.bucketMs <= current)
      .sort((a, b) => a.bucketMs - b.bucketMs)
      .map((b) => this.toRow(b));
  }

  /** Live KPIs, recent connection log and visitor leaderboard for the last hour. */
  getLiveSnapshot(): ActivityLiveSnapshot {
    const now = this.nowMs();
    const current = Math.floor(now / MINUTE_MS) * MINUTE_MS;
    const fifteenMinutesStart = current - 14 * MINUTE_MS;
    const uniqueIps = new Set<string>();
    let errors15m = 0;
    for (const bucket of this.buckets.values()) {
      if (bucket.bucketMs < fifteenMinutesStart) continue;
      errors15m += bucket.errors;
      for (const ip of bucket.ipCounts.keys()) uniqueIps.add(ip);
    }
    const previousMinute = this.buckets.get(current - MINUTE_MS);
    const alertsCutoff = now - 15 * MINUTE_MS;
    let alertsLast15m = 0;
    for (const a of this.alerts) {
      if (Date.parse(a.at) >= alertsCutoff) alertsLast15m += 1;
    }
    return {
      uniqueIps15m: uniqueIps.size,
      apiRequestsLastMinute: previousMinute?.apiRequests ?? 0,
      pageViewsLastMinute: previousMinute?.pageViews ?? 0,
      errorsLast15m: errors15m,
      alertsLast15m,
      topVisitors: this.getTopVisitors(60, current),
      recentEvents: this.events.slice(0, 80),
      recentAlerts: this.alerts.slice(0, 50),
    };
  }

  /** Fallback timeline built from the in-memory buckets (used when no PostgreSQL repository is wired). */
  getLocalTimeline(windowMinutes: number, stepMinutes: number): ActivityTimelinePoint[] {
    const current = Math.floor(this.nowMs() / MINUTE_MS) * MINUTE_MS;
    const window = Math.max(1, Math.floor(windowMinutes));
    const earliest = current - (window - 1) * MINUTE_MS;
    const hourly = stepMinutes >= 60;
    const groups = new Map<number, MutableBucket>();
    for (const bucket of this.buckets.values()) {
      if (bucket.bucketMs < earliest || bucket.bucketMs > current) continue;
      const key = hourly ? Math.floor(bucket.bucketMs / HOUR_MS) * HOUR_MS : bucket.bucketMs;
      let group = groups.get(key);
      if (!group) {
        group = createEmptyBucket(key);
        groups.set(key, group);
      }
      group.apiRequests += bucket.apiRequests;
      group.pageViews += bucket.pageViews;
      group.sseConnects += bucket.sseConnects;
      group.errors += bucket.errors;
      group.onlinePeak = Math.max(group.onlinePeak, bucket.onlinePeak);
      group.ssePeak = Math.max(group.ssePeak, bucket.ssePeak);
      for (const [ip, count] of bucket.ipCounts) {
        group.ipCounts.set(ip, (group.ipCounts.get(ip) ?? 0) + count);
      }
    }
    return [...groups.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, group]) => this.toRow(group));
  }

  private bucketFor(nowMs: number): MutableBucket {
    const bucketMs = Math.floor(nowMs / MINUTE_MS) * MINUTE_MS;
    let bucket = this.buckets.get(bucketMs);
    if (!bucket) {
      bucket = createEmptyBucket(bucketMs);
      this.buckets.set(bucketMs, bucket);
      const cutoff = bucketMs - MAX_BUCKETS * MINUTE_MS;
      for (const key of this.buckets.keys()) {
        if (key < cutoff) this.buckets.delete(key);
      }
    }
    return bucket;
  }

  private touchVisitor(client: ClientInfo, nowMs: number): void {
    const existing = this.visitors.get(client.ip);
    if (existing) {
      existing.lastSeenMs = nowMs;
      existing.requests += 1;
      existing.source = client.source;
      existing.userAgent = client.userAgent ?? existing.userAgent;
      return;
    }
    if (this.visitors.size >= MAX_VISITORS) this.pruneVisitors(nowMs);
    this.visitors.set(client.ip, {
      ip: client.ip,
      source: client.source,
      userAgent: client.userAgent,
      firstSeenMs: nowMs,
      lastSeenMs: nowMs,
      requests: 1,
    });
  }

  private pruneVisitors(nowMs: number): void {
    const staleBefore = nowMs - 24 * HOUR_MS;
    for (const [ip, entry] of this.visitors) {
      if (entry.lastSeenMs < staleBefore) this.visitors.delete(ip);
    }
    while (this.visitors.size >= MAX_VISITORS) {
      let oldestIp: string | null = null;
      let oldestSeen = Number.POSITIVE_INFINITY;
      for (const [ip, entry] of this.visitors) {
        if (entry.lastSeenMs < oldestSeen) {
          oldestSeen = entry.lastSeenMs;
          oldestIp = ip;
        }
      }
      if (!oldestIp) break;
      this.visitors.delete(oldestIp);
    }
  }

  private getTopVisitors(minutes: number, currentMs: number): ActivityVisitorSummary[] {
    const earliest = currentMs - (Math.max(1, minutes) - 1) * MINUTE_MS;
    const counts = new Map<string, number>();
    for (const bucket of this.buckets.values()) {
      if (bucket.bucketMs < earliest || bucket.bucketMs > currentMs) continue;
      for (const [ip, count] of bucket.ipCounts) {
        counts.set(ip, (counts.get(ip) ?? 0) + count);
      }
    }
    const result: ActivityVisitorSummary[] = [];
    for (const [ip, requests] of counts) {
      const entry = this.visitors.get(ip);
      result.push({
        ip,
        source: entry?.source ?? 'local',
        requests,
        lastSeenAt: new Date(entry?.lastSeenMs ?? currentMs).toISOString(),
        userAgent: entry?.userAgent ?? null,
      });
    }
    result.sort((a, b) => b.requests - a.requests || a.ip.localeCompare(b.ip));
    return result.slice(0, 10);
  }

  private pushEvent(event: ActivityEvent): void {
    this.events.unshift(event);
    if (this.events.length > MAX_EVENTS) this.events.length = MAX_EVENTS;
  }

  private toRow(bucket: MutableBucket): ActivitySampleRow {
    return {
      bucket: new Date(bucket.bucketMs).toISOString(),
      apiRequests: bucket.apiRequests,
      pageViews: bucket.pageViews,
      sseConnects: bucket.sseConnects,
      errors: bucket.errors,
      uniqueIps: bucket.ipCounts.size,
      onlinePeak: bucket.onlinePeak,
      ssePeak: bucket.ssePeak,
    };
  }
}
