/**
 * In-memory real-time presence registry & SSE broadcast hub for Alekseevskaya Fishing.
 * Tracks which anglers are online, filters nearby players by location & compatible in-game time,
 * and pushes live presence, chat, network events, and shared waterbody pool updates via SSE.
 */
import type { ServerResponse } from 'node:http';
import type { OnlinePlayerPresence, ScreenKind, TimeSlot } from './multiplayerTypes';

const PRESENCE_TTL_MS = 45_000;
const PRUNE_INTERVAL_MS = 10_000;
const KEEPALIVE_INTERVAL_MS = 20_000;

export function getTimeSlot(simHour: number): TimeSlot {
  const h = ((simHour % 24) + 24) % 24;
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'day';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

export function circularHourDiff(a: number, b: number): number {
  const ha = ((a % 24) + 24) % 24;
  const hb = ((b % 24) + 24) % 24;
  const d = Math.abs(ha - hb);
  return Math.min(d, 24 - d);
}

export function arePlayersNearby(a: OnlinePlayerPresence, b: OnlinePlayerPresence): boolean {
  if (a.sessionId === b.sessionId) return false;
  if (a.currentNodeId !== b.currentNodeId) return false;
  return a.timeSlot === b.timeSlot || circularHourDiff(a.simHour, b.simHour) <= 3;
}

export interface HeartbeatInput {
  readonly sessionId: string;
  readonly playerName: string;
  readonly isRegistered: boolean;
  readonly currentNodeId: string;
  readonly screen: ScreenKind;
  readonly simDay: number;
  readonly simHour: number;
  readonly rodPhase: string;
  readonly totalCaughtCount: number;
  readonly personalBestWeightKg: number;
}

interface PresenceEntry {
  presence: OnlinePlayerPresence;
  expiresAtMs: number;
}

export class MultiplayerHub {
  private readonly players = new Map<string, PresenceEntry>();
  private readonly sseClients = new Map<ServerResponse, { nodeId: string | null }>();
  private pruneTimer: ReturnType<typeof setInterval> | null = null;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  startTimers(): void {
    if (!this.pruneTimer) {
      this.pruneTimer = setInterval(() => this.pruneExpired(), PRUNE_INTERVAL_MS);
      this.pruneTimer.unref?.();
    }
    if (!this.keepaliveTimer) {
      this.keepaliveTimer = setInterval(() => this.sendKeepalive(), KEEPALIVE_INTERVAL_MS);
      this.keepaliveTimer.unref?.();
    }
  }

  stopTimers(): void {
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  upsertPresence(input: HeartbeatInput): OnlinePlayerPresence {
    const now = Date.now();
    const presence: OnlinePlayerPresence = {
      sessionId: input.sessionId,
      playerName: input.playerName,
      isRegistered: input.isRegistered,
      currentNodeId: input.currentNodeId,
      screen: input.screen,
      simDay: input.simDay,
      simHour: Number((((input.simHour % 24) + 24) % 24).toFixed(2)),
      timeSlot: getTimeSlot(input.simHour),
      rodPhase: input.rodPhase,
      totalCaughtCount: input.totalCaughtCount,
      personalBestWeightKg: input.personalBestWeightKg,
      lastHeartbeatAt: new Date(now).toISOString(),
    };
    this.players.set(input.sessionId, { presence, expiresAtMs: now + PRESENCE_TTL_MS });
    this.broadcast('presence', this.getOnlinePlayers());
    return presence;
  }

  removePresence(sessionId: string): void {
    if (this.players.delete(sessionId)) {
      this.broadcast('presence', this.getOnlinePlayers());
    }
  }

  getOnlinePlayers(): OnlinePlayerPresence[] {
    this.pruneExpiredSilent();
    return Array.from(this.players.values())
      .map((entry) => entry.presence)
      .sort((a, b) => a.playerName.localeCompare(b.playerName, 'ru'));
  }

  getNearbyPlayers(sessionId: string, nodeId?: string, simHour?: number): OnlinePlayerPresence[] {
    const all = this.getOnlinePlayers();
    const self = this.players.get(sessionId)?.presence;
    const ref: OnlinePlayerPresence = self ?? {
      sessionId,
      playerName: '',
      isRegistered: false,
      currentNodeId: nodeId ?? 'spot_chiganak',
      screen: 'fishing',
      simDay: 1,
      simHour: simHour ?? 6,
      timeSlot: getTimeSlot(simHour ?? 6),
      rodPhase: 'idle',
      totalCaughtCount: 0,
      personalBestWeightKg: 0,
      lastHeartbeatAt: new Date().toISOString(),
    };
    return all.filter((p) => arePlayersNearby(ref, p));
  }

  addSseClient(res: ServerResponse, nodeId: string | null = null): void {
    this.sseClients.set(res, { nodeId });
    res.on('close', () => {
      this.sseClients.delete(res);
    });
  }

  /** Number of currently open SSE streams (a browser normally holds exactly one). */
  getSseClientCount(): number {
    let count = 0;
    for (const client of this.sseClients.keys()) {
      if (!client.writableEnded && !client.destroyed) count += 1;
    }
    return count;
  }

  /** Open SSE streams grouped by the requested node/location id (used by the activity dashboard). */
  getSseStats(): { total: number; byNode: Record<string, number> } {
    const byNode: Record<string, number> = {};
    let total = 0;
    for (const [client, meta] of this.sseClients) {
      if (client.writableEnded || client.destroyed) continue;
      total += 1;
      const key = meta.nodeId ?? 'unknown';
      byNode[key] = (byNode[key] ?? 0) + 1;
    }
    return { total, byNode };
  }

  sendSseEvent(res: ServerResponse, event: string, data: unknown): void {
    if (res.writableEnded || res.destroyed) {
      this.sseClients.delete(res);
      return;
    }
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      this.sseClients.delete(res);
    }
  }

  broadcast(event: string, data: unknown, targetNodeId?: string | null): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const [client, meta] of this.sseClients) {
      if (targetNodeId && meta.nodeId && meta.nodeId !== targetNodeId) {
        continue;
      }
      if (client.writableEnded || client.destroyed) {
        this.sseClients.delete(client);
        continue;
      }
      try {
        client.write(payload);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  private pruneExpiredSilent(): boolean {
    const now = Date.now();
    let changed = false;
    for (const [sid, entry] of this.players) {
      if (entry.expiresAtMs <= now) {
        this.players.delete(sid);
        changed = true;
      }
    }
    return changed;
  }

  private pruneExpired(): void {
    if (this.pruneExpiredSilent()) {
      this.broadcast('presence', this.getOnlinePlayers());
    }
  }

  private sendKeepalive(): void {
    for (const client of this.sseClients.keys()) {
      if (client.writableEnded || client.destroyed) {
        this.sseClients.delete(client);
        continue;
      }
      try {
        client.write(': keepalive\n\n');
      } catch {
        this.sseClients.delete(client);
      }
    }
  }
}
