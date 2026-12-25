/**
 * Authentic Russian Fishing 1.6 Dark-Wood Bottom Console (Screenshot #1):
 * LCD clock, left reel/rod bezel + 2 slanted olive load meters, compact fight/snag controls,
 * round white porcelain bait dish, 3 carved wooden buttons (Рюкзак / Настройка / Трофеи), & compass.
 */
import {
  computeRigStrengths,
  countBaitQty,
  findBaitDef,
  formatShelfLifeRu,
  getSoonestBaitShelfLifeHours,
} from '../../core/inventory';
import type { GameCatalogs, GameState } from '../../core/types';
import { formatSimClock } from '../../core/worldMap';
import { hydrateArtFrames } from '../../renderer/assetPreloader';
import { renderBaitVisual } from './baitPlateArt';
import { bindHoldButton } from './holdButton';
import { MobileDock, type MobileDockCallbacks } from './mobileDock';
import { setTextIfChanged, touchify } from './touchHints';

export interface ControlDeckCallbacks extends MobileDockCallbacks {
  readonly onStrike: () => void;
  readonly onReelHold: (held: boolean) => void;
  readonly onPullHold: (held: boolean) => void;
  readonly onDragStep: () => void;
  readonly onRetrieve: () => void;
  readonly onSnagRetriever: () => void;
  readonly onSnagBreak: () => void;
  readonly onCycleBait: () => void;
  readonly onOpenBackpack: () => void;
  readonly onOpenTackleTune: () => void;
  readonly onOpenSettings: () => void;
  readonly onOpenTrophies: () => void;
  readonly onOpenMap: () => void;
  readonly onBackToMenu: () => void;
}

function gaugeGradient(ratio: number): string {
  if (ratio >= 0.8) return 'linear-gradient(90deg,#ef4444,#b91c1c)';
  if (ratio >= 0.55) return 'linear-gradient(90deg,#f59e0b,#d97706)';
  return 'linear-gradient(90deg,#a3e635,#65a30d)';
}

export class ControlDeckView {
  readonly element: HTMLElement;
  private readonly clockLcd: HTMLElement;
  private readonly lineFill: HTMLElement;
  private readonly rodFill: HTMLElement;
  private readonly lineLabel: HTMLElement;
  private readonly rodLabel: HTMLElement;
  private readonly baitDish: HTMLButtonElement;
  private readonly baitQty: HTMLElement;
  private readonly btnStrike: HTMLButtonElement;
  private readonly btnReel: HTMLButtonElement;
  private readonly btnPull: HTMLButtonElement;
  private readonly btnRetriever: HTMLButtonElement;
  private readonly btnBreak: HTMLButtonElement;
  private readonly btnExhaust: HTMLButtonElement;
  private readonly btnTrophies: HTMLButtonElement;
  private readonly dock: MobileDock;
  private lastBaitKey = '';

  constructor(cb: ControlDeckCallbacks) {
    this.element = document.createElement('footer');
    this.element.className = 'af-wood-console';

    // Digital LCD Clock perched above left gauges
    this.clockLcd = document.createElement('div');
    this.clockLcd.className = 'af-clock-lcd';
    this.clockLcd.textContent = '05:30';

    // Left: Olive bezel + 2 slanted meters (Top: Reel/Line, Bottom: Rod)
    const gaugesWrap = document.createElement('div');
    gaugesWrap.className = 'af-gauges-wrap';
    const bezel = document.createElement('div');
    bezel.className = 'af-gauges-bezel clickable';
    bezel.title = 'Нажмите для настройки поплавка и скорости катушки';
    bezel.innerHTML = '<span>⚙️</span><span>🎣</span>';
    bezel.onclick = cb.onOpenTackleTune;

    const bars = document.createElement('div');
    bars.className = 'af-slanted-bars';

    const { track: lineTrack, fill: lineFill, label: lineLabel } = this.mkSlantedGauge('Леска / катушка');
    const { track: rodTrack, fill: rodFill, label: rodLabel } = this.mkSlantedGauge('Удилище');
    this.lineFill = lineFill;
    this.rodFill = rodFill;
    this.lineLabel = lineLabel;
    this.rodLabel = rodLabel;
    bars.append(lineTrack, rodTrack);
    gaugesWrap.append(bezel, bars);

    // Center: Compact fight / snag / retrieve controls
    const center = document.createElement('div');
    center.className = 'af-center-controls';
    const row1 = document.createElement('div');
    row1.className = 'af-row';
    row1.style.justifyContent = 'center';

    const mkWood = (txt: string, fn?: () => void, act?: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.className = act ? `af-wood-btn act-${act}` : 'af-wood-btn';
      b.type = 'button';
      b.textContent = txt;
      if (fn) b.onclick = () => { b.blur(); fn(); };
      return b;
    };

    this.btnStrike = mkWood('Подсечь [Space]', cb.onStrike, 'strike');
    this.btnReel = mkWood('Тянуть [G]', undefined, 'reel');
    bindHoldButton(this.btnReel, cb.onReelHold);
    this.btnPull = mkWood('Подтянуть [H]', undefined, 'pull');
    bindHoldButton(this.btnPull, cb.onPullHold);
    row1.append(this.btnStrike, this.btnReel, this.btnPull);

    const row2 = document.createElement('div');
    row2.className = 'af-row';
    row2.style.justifyContent = 'center';
    this.btnRetriever = mkWood('Отцеп', cb.onSnagRetriever, 'retriever');
    this.btnBreak = mkWood('Оборвать', cb.onSnagBreak, 'break');
    this.btnBreak.classList.add('alert');
    this.btnExhaust = mkWood('Вымотать [X]', cb.onRetrieve, 'exhaust');
    row2.append(
      mkWood('Протяжка', cb.onDragStep, 'drag'),
      this.btnExhaust,
      this.btnRetriever,
      this.btnBreak,
    );
    center.append(row1, row2);

    // Right: Round white porcelain bait dish + 3 wooden nav buttons + Compass
    const rightGroup = document.createElement('div');
    rightGroup.className = 'af-bait-dish-wrap';

    const dishBox = document.createElement('div');
    dishBox.className = 'af-dish-box';
    dishBox.style.position = 'relative';
    this.baitDish = document.createElement('button');
    this.baitDish.className = 'af-bait-dish';
    this.baitDish.title = 'Нажмите, чтобы быстро сменить наживку';
    this.baitDish.onclick = cb.onCycleBait;
    this.baitQty = document.createElement('span');
    this.baitQty.className = 'af-bait-qty';
    dishBox.append(this.baitDish, this.baitQty);

    const navCol = document.createElement('div');
    navCol.className = 'af-wood-nav';
    const btnBackpack = mkWood('Рюкзак', cb.onOpenBackpack);
    btnBackpack.classList.add('alert');
    const btnSettings = mkWood('Настройка', cb.onOpenSettings);
    this.btnTrophies = mkWood('Трофеи', cb.onOpenTrophies);
    navCol.append(btnBackpack, btnSettings, this.btnTrophies);

    const compassStack = document.createElement('div');
    compassStack.className = 'af-compass-stack';

    const compassBtn = document.createElement('button');
    compassBtn.type = 'button';
    compassBtn.className = 'af-compass-btn';
    compassBtn.title = 'Карта станицы Алексеевской [M]';
    compassBtn.setAttribute('aria-label', 'Карта станицы Алексеевской');
    compassBtn.textContent = '🧭';
    compassBtn.onclick = () => {
      compassBtn.blur();
      cb.onOpenMap();
    };

    const menuBtn = mkWood('Меню', cb.onBackToMenu);
    menuBtn.classList.add('af-menu-btn');
    menuBtn.title = 'Вернуться в главное меню';
    menuBtn.setAttribute('aria-label', 'Вернуться в главное меню');

    compassStack.append(compassBtn, menuBtn);

    this.dock = new MobileDock(cb);
    rightGroup.append(dishBox, navCol, compassStack, this.dock.element);
    this.element.append(this.clockLcd, gaugesWrap, center, rightGroup);
  }

  private mkSlantedGauge(text: string): { track: HTMLElement; fill: HTMLElement; label: HTMLElement } {
    const track = document.createElement('div');
    track.className = 'af-slanted-track';
    const fill = document.createElement('div');
    fill.className = 'af-slanted-fill';
    const label = document.createElement('span');
    label.className = 'af-slanted-label';
    label.textContent = text;
    track.append(fill, label);
    return { track, fill, label };
  }

  sync(
    state: GameState,
    catalogs: GameCatalogs,
    holds?: { readonly reeling: boolean; readonly pulling: boolean },
  ): void {
    this.clockLcd.textContent = formatSimClock(state.player.simHour);

    const slot = state.rigSlots[state.activeSlotIndex];
    const rs = state.rodStates[state.activeSlotIndex];

    this.btnReel.style.borderColor = holds?.reeling ? '#fde047' : '';
    this.btnReel.style.filter = holds?.reeling ? 'brightness(1.25)' : '';
    this.btnPull.style.borderColor = holds?.pulling ? '#fde047' : '';
    this.btnPull.style.filter = holds?.pulling ? 'brightness(1.25)' : '';

    this.lineFill.style.width = `${Math.round(rs.lineLoadRatio * 100)}%`;
    this.lineFill.style.background = gaugeGradient(rs.lineLoadRatio);
    this.rodFill.style.width = `${Math.round(rs.rodLoadRatio * 100)}%`;
    this.rodFill.style.background = gaugeGradient(rs.rodLoadRatio);

    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    this.lineLabel.textContent =
      rs.phase === 'fighting' && rs.hooked
        ? rs.hooked.isJunk
          ? `Леска · ${rs.hooked.distanceMeters.toFixed(1)} м · Тяжёлый мусор [X=отцепить]`
          : `Леска · ${rs.hooked.distanceMeters.toFixed(1)} м (Фр ${slot.dragLevel})`
        : `Леска / Фрикцион ${slot.dragLevel}`;
    this.rodLabel.textContent =
      strengths?.rigType === 'feeder'
        ? 'Удилище · Донка (со дна 🔔)'
        : strengths?.rigType === 'spin'
          ? 'Удилище · Спиннинг'
          : `Удилище · Спуск ${slot.floatDepthMeters.toFixed(1)} м`;

    this.element.dataset['phase'] = rs.phase;
    const isSnagged = rs.phase === 'snagged';
    this.btnRetriever.style.display = isSnagged ? '' : 'none';
    this.btnBreak.style.display = isSnagged ? '' : 'none';
    setTextIfChanged(
      this.btnStrike,
      touchify(isSnagged ? 'Отстрел [Space]' : rs.phase === 'strike' ? 'ПОДСЕКАЙ! [Space]' : 'Подсечь [Space]'),
    );
    setTextIfChanged(this.btnReel, touchify('Тянуть [G]'));
    setTextIfChanged(this.btnPull, touchify('Подтянуть [H]'));
    setTextIfChanged(this.btnExhaust, touchify('Вымотать [X]'));

    this.btnTrophies.textContent = `Трофеи (${state.keepnet.length})`;
    this.dock.setTrophies(state.keepnet.length);

    // Update porcelain bait dish artwork only when bait changes
    const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
    const shelfHours = slot.baitItemId ? getSoonestBaitShelfLifeHours(state, slot.baitItemId, catalogs.shop) : null;
    const baitKey = `${slot.baitItemId ?? 'none'}|${baitDef?.image ?? ''}`;
    if (baitKey !== this.lastBaitKey) {
      this.lastBaitKey = baitKey;
      this.baitDish.innerHTML = renderBaitVisual(baitDef, 'dish');
      hydrateArtFrames(this.baitDish);
    }
    this.baitDish.title = baitDef
      ? `Наживка: ${baitDef.name}${shelfHours !== null ? ` · Годен: ${formatShelfLifeRu(shelfHours)}` : ''} (клик — сменить)`
      : 'Нет наживки (клик — выбрать)';
    const qty = slot.baitItemId ? countBaitQty(state, slot.baitItemId) : 0;
    this.baitQty.textContent = !baitDef
      ? '—'
      : baitDef.isOrganic
        ? shelfHours !== null && qty > 0
          ? `×${qty}·${formatShelfLifeRu(shelfHours)}`
          : `×${qty}`
        : '∞';
    this.baitQty.style.color = shelfHours !== null && shelfHours <= 4 && qty > 0 ? '#fde047' : '';
  }
}
