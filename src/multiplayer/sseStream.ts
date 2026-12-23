/**
 * SSE stream helper for MultiplayerClient keeping modules focused and compact.
 */
import type {
  ChatMessageRecord,
  NetworkEventRecord,
  OnlinePlayerPresence,
  SharedWaterbodyPool,
} from './multiplayerTypes';

export interface SseHandlers {
  readonly onOpen: () => void;
  readonly onSnapshot: (data: {
    onlinePlayers?: OnlinePlayerPresence[];
    chatMessages?: ChatMessageRecord[];
    networkEvents?: NetworkEventRecord[];
    pools?: SharedWaterbodyPool[];
  }) => void;
  readonly onPresence: (list: OnlinePlayerPresence[]) => void;
  readonly onChat: (msg: ChatMessageRecord) => void;
  readonly onEvent: (ev: NetworkEventRecord) => void;
  readonly onPoolUpdate: (pool: SharedWaterbodyPool) => void;
  readonly onError: () => void;
}

export function openMultiplayerEventSource(url: string, handlers: SseHandlers): EventSource | null {
  if (typeof EventSource === 'undefined') return null;
  try {
    const es = new EventSource(url);
    es.addEventListener('open', () => handlers.onOpen());
    es.addEventListener('snapshot', (ev) => {
      handlers.onSnapshot(JSON.parse((ev as MessageEvent).data));
    });
    es.addEventListener('presence', (ev) => {
      const list = JSON.parse((ev as MessageEvent).data) as OnlinePlayerPresence[];
      if (Array.isArray(list)) handlers.onPresence(list);
    });
    es.addEventListener('chat', (ev) => {
      handlers.onChat(JSON.parse((ev as MessageEvent).data) as ChatMessageRecord);
    });
    es.addEventListener('event', (ev) => {
      handlers.onEvent(JSON.parse((ev as MessageEvent).data) as NetworkEventRecord);
    });
    es.addEventListener('pool_update', (ev) => {
      const pool = JSON.parse((ev as MessageEvent).data) as SharedWaterbodyPool;
      if (pool?.waterbodyId) handlers.onPoolUpdate(pool);
    });
    es.onerror = () => handlers.onError();
    return es;
  } catch {
    handlers.onError();
    return null;
  }
}
