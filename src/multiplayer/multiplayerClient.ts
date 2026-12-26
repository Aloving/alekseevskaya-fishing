/**
 * Real-time multiplayer client using SSE (/api/multiplayer/stream) + HTTP heartbeats.
 */
import {
  isPlayerNearby,
  type ChatMessageRecord,
  type MultiplayerSnapshot,
  type NetworkEventKind,
  type NetworkEventRecord,
  type OnlinePlayerPresence,
  type ScreenMode,
  type SharedWaterbodyPool,
} from './multiplayerTypes';
import { openMultiplayerEventSource } from './sseStream';

export interface PresencePayload {
  readonly sessionId: string;
  readonly playerName: string;
  readonly isRegistered: boolean;
  readonly currentNodeId: string;
  readonly screen: ScreenMode;
  readonly simDay: number;
  readonly simHour: number;
  readonly rodPhase: string;
  readonly totalCaughtCount: number;
  readonly personalBestWeightKg: number;
}

export interface ReportEventPayload {
  readonly sessionId: string;
  readonly playerName: string;
  readonly eventKind: NetworkEventKind;
  readonly nodeId: string;
  readonly waterbodyId: string | null;
  readonly speciesId: string | null;
  readonly weightKg: number | null;
  readonly message: string;
  readonly trackedFishId?: string | null;
  readonly nickname?: string | null;
}

function resolveDefaultApiBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (env?.['VITE_API_BASE_URL']) return env['VITE_API_BASE_URL'].replace(/\/+$/, '');
  } catch {
    // Ignore outside Vite
  }
  return '';
}

export class MultiplayerClient {
  private readonly baseUrl: string;
  private readonly getAuthToken: () => string | null;
  private readonly onPoolUpdate?: (pool: SharedWaterbodyPool) => void;
  private readonly listeners = new Set<(snap: MultiplayerSnapshot) => void>();

  private eventSource: EventSource | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPresence: PresencePayload | null = null;
  private activeNodeId: string | null = null;
  private started = false;
  private sseSeq = 0;
  private destroyed = false;

  private connected = false;
  private onlinePlayers: OnlinePlayerPresence[] = [];
  private chatMessages: ChatMessageRecord[] = [];
  private networkEvents: NetworkEventRecord[] = [];
  private pools = new Map<string, SharedWaterbodyPool>();
  private unbindUnload?: () => void;

  constructor(opts: {
    apiBaseUrl?: string;
    getAuthToken: () => string | null;
    onPoolUpdate?: (pool: SharedWaterbodyPool) => void;
  }) {
    this.baseUrl = (opts.apiBaseUrl ?? resolveDefaultApiBase()).replace(/\/+$/, '');
    this.getAuthToken = opts.getAuthToken;
    this.onPoolUpdate = opts.onPoolUpdate;
  }

  private url(path: string): string { return `${this.baseUrl}${path}`; }

  start(initialPresence: PresencePayload): void {
    this.started = true;
    this.lastPresence = initialPresence;
    this.activeNodeId = initialPresence.currentNodeId;
    this.connectSse();
    void this.sendHeartbeat(initialPresence);
    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        if (this.lastPresence && !this.destroyed) void this.sendHeartbeat(this.lastPresence);
      }, 12_000);
    }
    if (typeof window !== 'undefined' && !this.unbindUnload) {
      const onPageHide = (): void => {
        if (!this.lastPresence || typeof navigator.sendBeacon !== 'function') return;
        const blob = new Blob([JSON.stringify({ sessionId: this.lastPresence.sessionId })], { type: 'application/json' });
        navigator.sendBeacon(this.url('/api/multiplayer/leave'), blob);
      };
      window.addEventListener('pagehide', onPageHide);
      this.unbindUnload = () => window.removeEventListener('pagehide', onPageHide);
    }
  }

  updatePresence(next: PresencePayload, forceHeartbeat = false): void {
    const prev = this.lastPresence;
    const nodeChanged = this.activeNodeId !== next.currentNodeId;
    this.lastPresence = next;
    this.activeNodeId = next.currentNodeId;
    if (nodeChanged) {
      this.chatMessages = this.chatMessages.filter((m) => m.nodeId === next.currentNodeId);
      this.networkEvents = this.networkEvents.filter((e) => e.nodeId === next.currentNodeId);
      this.emit();
      if (this.started && !this.destroyed) this.connectSse();
    }
    const fightTransition = prev
      ? (prev.rodPhase === 'fighting') !== (next.rodPhase === 'fighting')
      : false;
    const changed =
      forceHeartbeat || !prev || prev.playerName !== next.playerName ||
      prev.isRegistered !== next.isRegistered || prev.currentNodeId !== next.currentNodeId ||
      prev.screen !== next.screen || fightTransition ||
      prev.totalCaughtCount !== next.totalCaughtCount;
    if (changed) void this.sendHeartbeat(next);
  }

  subscribe(fn: (snap: MultiplayerSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => this.listeners.delete(fn);
  }

  getSnapshot(): MultiplayerSnapshot {
    return {
      connected: this.connected,
      onlinePlayers: this.onlinePlayers,
      chatMessages: this.chatMessages,
      networkEvents: this.networkEvents,
      pools: Array.from(this.pools.values()),
    };
  }

  getNearbyPlayers(mySessionId: string, myNodeId: string, mySimHour: number): OnlinePlayerPresence[] {
    return this.onlinePlayers.filter((p) => isPlayerNearby(mySessionId, myNodeId, mySimHour, p));
  }

  async sendChat(
    text: string,
    meta: { sessionId: string; playerName: string; nodeId: string; simHour: number; channel?: string },
  ): Promise<{ ok: boolean; error?: string; message?: string }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = this.getAuthToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    try {
      const res = await fetch(this.url('/api/multiplayer/chat'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sessionId: meta.sessionId,
          playerName: meta.playerName,
          text,
          channel: meta.channel ?? 'location',
          nodeId: meta.nodeId,
          simHour: meta.simHour,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; message?: unknown };
      if (!res.ok || !json.ok) {
        return { ok: false, error: json.error ?? `HTTP_${res.status}`, message: typeof json.message === 'string' ? json.message : undefined };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'OFFLINE', message: 'Сервер недоступен — проверьте соединение.' };
    }
  }

  async reportEvent(payload: ReportEventPayload): Promise<void> {
    try {
      const res = await fetch(this.url('/api/multiplayer/events'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { pool?: SharedWaterbodyPool | null };
      if (json.pool) { this.pools.set(json.pool.waterbodyId, json.pool); this.onPoolUpdate?.(json.pool); }
    } catch {
      // Non-blocking
    }
  }

  private async sendHeartbeat(payload: PresencePayload): Promise<void> {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const token = this.getAuthToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(this.url('/api/multiplayer/heartbeat'), {
        method: 'POST', headers, body: JSON.stringify(this.connected ? { ...payload, compact: true } : payload),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { onlinePlayers?: OnlinePlayerPresence[] };
      if (Array.isArray(json.onlinePlayers)) { this.onlinePlayers = json.onlinePlayers; this.emit(); }
    } catch {
      // Offline mode continues cleanly
    }
  }

  private connectSse(): void {
    if (this.destroyed) return;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.eventSource?.close();
    const seq = ++this.sseSeq;
    const nodeId = this.activeNodeId;
    const streamPath = nodeId
      ? `/api/multiplayer/stream?nodeId=${encodeURIComponent(nodeId)}`
      : '/api/multiplayer/stream';
    this.eventSource = openMultiplayerEventSource(this.url(streamPath), {
      onOpen: () => { if (this.destroyed || seq !== this.sseSeq) return; this.connected = true; this.emit(); },
      onSnapshot: (data) => {
        if (this.destroyed || seq !== this.sseSeq) return;
        if (Array.isArray(data.onlinePlayers)) this.onlinePlayers = data.onlinePlayers;
        if (Array.isArray(data.chatMessages)) {
          this.chatMessages = nodeId ? data.chatMessages.filter((m) => m.nodeId === nodeId) : data.chatMessages;
        }
        if (Array.isArray(data.networkEvents)) {
          this.networkEvents = nodeId ? data.networkEvents.filter((e) => e.nodeId === nodeId) : data.networkEvents;
        }
        if (Array.isArray(data.pools)) {
          for (const p of data.pools) { this.pools.set(p.waterbodyId, p); this.onPoolUpdate?.(p); }
        }
        this.connected = true;
        this.emit();
      },
      onPresence: (list) => { if (this.destroyed || seq !== this.sseSeq) return; this.onlinePlayers = list; this.emit(); },
      onChat: (msg) => {
        if (this.destroyed || seq !== this.sseSeq) return;
        if (nodeId && msg.nodeId !== nodeId) return;
        if (!this.chatMessages.some((m) => m.id === msg.id)) {
          this.chatMessages = [...this.chatMessages.slice(-49), msg];
          this.emit();
        }
      },
      onEvent: (rec) => {
        if (this.destroyed || seq !== this.sseSeq) return;
        if (nodeId && rec.nodeId !== nodeId) return;
        if (!this.networkEvents.some((e) => e.id === rec.id)) {
          this.networkEvents = [...this.networkEvents.slice(-59), rec];
          this.emit();
        }
      },
      onPoolUpdate: (pool) => {
        if (this.destroyed || seq !== this.sseSeq) return;
        this.pools.set(pool.waterbodyId, pool); this.onPoolUpdate?.(pool); this.emit();
      },
      onError: () => {
        if (this.destroyed || seq !== this.sseSeq) return;
        this.connected = false;
        this.emit();
        this.eventSource?.close();
        this.eventSource = null;
        if (!this.destroyed && !this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; this.connectSse(); }, 4000);
        }
      },
    });
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  destroy(): void {
    this.destroyed = true;
    this.eventSource?.close();
    this.eventSource = null;
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.unbindUnload?.();
    this.unbindUnload = undefined;
    this.listeners.clear();
  }
}
