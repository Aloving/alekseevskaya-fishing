/**
 * Lightweight runtime process & PostgreSQL pool health metrics for the admin activity dashboard.
 */
import type { Pool } from 'pg';
import type { SessionStore } from './types';

export interface ServerMemoryMetrics {
  readonly rssMb: number;
  readonly heapUsedMb: number;
  readonly heapTotalMb: number;
}

export interface ServerDbMetrics {
  readonly ok: boolean;
  readonly latencyMs: number | null;
  readonly poolTotal: number | null;
  readonly poolIdle: number | null;
  readonly poolWaiting: number | null;
  readonly poolMax: number | null;
}

export interface ServerHealthMetrics {
  readonly uptimeSec: number;
  readonly nodeVersion: string;
  readonly memory: ServerMemoryMetrics;
  readonly db: ServerDbMetrics;
}

function toMb(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

export async function collectServerHealthMetrics(
  pool?: Pool | null,
  store?: SessionStore,
): Promise<ServerHealthMetrics> {
  const mem = process.memoryUsage();
  let dbOk = false;
  let latencyMs: number | null = null;

  if (pool) {
    const t0 = performance.now();
    try {
      await pool.query('SELECT 1');
      dbOk = true;
      latencyMs = Math.round((performance.now() - t0) * 10) / 10;
    } catch {
      dbOk = false;
      latencyMs = Math.round((performance.now() - t0) * 10) / 10;
    }
  } else if (store) {
    const t0 = performance.now();
    try {
      dbOk = await store.ping();
      latencyMs = Math.round((performance.now() - t0) * 10) / 10;
    } catch {
      dbOk = false;
    }
  }

  return {
    uptimeSec: Math.floor(process.uptime()),
    nodeVersion: process.version,
    memory: {
      rssMb: toMb(mem.rss),
      heapUsedMb: toMb(mem.heapUsed),
      heapTotalMb: toMb(mem.heapTotal),
    },
    db: {
      ok: dbOk,
      latencyMs,
      poolTotal: pool ? pool.totalCount : null,
      poolIdle: pool ? pool.idleCount : null,
      poolWaiting: pool ? pool.waitingCount : null,
      poolMax: pool ? Number(pool.options.max ?? 20) : null,
    },
  };
}
