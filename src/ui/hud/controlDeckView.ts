/**
 * Bottom Russian Fishing 1.6 Control Deck:
 * 3 Rod Slots, Dual Load Meters (Бланк / Леска), Depth/Drag tuning, Action buttons, and Event Feed.
 */
import { getNeedsDebuffs } from '../../core/camping';
import {
  computeRigStrengths,
  countBaitQty,
  findBaitDef,
  getItemName,
} from '../../core/inventory';
import type { GameCatalogs, GameState } from '../../core/types';

export interface ControlDeckCallbacks {
  readonly onSelectSlot: (idx: 0 | 1 | 2) => void;
  readonly onAdjustDepth: (delta: number) => void;
  readonly onAdjustDrag: (delta: number) => void;
  readonly onStrike: () => void;
  readonly onReelHold: (held: boolean) => void;
  readonly onPullHold: (held: boolean) => void;
  readonly onDragStep: () => void;
  readonly onRetrieve: () => void;
  readonly onThrowChum: () => void;
  readonly onToggleDepthMap: () => boolean;
  readonly onTogglePinMode: () => boolean;
  readonly onSnagRetriever: () => void;
  readonly onSnagBreak: () => void;
}

function meterColor(ratio: number): string {
  if (ratio >= 0.8) return '#ef4444';
  if (ratio >= 0.55) return '#f59e0b';
  return '#22c55e';
}

export class ControlDeckView {
  readonly element: HTMLElement;
  private readonly slotBtns: HTMLButtonElement[] = [];
  private readonly rigInfo: HTMLElement;
  private readonly depthPill: HTMLElement;
  private readonly dragPill: HTMLElement;
  private readonly rodFill: HTMLElement;
  private readonly lineFill: HTMLElement;
  private readonly meterMeta: HTMLElement;
  private readonly btnStrike: HTMLButtonElement;
  private readonly btnDepthMap: HTMLButtonElement;
  private readonly btnPin: HTMLButtonElement;
  private readonly btnRetriever: HTMLButtonElement;
  private readonly btnBreak: HTMLButtonElement;
  private readonly feedEl: HTMLElement;

  constructor(cb: ControlDeckCallbacks) {
    this.element = document.createElement('footer');
    this.element.className = 'af-deck';

    const mkBtn = (label: string, cls = 'af-btn', fn?: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.className = cls;
      b.textContent = label;
      if (fn) b.onclick = fn;
      return b;
    };

    // Box 1: 3 Rod Slots
    const boxSlots = document.createElement('div');
    boxSlots.className = 'af-deck-box';
    const slotTabs = document.createElement('div');
    slotTabs.className = 'af-slot-tabs';
    for (const idx of [0, 1, 2] as const) {
      const b = document.createElement('button');
      b.className = 'af-slot-tab';
      b.onclick = () => cb.onSelectSlot(idx);
      this.slotBtns.push(b);
      slotTabs.appendChild(b);
    }
    this.rigInfo = document.createElement('div');
    this.rigInfo.style.cssText = 'font-size:11px;color:#cbd5e1;';
    const tuneRow = document.createElement('div');
    tuneRow.className = 'af-row';
    this.depthPill = document.createElement('span');
    this.depthPill.style.cssText = 'font-size:11px;font-weight:700;';
    this.dragPill = document.createElement('span');
    this.dragPill.style.cssText = 'font-size:11px;font-weight:700;';
    tuneRow.append(
      mkBtn('Гл−', 'af-btn', () => cb.onAdjustDepth(-0.2)),
      this.depthPill,
      mkBtn('Гл+', 'af-btn', () => cb.onAdjustDepth(0.2)),
      mkBtn('Фр−', 'af-btn', () => cb.onAdjustDrag(-1)),
      this.dragPill,
      mkBtn('Фр+', 'af-btn', () => cb.onAdjustDrag(1)),
    );
    boxSlots.append(slotTabs, this.rigInfo, tuneRow);

    // Box 2: Dual Load Meters
    const boxMeters = document.createElement('div');
    boxMeters.className = 'af-deck-box';
    this.rodFill = document.createElement('div');
    this.rodFill.className = 'af-meter-fill';
    this.lineFill = document.createElement('div');
    this.lineFill.className = 'af-meter-fill';
    this.meterMeta = document.createElement('div');
    this.meterMeta.style.cssText = 'font-size:11px;color:#93a7ba;';
    boxMeters.append(this.buildMeter('Бланк', this.rodFill), this.buildMeter('Леска', this.lineFill), this.meterMeta);

    // Box 3: Actions
    const boxActions = document.createElement('div');
    boxActions.className = 'af-deck-box';
    const actRow1 = document.createElement('div');
    actRow1.className = 'af-row';
    this.btnStrike = mkBtn('Подсечь [Space]', 'af-btn primary', cb.onStrike);
    const btnReel = mkBtn('Тянуть [G / ЛКМ]');
    btnReel.onpointerdown = () => cb.onReelHold(true);
    btnReel.onpointerup = () => cb.onReelHold(false);
    btnReel.onpointerleave = () => cb.onReelHold(false);
    const btnPull = mkBtn('Подтяжка [H]');
    btnPull.onpointerdown = () => cb.onPullHold(true);
    btnPull.onpointerup = () => cb.onPullHold(false);
    btnPull.onpointerleave = () => cb.onPullHold(false);
    actRow1.append(
      this.btnStrike,
      btnReel,
      btnPull,
      mkBtn('Протяжка', 'af-btn', cb.onDragStep),
      mkBtn('Вымотать [X]', 'af-btn', cb.onRetrieve),
    );

    const actRow2 = document.createElement('div');
    actRow2.className = 'af-row';
    this.btnDepthMap = mkBtn('Слой дна [O]', 'af-btn', () => this.setDepthMapActive(cb.onToggleDepthMap()));
    this.btnPin = mkBtn('📍 Булавка', 'af-btn', () => this.setPinModeActive(cb.onTogglePinMode()));
    this.btnRetriever = mkBtn('Отцеп', 'af-btn amber', cb.onSnagRetriever);
    this.btnBreak = mkBtn('Оборвать', 'af-btn danger', cb.onSnagBreak);
    actRow2.append(
      mkBtn('Прикормить [B]', 'af-btn', cb.onThrowChum),
      this.btnDepthMap,
      this.btnPin,
      this.btnRetriever,
      this.btnBreak,
    );
    boxActions.append(actRow1, actRow2);

    // Box 4: Event Feed
    const boxFeed = document.createElement('div');
    boxFeed.className = 'af-deck-box';
    this.feedEl = document.createElement('div');
    this.feedEl.className = 'af-feed';
    boxFeed.appendChild(this.feedEl);

    this.element.append(boxSlots, boxMeters, boxActions, boxFeed);
  }

  private buildMeter(label: string, fill: HTMLElement): HTMLElement {
    const r = document.createElement('div');
    r.className = 'af-meter-row';
    const l = document.createElement('span');
    l.className = 'af-meter-label';
    l.textContent = label;
    const t = document.createElement('div');
    t.className = 'af-meter-track';
    t.appendChild(fill);
    r.append(l, t);
    return r;
  }

  setDepthMapActive(active: boolean): void {
    this.btnDepthMap.className = active ? 'af-btn active' : 'af-btn';
  }

  setPinModeActive(active: boolean): void {
    this.btnPin.className = active ? 'af-btn active' : 'af-btn';
  }

  sync(state: GameState, catalogs: GameCatalogs): void {
    for (const idx of [0, 1, 2] as const) {
      const btn = this.slotBtns[idx];
      const rs = state.rodStates[idx];
      if (!btn) continue;
      const cls = ['af-slot-tab'];
      if (idx === state.activeSlotIndex) cls.push('selected');
      if (rs.phase === 'strike') cls.push('bite');
      if (rs.phase === 'fighting') cls.push('fight');
      btn.className = cls.join(' ');
      const label =
        rs.phase === 'idle' ? 'Пусто'
          : rs.phase === 'waiting' ? '• Ждём'
            : rs.phase === 'nibble' ? 'Тычок'
              : rs.phase === 'strike' ? '! КЛЮЁТ!'
                : rs.phase === 'fighting' ? '⚡ Тащим!'
                  : '⚠ Зацеп';
      btn.textContent = `[${idx + 1}] ${label}`;
    }

    const slot = state.rigSlots[state.activeSlotIndex];
    const rs = state.rodStates[state.activeSlotIndex];
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    const baitName = slot.baitItemId ? getItemName(catalogs.shop, 'bait', slot.baitItemId) : 'нет';
    const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
    const qtyStr = baitDef?.isOrganic && slot.baitItemId ? `×${countBaitQty(state, slot.baitItemId)}` : '∞';

    this.rigInfo.textContent = strengths
      ? `${strengths.rigType === 'float' ? 'Поплавок' : strengths.rigType === 'feeder' ? 'Фидер' : 'Спиннинг'} · ${baitName} (${qtyStr})`
      : 'Снасть не собрана — откройте [I]';
    this.depthPill.textContent = `Гл: ${slot.floatDepthMeters.toFixed(1)} м`;
    this.dragPill.textContent = `Фр: ${slot.dragLevel}`;

    this.rodFill.style.width = `${Math.round(rs.rodLoadRatio * 100)}%`;
    this.rodFill.style.background = meterColor(rs.rodLoadRatio);
    this.lineFill.style.width = `${Math.round(rs.lineLoadRatio * 100)}%`;
    this.lineFill.style.background = meterColor(rs.lineLoadRatio);

    if (rs.phase === 'fighting' && rs.hooked) {
      this.meterMeta.textContent = `Дист.: ${rs.hooked.distanceMeters.toFixed(1)} м · Сила: ${Math.round(rs.lineLoadRatio * 100)}%`;
    } else if (rs.phase === 'snagged') {
      this.meterMeta.textContent = `Зацеп! Попыток отстрела: ${rs.snag?.twitchAttempts ?? 0}/${rs.snag?.maxTwitchAttempts ?? 3}`;
    } else {
      const deb = getNeedsDebuffs(state.player.hunger, state.player.energy);
      const wl =
        strengths?.weakestLink === 'leader' ? 'Поводок'
          : strengths?.weakestLink === 'line' ? 'Леска'
            : strengths?.weakestLink === 'rod' ? 'Бланк!'
              : '—';
      this.meterMeta.textContent = deb.active ? '⚠ Усталость / голод' : `Слабое звено: ${wl}`;
    }

    const isSnagged = rs.phase === 'snagged';
    this.btnRetriever.style.display = isSnagged ? '' : 'none';
    this.btnBreak.style.display = isSnagged ? '' : 'none';
    this.btnStrike.textContent = isSnagged ? 'Отстрел [Space]' : 'Подсечь [Space]';

    this.feedEl.innerHTML = state.eventFeed
      .slice(0, 5)
      .map((line) => `<div class="af-feed-line">${line}</div>`)
      .join('');
  }
}
