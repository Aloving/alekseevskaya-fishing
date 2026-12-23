/**
 * Pure DOM renderers for the RightNetworkPanel tabs (Log / Chat / Nearby).
 */
import type { GameCatalogs } from '../../core/types';
import { formatSimClock } from '../../core/worldMap';
import {
  getTimeSlotLabel,
  getTimeSlotRu,
  type MultiplayerSnapshot,
  type NetworkEventKind,
  type OnlinePlayerPresence,
} from '../../multiplayer/multiplayerTypes';

const EVENT_ICONS: Record<NetworkEventKind, string> = {
  catch: '🐟',
  trophy: '🏆',
  line_break: '✂️',
  rod_break: '💥',
  bite_off: '🦷',
  release: '💧',
  join: '👋',
};

function fmtClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function resolveNodeName(catalogs: GameCatalogs, nodeId: string): string {
  return catalogs.region.nodes.find((n) => n.id === nodeId)?.name ?? nodeId;
}

function appendLocationHeader(container: HTMLElement, text: string): void {
  const head = document.createElement('div');
  head.className = 'af-mp-loc-bar';
  head.textContent = text;
  container.appendChild(head);
}

export function renderNetworkLogTab(
  container: HTMLElement,
  catalogs: GameCatalogs,
  snap: MultiplayerSnapshot | null,
  self: { readonly nodeId: string },
): void {
  const nodeName = resolveNodeName(catalogs, self.nodeId);
  appendLocationHeader(container, `📍 Лог локации: ${nodeName}`);
  const items = (snap?.networkEvents ?? [])
    .filter((ev) => ev.nodeId === self.nodeId)
    .slice(-40)
    .reverse();
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'af-mp-empty';
    empty.textContent = `На локации «${nodeName}» событий пока нет — поймайте рыбу!`;
    container.appendChild(empty);
    return;
  }
  for (const ev of items) {
    const row = document.createElement('div');
    row.className = `af-mp-item kind-${ev.eventKind}`;
    const span = document.createElement('span');
    span.textContent = `${EVENT_ICONS[ev.eventKind] ?? '•'} [${fmtClock(ev.createdAt)}] ${ev.playerName}: ${ev.message}`;
    row.appendChild(span);
    container.appendChild(row);
  }
}

export function renderNetworkChatTab(
  container: HTMLElement,
  catalogs: GameCatalogs,
  snap: MultiplayerSnapshot | null,
  self: { readonly nodeId: string },
  opts: {
    readonly banner: HTMLElement;
    readonly isRegistered: boolean;
    readonly notice: string;
    readonly onPromptRegister: (reason: string) => void;
  },
): void {
  const nodeName = resolveNodeName(catalogs, self.nodeId);
  appendLocationHeader(container, `📍 Чат локации: ${nodeName}`);
  const msgs = (snap?.chatMessages ?? []).filter((m) => m.nodeId === self.nodeId);
  if (msgs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'af-mp-empty';
    empty.textContent = `В чате локации «${nodeName}» сообщений пока нет.`;
    container.appendChild(empty);
  } else {
    for (const m of msgs.slice(-40)) {
      const row = document.createElement('div');
      row.className = 'af-mp-item';
      const tm = document.createElement('span');
      tm.style.cssText = 'color:#94a3b8;font-size:9px;margin-right:4px;';
      tm.textContent = `[${fmtClock(m.createdAt)}]`;
      const b = document.createElement('b');
      b.style.color = '#fde68a';
      b.textContent = `${m.playerName}: `;
      const txt = document.createElement('span');
      txt.textContent = m.text;
      row.append(tm, b, txt);
      container.appendChild(row);
    }
    container.scrollTop = container.scrollHeight;
  }

  if (!opts.isRegistered) {
    opts.banner.style.display = 'flex';
    opts.banner.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = opts.notice || '💬 Чат доступен только зарегистрированным игрокам.';
    const regBtn = document.createElement('button');
    regBtn.type = 'button';
    regBtn.className = 'af-btn primary';
    regBtn.style.cssText = 'padding:2px 7px;font-size:10px;';
    regBtn.textContent = 'Регистрация';
    regBtn.onclick = () => opts.onPromptRegister('💬 Пройдите быструю регистрацию, чтобы общаться в чате.');
    opts.banner.append(span, regBtn);
  } else if (opts.notice) {
    opts.banner.style.display = 'flex';
    opts.banner.textContent = opts.notice;
  }
}

export function renderNetworkNearbyTab(
  container: HTMLElement,
  catalogs: GameCatalogs,
  snap: MultiplayerSnapshot | null,
  self: { nodeId: string; simHour: number },
  nearby: readonly OnlinePlayerPresence[],
): void {
  const nodeName = resolveNodeName(catalogs, self.nodeId);
  const headInfo = document.createElement('div');
  headInfo.style.cssText = 'font-size:10px;color:#cbd5e1;margin-bottom:4px;';
  headInfo.textContent = `Ваше место: ${nodeName} · ${formatSimClock(self.simHour)} (${getTimeSlotLabel(getTimeSlotRu(self.simHour))})`;
  container.appendChild(headInfo);

  if (nearby.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'af-mp-empty';
    empty.textContent = 'Рядом на этой локации и в это время пока никого нет.';
    container.appendChild(empty);
  } else {
    for (const p of nearby) {
      const row = document.createElement('div');
      row.className = 'af-mp-item';
      const act = p.rodPhase === 'fighting' ? '⚡ вываживает' : p.rodPhase === 'waiting' ? '🎣 ловит' : p.screen === 'base' ? '🏡 на базе' : 'на берегу';
      row.textContent = `${p.isRegistered ? '✓' : '○'} ${p.playerName} · ${formatSimClock(p.simHour)} · ${act}`;
      container.appendChild(row);
    }
  }

  const foot = document.createElement('div');
  foot.style.cssText = 'font-size:9.5px;color:#94a3b8;margin-top:6px;border-top:1px solid rgba(255,255,255,0.1);padding-top:4px;';
  foot.textContent = `Всего на сервере онлайн: ${snap?.onlinePlayers.length ?? 0}`;
  container.appendChild(foot);
}
