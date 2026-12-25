/**
 * Right-side live status probe and transition delta log for the dev-only Lab.
 */
import type { GameCatalogs, GameState } from '../core/types';
import { findWorldNode, formatSimClock } from '../core/worldMap';

interface ProbeSnapshot {
  nodeId: string;
  simDay: number;
  money: number;
  keepnet: number;
}

export class LabStatusProbe {
  readonly element: HTMLElement;
  private readonly statsEl: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly logs: string[] = [];
  private prev: ProbeSnapshot | null = null;
  private timer: number | null = null;

  constructor(
    private readonly catalogs: GameCatalogs,
    private readonly getState: () => GameState | null,
  ) {
    this.element = document.createElement('section');
    this.element.className = 'lab-card';
    const title = document.createElement('h3');
    title.className = 'lab-card-title';
    title.textContent = 'Состояние и переходы';
    this.statsEl = document.createElement('div');
    this.statsEl.className = 'lab-stats';
    const logTitle = document.createElement('div');
    logTitle.className = 'lab-sublabel';
    logTitle.textContent = 'Лог изменений (стыки)';
    this.logEl = document.createElement('ul');
    this.logEl.className = 'lab-log';
    this.element.append(title, this.statsEl, logTitle, this.logEl);
  }

  start(): void {
    this.refresh();
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => this.refresh(), 500);
  }

  destroy(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  pushNote(text: string): void {
    const stamp = new Date().toTimeString().slice(0, 8);
    this.logs.unshift(`[${stamp}] ${text}`);
    if (this.logs.length > 24) this.logs.length = 24;
    this.renderLogs();
  }

  resetBaseline(): void {
    this.prev = null;
    this.refresh();
  }

  refresh(): void {
    const st = this.getState();
    if (!st) {
      this.statsEl.textContent = 'Нет активной сессии';
      return;
    }
    const p = st.player;
    const nodeName = findWorldNode(this.catalogs.region, p.currentNodeId)?.name ?? p.currentNodeId;
    const activePhase = st.rodStates[st.activeSlotIndex]?.phase ?? 'idle';
    this.statsEl.innerHTML = '';
    const rows: readonly [string, string][] = [
      ['Точка', nodeName],
      ['Время', `День ${p.simDay} · ${formatSimClock(p.simHour)}`],
      ['Баланс', `${p.money.toLocaleString('ru-RU')} ₽`],
      ['Нужды', `Сыт ${Math.round(p.hunger)}% · Бодр ${Math.round(p.energy)}% · Жаж ${Math.round(p.thirst)}%`],
      ['Рюкзак / Садок', `${st.inventory.length} ст. / ${st.keepnet.length} рыб`],
      ['Активный слот', `#${st.activeSlotIndex + 1} · ${activePhase}`],
    ];
    for (const [k, v] of rows) {
      const row = document.createElement('div');
      row.className = 'lab-stat-row';
      const ke = document.createElement('span');
      ke.textContent = k;
      const ve = document.createElement('strong');
      ve.textContent = v;
      row.append(ke, ve);
      this.statsEl.appendChild(row);
    }

    const cur: ProbeSnapshot = {
      nodeId: p.currentNodeId,
      simDay: p.simDay,
      money: p.money,
      keepnet: st.keepnet.length,
    };
    if (this.prev) {
      if (cur.nodeId !== this.prev.nodeId) {
        this.pushNote(`Локация: ${this.prev.nodeId} → ${cur.nodeId}`);
      }
      if (cur.simDay !== this.prev.simDay) {
        this.pushNote(`День: ${this.prev.simDay} → ${cur.simDay}`);
      }
      if (cur.money !== this.prev.money) {
        const d = cur.money - this.prev.money;
        this.pushNote(`Деньги: ${d >= 0 ? '+' : ''}${d} ₽ (${cur.money} ₽)`);
      }
      if (cur.keepnet !== this.prev.keepnet) {
        const d = cur.keepnet - this.prev.keepnet;
        this.pushNote(`Садок: ${d >= 0 ? '+' : ''}${d} (${cur.keepnet})`);
      }
    }
    this.prev = cur;
  }

  private renderLogs(): void {
    this.logEl.innerHTML = '';
    for (const line of this.logs) {
      const li = document.createElement('li');
      li.textContent = line;
      this.logEl.appendChild(li);
    }
  }
}
