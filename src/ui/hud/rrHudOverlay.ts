/**
 * Russian Fishing 1.6 Top Floating Olive Panels + Food & Water Bars (Screenshot #1):
 * - Top-Left collapsible olive box: Weather, Pressure/Trend, Depth, Substrate, Fog-of-Depth %
 * - Below Top-Left: Classic Food (🍖) & Water (💧) olive bars
 * - Top-Right collapsible olive box: Bite/tactile events + quick rod slot & snag/fight controls
 */
import { getFogRevealPercent, sampleBathymetry } from '../../core/bathymetry';
import { getBestEchoSounder, getSelectedGroundbait } from '../../core/inventory';
import type { BakedBathymetry, GameCatalogs, GameState, WaterbodyEcosystem } from '../../core/types';
import { getWeatherEmoji, getWeatherLabelRu } from '../../core/weather';
import { findWorldNode } from '../../core/worldMap';
import { isTouchUi, setTextIfChanged, touchify } from './touchHints';

export interface RrOverlayCallbacks {
  readonly onSelectSlot: (idx: 0 | 1 | 2) => void;
  readonly onToggleDepthMap: () => boolean;
  readonly onTogglePinMode: () => boolean;
  readonly onThrowChum: () => void;
  readonly onOpenCamp: () => void;
  readonly onOpenProvisions: () => void;
}

export class RrHudOverlay {
  readonly leftColumn: HTMLElement;
  readonly leftBox: HTMLElement;
  readonly rightBox: HTMLElement;
  readonly needsStack: HTMLElement;

  private readonly leftTitle: HTMLElement;
  private readonly rightTitle: HTMLElement;
  private readonly leftBody: HTMLElement;
  private readonly rightBody: HTMLElement;
  private readonly feedList: HTMLElement;
  private readonly foodFill: HTMLElement;
  private readonly waterFill: HTMLElement;
  private readonly slotBtns: HTMLButtonElement[] = [];
  private readonly btnDepth: HTMLButtonElement;
  private readonly btnPin: HTMLButtonElement;
  private readonly btnChum: HTMLButtonElement;
  private lastLeftHtml = '';
  private lastFeedHtml = '';
  private lastFoodW = '';
  private lastWaterW = '';
  private readonly lastSlotCls: string[] = ['', '', ''];

  constructor(cb: RrOverlayCallbacks) {
    // --- Top-Left Olive Telemetry Panel + Food/Water Stack ---
    this.leftColumn = document.createElement('div');
    this.leftColumn.className = 'af-top-left-stack';
    this.leftBox = document.createElement('div');
    this.leftBox.className = 'af-olive-box left';
    const lHead = document.createElement('div');
    lHead.className = 'af-olive-head';
    this.leftTitle = document.createElement('span');
    const lToggle = document.createElement('button');
    lToggle.className = 'af-olive-toggle';
    lToggle.textContent = '▲';
    lToggle.onclick = () => {
      const col = this.leftBox.classList.toggle('collapsed');
      lToggle.textContent = col ? '▼' : '▲';
      this.needsStack.classList.toggle('high', col);
    };
    lHead.append(this.leftTitle, lToggle);

    this.leftBody = document.createElement('div');
    this.leftBody.className = 'af-olive-body';
    this.leftBody.style.marginTop = '4px';

    const toolStrip = document.createElement('div');
    toolStrip.className = 'af-row af-hud-tools';
    this.btnDepth = this.mkMiniBtn('Слой дна [O]', () => {
      const on = cb.onToggleDepthMap();
      this.setDepthActive(on);
    });
    this.btnPin = this.mkMiniBtn('📍 Булавка', () => {
      const on = cb.onTogglePinMode();
      this.setPinActive(on);
    });
    this.btnChum = this.mkMiniBtn('🥣 Прикорм [B]', cb.onThrowChum);
    const btnCamp = this.mkMiniBtn('⛺ Лагерь', cb.onOpenCamp);
    toolStrip.append(this.btnDepth, this.btnPin, this.btnChum, btnCamp);

    const leftBodyWrap = document.createElement('div');
    leftBodyWrap.className = 'af-olive-body';
    leftBodyWrap.append(this.leftBody, toolStrip);
    this.leftBox.append(lHead, leftBodyWrap);

    // --- Classic Food & Water Bars (Clickable -> opens Provisions popup!) ---
    this.needsStack = document.createElement('div');
    this.needsStack.className = 'af-needs-stack';
    const { row: foodRow, fill: foodFill } = this.mkNeedBar(
      '🍖',
      '#fef08a',
      'Сытость (Еда) — нажмите, чтобы перекусить или купить еду',
      cb.onOpenProvisions,
    );
    const { row: waterRow, fill: waterFill } = this.mkNeedBar(
      '💧',
      '#7dd3fc',
      'Жажда (Вода) — нажмите, чтобы попить или купить воду',
      cb.onOpenProvisions,
    );
    this.foodFill = foodFill;
    this.waterFill = waterFill;
    this.needsStack.append(foodRow, waterRow);
    this.leftColumn.append(this.leftBox, this.needsStack);

    // --- Top-Right Olive Events & Slots Panel ---
    this.rightBox = document.createElement('div');
    this.rightBox.className = 'af-olive-box right';
    const rHead = document.createElement('div');
    rHead.className = 'af-olive-head';
    const rTitle = document.createElement('span');
    this.rightTitle = rTitle;
    rTitle.textContent = 'События и удочки:';
    const rToggle = document.createElement('button');
    rToggle.className = 'af-olive-toggle';
    rToggle.textContent = '▲';
    rToggle.onclick = () => {
      const col = this.rightBox.classList.toggle('collapsed');
      rToggle.textContent = col ? '▼' : '▲';
    };
    rHead.append(rTitle, rToggle);

    this.rightBody = document.createElement('div');
    this.rightBody.className = 'af-olive-body';
    this.rightBody.style.marginTop = '5px';

    const slotsRow = document.createElement('div');
    slotsRow.className = 'af-slot-tabs';
    slotsRow.style.marginBottom = '5px';
    for (const idx of [0, 1, 2] as const) {
      const b = document.createElement('button');
      b.className = 'af-slot-tab';
      b.onclick = () => cb.onSelectSlot(idx);
      this.slotBtns.push(b);
      slotsRow.appendChild(b);
    }

    this.feedList = document.createElement('div');
    this.feedList.style.cssText =
      'background:rgba(28,32,30,0.82);border:1px solid #3c2815;border-radius:3px;padding:5px;max-height:92px;overflow-y:auto;font-size:10.5px;line-height:1.35;color:#e2e8f0;';
    this.rightBody.append(this.feedList);
    // Slot tabs stay visible even when the events box is collapsed (3 rods are watched at once).
    this.rightBox.append(rHead, slotsRow, this.rightBody);

    // On phones both top boxes start collapsed; the right one shows the latest event in its header.
    if (isTouchUi()) {
      this.leftBox.classList.add('collapsed');
      this.needsStack.classList.add('high');
      this.rightBox.classList.add('collapsed');
      lToggle.textContent = '▼';
      rToggle.textContent = '▼';
    }
  }

  private mkMiniBtn(label: string, fn: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = 'af-btn';
    b.style.cssText = 'padding:2px 6px;font-size:10px;background:rgba(36,48,20,0.82);border-color:#a3be72;';
    b.textContent = label;
    b.onclick = fn;
    return b;
  }

  private mkNeedBar(
    icon: string,
    color: string,
    title: string,
    onClick: () => void,
  ): { row: HTMLElement; fill: HTMLElement } {
    const row = document.createElement('div');
    row.className = 'af-rr-need clickable';
    row.title = title;
    row.onclick = onClick;
    const ic = document.createElement('div');
    ic.className = 'af-rr-need-icon';
    ic.textContent = icon;
    const track = document.createElement('div');
    track.className = 'af-rr-need-track';
    const fill = document.createElement('div');
    fill.className = 'af-rr-need-fill';
    fill.style.background = color;
    track.appendChild(fill);
    row.append(ic, track);
    return { row, fill };
  }

  setDepthActive(active: boolean): void {
    this.btnDepth.style.background = active ? '#0369a1' : 'rgba(36,48,20,0.82)';
  }

  setPinActive(active: boolean): void {
    this.btnPin.style.background = active ? '#b45309' : 'rgba(36,48,20,0.82)';
  }

  setChumActive(active: boolean): void {
    this.btnChum.style.background = active ? '#4d7c0f' : 'rgba(36,48,20,0.82)';
    this.btnChum.style.borderColor = active ? '#fde047' : '#a3be72';
  }

  sync(
    state: GameState,
    catalogs: GameCatalogs,
    baked: BakedBathymetry | null,
    eco: WaterbodyEcosystem | null,
    probeX: number,
    probeY: number,
  ): void {
    const node = findWorldNode(catalogs.region, state.player.currentNodeId);
    const dP = state.weather.pressureDelta6h;
    const trend = dP > 1.5 ? '↗' : dP < -1.5 ? '↘' : '→';
    setTextIfChanged(this.leftTitle, `📍 ${node?.name ?? 'Водоём'} · ${state.player.money} ₽`);

    let depthLine = 'Глубина: —';
    if (baked && eco) {
      const sample = sampleBathymetry(baked, probeX, probeY);
      const echo = getBestEchoSounder(state, catalogs.shop);
      const subRu =
        sample.substrate === 'sand'
          ? 'песок'
          : sample.substrate === 'silt'
            ? 'ил'
            : sample.substrate === 'shell'
              ? 'ракушка'
              : 'галька';
      depthLine = `Гл. <b>${sample.depthMeters.toFixed(2)} м</b> · Дно: <b>${subRu}</b> · Разведка: <b>${getFogRevealPercent(eco.fogMask).toFixed(1)}%</b>${echo ? ' · 📡' : ''}`;
    }

    const leftHtml = `<div>${getWeatherEmoji(state.weather.condition)} ${getWeatherLabelRu(state.weather.condition)} · <b>${state.weather.pressureMmHg.toFixed(0)} мм ${trend}</b> · Ветер ${state.weather.windSpeedMps.toFixed(1)} м/с · Вода ${state.weather.waterTempC.toFixed(0)}°C</div><div style="margin-top:2px;">${depthLine}</div>`;
    if (leftHtml !== this.lastLeftHtml) {
      this.lastLeftHtml = leftHtml;
      this.leftBody.innerHTML = leftHtml;
    }

    const foodW = `${Math.round(state.player.hunger)}%`;
    if (foodW !== this.lastFoodW) { this.lastFoodW = foodW; this.foodFill.style.width = foodW; }
    const waterW = `${Math.round(state.player.thirst)}%`;
    if (waterW !== this.lastWaterW) { this.lastWaterW = waterW; this.waterFill.style.width = waterW; }

    const selGb = getSelectedGroundbait(state);
    setTextIfChanged(this.btnChum, selGb ? `🥣 Прикорм (${selGb.portions})` : touchify('🥣 Прикорм [B]'));
    setTextIfChanged(this.btnDepth, touchify('Слой дна [O]'));
    const pinCount = baked ? state.userPins.filter((p) => p.waterbodyId === baked.waterbodyId).length : 0;
    setTextIfChanged(this.btnPin, pinCount > 0 ? `📍 Булавка (${pinCount})` : '📍 Булавка');
    this.btnPin.title = 'Режим булавки: тап по воде — поставить, тап по булавке — убрать';
    this.btnChum.title = selGb
      ? `Выбрана: ${selGb.name} (${selGb.portions} ш.) — нажмите, чтобы выбрать место на воде`
      : 'Прикормка не выбрана — соберите и выберите в рюкзаке [I]';

    for (const idx of [0, 1, 2] as const) {
      const btn = this.slotBtns[idx];
      const rs = state.rodStates[idx];
      if (!btn) continue;
      const cls = ['af-slot-tab'];
      if (idx === state.activeSlotIndex) cls.push('selected');
      if (rs.phase === 'strike') cls.push('bite');
      if (rs.phase === 'fighting') cls.push('fight');
      const clsStr = cls.join(' ');
      if (clsStr !== this.lastSlotCls[idx]) { this.lastSlotCls[idx] = clsStr; btn.className = clsStr; }
      setTextIfChanged(btn, rs.phase === 'strike' ? `[${idx + 1}] !` : rs.phase === 'fighting' ? `[${idx + 1}] ⚡` : `[${idx + 1}]`);
    }

    const latest = (state.eventFeed[0] ?? '').replace(/<[^>]+>/g, '');
    setTextIfChanged(
      this.rightTitle,
      this.rightBox.classList.contains('collapsed') && latest ? touchify(latest) : 'События и удочки:',
    );

    const feedHtml = state.eventFeed
      .slice(0, 6)
      .map((line, i) => `<div style="${i === 0 ? 'color:#fde68a;font-weight:700;' : ''}">${touchify(line)}</div>`)
      .join('');
    if (feedHtml !== this.lastFeedHtml) {
      this.lastFeedHtml = feedHtml;
      this.feedList.innerHTML = feedHtml;
    }
  }
}
