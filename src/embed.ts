/**
 * Embeddable Host API for Alekseevskaya Fishing.
 * Ready for standalone web play AND direct integration inside lemon-boards 3D/2.5D globe!
 */
import { SoundManager } from './audio/soundManager';
import { bakeBathymetry, getFogRevealPercent, sampleBathymetry } from './core/bathymetry';
import { getNeedsDebuffs } from './core/camping';
import {
  computeRigStrengths,
  countBaitQty,
  createInitialGameState,
  findBaitDef,
  getBestEchoSounder,
  getItemName,
  setSlotDepth,
  setSlotDrag,
} from './core/inventory';
import { createRng } from './core/rng';
import {
  attemptSnagAction,
  castRig,
  dragRetrieveStep,
  getActiveWaterbodyId,
  retrieveToIdle,
  stepFishingTick,
  strikeRig,
  throwGroundbait,
} from './core/simulation';
import type { BakedBathymetry, GameState, StorageAdapter, WeatherCondition } from './core/types';
import { getWeatherEmoji, getWeatherLabelRu } from './core/weather';
import { findWorldNode, formatSimClock, travelToNode } from './core/worldMap';
import { loadGameData } from './data/catalogs';
import {
  renderFishingScene,
  screenToWaterNorm,
  type SceneHoverState,
} from './renderer/fishingSceneRenderer';
import { deserializeGameState, LocalStorageAdapter, serializeGameState } from './storage';
import { openSandboxModal } from './tools/sandbox/sandboxView';
import { openCampingCabinModal } from './ui/campingCabinModal';
import { openInventoryModal } from './ui/inventoryView';
import { openKeepnetModal } from './ui/keepnetModal';
import { openShopModal } from './ui/shopModal';
import { openWorldMapModal } from './ui/worldMapView';

export interface MountFishingOptions {
  readonly initialNodeId?: string;
  readonly storage?: StorageAdapter;
  readonly externalWeather?: {
    readonly condition: WeatherCondition;
    readonly pressureMmHg: number;
    readonly windSpeedMps: number;
    readonly airTempC: number;
  };
  readonly onExit?: () => void;
}

export interface FishingHandle {
  readonly destroy: () => void;
  readonly getState: () => GameState;
  readonly openMap: () => void;
}

export function mountAlekseevskayaFishing(
  container: HTMLElement,
  options: MountFishingOptions = {},
): FishingHandle {
  const { catalogs, waterbodies } = loadGameData();
  const storage = options.storage ?? new LocalStorageAdapter();
  const sound = new SoundManager();

  const savedRaw = storage.load();
  const loadedState = savedRaw ? deserializeGameState(savedRaw) : null;
  const state: GameState =
    loadedState ??
    createInitialGameState(
      catalogs,
      waterbodies,
      20261223,
      options.initialNodeId ?? 'spot_buzuluk_bridge',
    );

  if (options.initialNodeId && findWorldNode(catalogs.region, options.initialNodeId)) {
    state.player.currentNodeId = options.initialNodeId;
  }

  if (options.externalWeather) {
    state.weather.condition = options.externalWeather.condition;
    state.weather.pressureMmHg = options.externalWeather.pressureMmHg;
    state.weather.windSpeedMps = options.externalWeather.windSpeedMps;
    state.weather.airTempC = options.externalWeather.airTempC;
  }

  const rng = createRng(state.seed ^ (state.player.simDay * 7919) ^ (state.player.totalCaughtCount * 17));

  const bakedCache = new Map<string, BakedBathymetry>();
  function getBaked(wbId: string): BakedBathymetry | null {
    const cached = bakedCache.get(wbId);
    if (cached) return cached;
    const cfg = state.waterbodyConfigs[wbId];
    if (!cfg) return null;
    const b = bakeBathymetry(cfg);
    bakedCache.set(wbId, b);
    return b;
  }

  let showDepthOverlay = false;
  let pinMode = false;
  let activeModalCleanup: (() => void) | null = null;
  let hover: SceneHoverState = { waterX: 0.5, waterY: 0.5, inWater: false };
  let reeling = false;
  let pulling = false;
  let pointerDownOnCanvas = false;
  let lastFrameMs = performance.now();
  let lastSaveMs = performance.now();
  let rafId = 0;
  let destroyed = false;

  function persist(): void {
    storage.save(serializeGameState(state));
  }

  function closeActiveModal(): void {
    activeModalCleanup?.();
    activeModalCleanup = null;
    updateHud();
  }

  // --- DOM Construction ---
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'af-root';

  // Top Bar
  const topbar = document.createElement('header');
  topbar.className = 'af-topbar';

  const topLeft = document.createElement('div');
  topLeft.className = 'af-top-group';
  const locBadge = document.createElement('div');
  locBadge.className = 'af-loc-badge';
  const clockPill = document.createElement('div');
  clockPill.className = 'af-pill';
  const weatherPill = document.createElement('div');
  weatherPill.className = 'af-pill';
  const moneyPill = document.createElement('div');
  moneyPill.className = 'af-pill money';

  const hungerWrap = document.createElement('div');
  hungerWrap.className = 'af-need';
  const hungerFill = document.createElement('div');
  hungerFill.className = 'af-need-fill';
  hungerFill.style.background = '#f59e0b';
  hungerWrap.innerHTML = '<span>🍲</span>';
  const hBar = document.createElement('div');
  hBar.className = 'af-need-bar';
  hBar.appendChild(hungerFill);
  hungerWrap.appendChild(hBar);

  const energyWrap = document.createElement('div');
  energyWrap.className = 'af-need';
  const energyFill = document.createElement('div');
  energyFill.className = 'af-need-fill';
  energyFill.style.background = '#22c55e';
  energyWrap.innerHTML = '<span>⚡</span>';
  const eBar = document.createElement('div');
  eBar.className = 'af-need-bar';
  eBar.appendChild(energyFill);
  energyWrap.appendChild(eBar);

  topLeft.append(locBadge, clockPill, weatherPill, moneyPill, hungerWrap, energyWrap);

  const topRight = document.createElement('div');
  topRight.className = 'af-top-group';
  const mkBtn = (label: string, cls = 'af-btn', onClick?: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = label;
    if (onClick) b.onclick = onClick;
    return b;
  };

  const btnMap = mkBtn('🗺️ Карта [M]', 'af-btn amber', () => openMap());
  const btnInv = mkBtn('🎒 Снасти [I]', 'af-btn', () => openInv());
  const btnKeep = mkBtn('🐟 Садок [C]', 'af-btn', () => openKeep());
  const btnCamp = mkBtn('⛺ Лагерь [T]', 'af-btn', () => openCamp());
  const btnShop = mkBtn('🛒 Магазин', 'af-btn', () => openShop());
  const btnSandbox = mkBtn('🧪 Песочница', 'af-btn', () => openSandbox());
  const btnMute = mkBtn('🔊', 'af-btn', () => {
    sound.unlock();
    btnMute.textContent = sound.toggleMute() ? '🔇' : '🔊';
  });
  topRight.append(btnMap, btnInv, btnKeep, btnCamp, btnShop, btnSandbox, btnMute);
  if (options.onExit) {
    topRight.appendChild(mkBtn('↩ К глобусу', 'af-btn', () => options.onExit?.()));
  }
  topbar.append(topLeft, topRight);

  // Stage
  const stage = document.createElement('main');
  stage.className = 'af-stage';
  const canvas = document.createElement('canvas');
  canvas.className = 'af-scene-canvas';
  const probeFloat = document.createElement('div');
  probeFloat.className = 'af-probe-float';
  const nonSpotBanner = document.createElement('div');
  nonSpotBanner.className = 'af-non-spot-banner';
  nonSpotBanner.style.display = 'none';
  stage.append(canvas, probeFloat, nonSpotBanner);

  // Bottom RR 1.6 Deck
  const deck = document.createElement('footer');
  deck.className = 'af-deck';

  // Box 1: 3 Rod Slots + Rig Summary
  const boxSlots = document.createElement('div');
  boxSlots.className = 'af-deck-box';
  const slotTabs = document.createElement('div');
  slotTabs.className = 'af-slot-tabs';
  const slotBtns: HTMLButtonElement[] = [];
  for (const idx of [0, 1, 2] as const) {
    const b = document.createElement('button');
    b.className = 'af-slot-tab';
    b.textContent = `Удочка ${idx + 1}`;
    b.onclick = () => {
      state.activeSlotIndex = idx;
      updateHud();
    };
    slotBtns.push(b);
    slotTabs.appendChild(b);
  }
  const rigInfo = document.createElement('div');
  rigInfo.style.fontSize = '11px';
  rigInfo.style.color = '#cbd5e1';
  const tuneRow = document.createElement('div');
  tuneRow.className = 'af-row';
  const btnDepthDown = mkBtn('Гл−', 'af-btn', () => {
    const s = state.rigSlots[state.activeSlotIndex];
    setSlotDepth(state, state.activeSlotIndex, s.floatDepthMeters - 0.2);
    updateHud();
  });
  const depthPill = document.createElement('span');
  depthPill.style.fontSize = '11px';
  depthPill.style.fontWeight = '700';
  const btnDepthUp = mkBtn('Гл+', 'af-btn', () => {
    const s = state.rigSlots[state.activeSlotIndex];
    setSlotDepth(state, state.activeSlotIndex, s.floatDepthMeters + 0.2);
    updateHud();
  });
  const btnDragDown = mkBtn('Фр−', 'af-btn', () => {
    const s = state.rigSlots[state.activeSlotIndex];
    setSlotDrag(state, state.activeSlotIndex, s.dragLevel - 1);
    updateHud();
  });
  const dragPill = document.createElement('span');
  dragPill.style.fontSize = '11px';
  dragPill.style.fontWeight = '700';
  const btnDragUp = mkBtn('Фр+', 'af-btn', () => {
    const s = state.rigSlots[state.activeSlotIndex];
    setSlotDrag(state, state.activeSlotIndex, s.dragLevel + 1);
    updateHud();
  });
  tuneRow.append(btnDepthDown, depthPill, btnDepthUp, btnDragDown, dragPill, btnDragUp);
  boxSlots.append(slotTabs, rigInfo, tuneRow);

  // Box 2: Dual Load Meters (Бланк / Леска)
  const boxMeters = document.createElement('div');
  boxMeters.className = 'af-deck-box';
  const rodFill = document.createElement('div');
  rodFill.className = 'af-meter-fill';
  const lineFill = document.createElement('div');
  lineFill.className = 'af-meter-fill';
  const meterMeta = document.createElement('div');
  meterMeta.style.fontSize = '11px';
  meterMeta.style.color = '#93a7ba';

  const mkMeter = (label: string, fill: HTMLElement): HTMLElement => {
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
  };
  boxMeters.append(mkMeter('Бланк', rodFill), mkMeter('Леска', lineFill), meterMeta);

  // Box 3: Action Controls (RR 1.6)
  const boxActions = document.createElement('div');
  boxActions.className = 'af-deck-box';
  const actRow1 = document.createElement('div');
  actRow1.className = 'af-row';
  const btnStrike = mkBtn('Подсечь [Space]', 'af-btn primary', () => doStrike());
  const btnReel = mkBtn('Тянуть [G / ЛКМ]', 'af-btn');
  btnReel.onpointerdown = () => { reeling = true; };
  btnReel.onpointerup = () => { reeling = false; };
  btnReel.onpointerleave = () => { reeling = false; };
  const btnPull = mkBtn('Подтяжка [H]', 'af-btn');
  btnPull.onpointerdown = () => { pulling = true; };
  btnPull.onpointerup = () => { pulling = false; };
  btnPull.onpointerleave = () => { pulling = false; };
  const btnDragStep = mkBtn('Протяжка', 'af-btn', () => doDragStep());
  const btnRetrieve = mkBtn('Вымотать [X]', 'af-btn', () => {
    retrieveToIdle(state, state.activeSlotIndex);
    updateHud();
  });
  actRow1.append(btnStrike, btnReel, btnPull, btnDragStep, btnRetrieve);

  const actRow2 = document.createElement('div');
  actRow2.className = 'af-row';
  const btnChum = mkBtn('Прикормить [B]', 'af-btn', () => doThrowChum());
  const btnDepthMap = mkBtn('Слой дна [O]', 'af-btn', () => {
    showDepthOverlay = !showDepthOverlay;
    btnDepthMap.className = showDepthOverlay ? 'af-btn active' : 'af-btn';
  });
  const btnPin = mkBtn('📍 Булавка', 'af-btn', () => {
    pinMode = !pinMode;
    btnPin.className = pinMode ? 'af-btn active' : 'af-btn';
  });
  const btnRetriever = mkBtn('Отцеп', 'af-btn amber', () => doSnagRetriever());
  const btnBreak = mkBtn('Оборвать', 'af-btn danger', () => doSnagBreak());
  actRow2.append(btnChum, btnDepthMap, btnPin, btnRetriever, btnBreak);
  boxActions.append(actRow1, actRow2);

  // Box 4: Event Feed
  const boxFeed = document.createElement('div');
  boxFeed.className = 'af-deck-box';
  const feedEl = document.createElement('div');
  feedEl.className = 'af-feed';
  boxFeed.appendChild(feedEl);

  deck.append(boxSlots, boxMeters, boxActions, boxFeed);
  root.append(topbar, stage, deck);
  container.appendChild(root);

  // --- Actions ---
  function handleEvents(events: ReturnType<typeof stepFishingTick>): void {
    for (const ev of events) {
      if (ev.kind === 'plop') sound.playPlop();
      else if (ev.kind === 'bite_strike') sound.playBell();
      else if (ev.kind === 'caught') sound.playCatch(false);
      else if (ev.kind === 'trophy') sound.playCatch(true);
      else if (ev.kind === 'line_break' || ev.kind === 'rod_break' || ev.kind === 'bite_off') {
        sound.playSnap();
      }
    }
  }

  function doStrike(): void {
    sound.unlock();
    const wbId = getActiveWaterbodyId(state, catalogs);
    if (!wbId) return;
    const baked = getBaked(wbId);
    if (!baked) return;
    const evs = strikeRig(state, state.activeSlotIndex, baked, catalogs, rng);
    handleEvents(evs);
    persist();
    updateHud();
  }

  function doDragStep(): void {
    sound.unlock();
    const wbId = getActiveWaterbodyId(state, catalogs);
    if (!wbId) return;
    const baked = getBaked(wbId);
    if (!baked) return;
    const evs = dragRetrieveStep(state, state.activeSlotIndex, baked, catalogs, rng);
    handleEvents(evs);
    persist();
    updateHud();
  }

  function doSnagRetriever(): void {
    sound.unlock();
    const wbId = getActiveWaterbodyId(state, catalogs);
    if (!wbId) return;
    const baked = getBaked(wbId);
    if (!baked) return;
    handleEvents(attemptSnagAction(state, state.activeSlotIndex, 'retriever', baked, catalogs, rng));
    persist();
    updateHud();
  }

  function doSnagBreak(): void {
    sound.unlock();
    const wbId = getActiveWaterbodyId(state, catalogs);
    if (!wbId) return;
    const baked = getBaked(wbId);
    if (!baked) return;
    handleEvents(attemptSnagAction(state, state.activeSlotIndex, 'break', baked, catalogs, rng));
    persist();
    updateHud();
  }

  function doThrowChum(): void {
    sound.unlock();
    const wbId = getActiveWaterbodyId(state, catalogs);
    if (!wbId) {
      state.eventFeed.unshift('Прикормку можно бросать только на водоёме.');
      updateHud();
      return;
    }
    const gb = state.inventory.find(
      (i) => i.category === 'groundbait' && i.storedIn === 'backpack' && i.quantity > 0,
    );
    if (!gb) {
      state.eventFeed.unshift('Нет прикормки! Купите в магазине «У Михалыча».');
      updateHud();
      return;
    }
    const rs = state.rodStates[state.activeSlotIndex];
    const tx = rs.phase !== 'idle' ? rs.castX : 0.5;
    const ty = rs.phase !== 'idle' ? rs.castY : 0.52;
    throwGroundbait(state, gb.itemId, tx, ty, wbId, catalogs);
    sound.playPlop();
    persist();
    updateHud();
  }

  function openMap(): void {
    closeActiveModal();
    activeModalCleanup = openWorldMapModal({
      root,
      state,
      catalogs,
      onClose: () => { activeModalCleanup = null; },
      onTravel: (nodeId) => {
        activeModalCleanup = null;
        if (nodeId !== state.player.currentNodeId) {
          travelToNode(state, nodeId, catalogs, rng);
          persist();
        }
        updateHud();
        const node = findWorldNode(catalogs.region, nodeId);
        if (node?.type === 'shop') openShop();
        else if (node?.type === 'cabin') openCamp();
      },
    });
  }

  function openInv(): void {
    closeActiveModal();
    activeModalCleanup = openInventoryModal({
      root,
      state,
      catalogs,
      onChange: () => { persist(); updateHud(); },
      onClose: () => { activeModalCleanup = null; },
    });
  }

  function openKeep(): void {
    closeActiveModal();
    activeModalCleanup = openKeepnetModal({
      root,
      state,
      catalogs,
      onChange: () => { persist(); updateHud(); },
      onClose: () => { activeModalCleanup = null; },
    });
  }

  function openCamp(): void {
    closeActiveModal();
    activeModalCleanup = openCampingCabinModal({
      root,
      state,
      catalogs,
      onChange: () => { persist(); updateHud(); },
      onClose: () => { activeModalCleanup = null; },
    });
  }

  function openShop(): void {
    closeActiveModal();
    activeModalCleanup = openShopModal({
      root,
      state,
      catalogs,
      onChange: () => { persist(); updateHud(); },
      onClose: () => { activeModalCleanup = null; },
    });
  }

  function openSandbox(): void {
    closeActiveModal();
    activeModalCleanup = openSandboxModal({
      root,
      state,
      catalogs,
      onApplyWaterbody: (cfg) => {
        bakedCache.delete(cfg.id);
        persist();
      },
      onClose: () => { activeModalCleanup = null; },
    });
  }

  function meterColor(ratio: number): string {
    if (ratio >= 0.8) return '#ef4444';
    if (ratio >= 0.55) return '#f59e0b';
    return '#22c55e';
  }

  function updateHud(): void {
    const node = findWorldNode(catalogs.region, state.player.currentNodeId);
    locBadge.textContent = `📍 ${node?.name ?? state.player.currentNodeId}`;
    clockPill.textContent = `День ${state.player.simDay} · ${formatSimClock(state.player.simHour)}`;
    const pDelta = state.weather.pressureDelta6h;
    const pTrend = pDelta > 1.5 ? '↗' : pDelta < -1.5 ? '↘' : '→';
    weatherPill.textContent = `${getWeatherEmoji(state.weather.condition)} ${getWeatherLabelRu(state.weather.condition)} · ${state.weather.pressureMmHg.toFixed(0)} мм ${pTrend} · ${state.weather.windSpeedMps.toFixed(1)} м/с`;
    moneyPill.textContent = `💰 ${state.player.money} м.`;
    hungerFill.style.width = `${Math.round(state.player.hunger)}%`;
    energyFill.style.width = `${Math.round(state.player.energy)}%`;
    btnCamp.textContent = state.player.currentNodeId === 'home_cabin' ? '🏡 Домик [T]' : '⛺ Лагерь [T]';
    btnKeep.textContent = `🐟 Садок (${state.keepnet.length}) [C]`;

    // Non-fishing node overlay (Cabin / Shop)
    const wbId = node?.waterbodyId ?? null;
    if (!wbId) {
      nonSpotBanner.style.display = 'flex';
      nonSpotBanner.innerHTML = `
        <h2>${node?.type === 'cabin' ? '🏡 Мой домик (ул. Набережная)' : '🛒 Магазин «У Михалыча»'}</h2>
        <p>${node?.description ?? ''}</p>
      `;
      const row = document.createElement('div');
      row.className = 'af-row';
      row.append(
        mkBtn(node?.type === 'cabin' ? 'Открыть домик и печь' : 'Открыть прилавок', 'af-btn primary', () => {
          if (node?.type === 'cabin') openCamp();
          else openShop();
        }),
        mkBtn('🗺️ Выбрать водоём на карте', 'af-btn amber', () => openMap()),
      );
      nonSpotBanner.appendChild(row);
    } else {
      nonSpotBanner.style.display = 'none';
    }

    // Slots
    for (const idx of [0, 1, 2] as const) {
      const btn = slotBtns[idx];
      const rs = state.rodStates[idx];
      if (!btn) continue;
      const cls = ['af-slot-tab'];
      if (idx === state.activeSlotIndex) cls.push('selected');
      if (rs.phase === 'strike') cls.push('bite');
      if (rs.phase === 'fighting') cls.push('fight');
      btn.className = cls.join(' ');
      const stateIcon =
        rs.phase === 'strike'
          ? '!'
          : rs.phase === 'fighting'
            ? '⚡'
            : rs.phase === 'waiting'
              ? '•'
              : rs.phase === 'snagged'
                ? '⚠'
                : '';
      btn.textContent = `[${idx + 1}] ${stateIcon ? stateIcon + ' ' : ''}${
        rs.phase === 'idle' ? 'Пусто' : rs.phase === 'waiting' ? 'Ждём' : rs.phase === 'nibble' ? 'Тычок' : rs.phase === 'strike' ? 'КЛЮЁТ!' : rs.phase === 'fighting' ? 'Тащим!' : 'Зацеп'
      }`;
    }

    const activeSlot = state.rigSlots[state.activeSlotIndex];
    const activeRs = state.rodStates[state.activeSlotIndex];
    const strengths = computeRigStrengths(activeSlot, state.inventory, catalogs.shop);
    const baitName = activeSlot.baitItemId ? getItemName(catalogs.shop, 'bait', activeSlot.baitItemId) : 'нет';
    const baitQty = activeSlot.baitItemId ? countBaitQty(state, activeSlot.baitItemId) : 0;
    const baitDef = activeSlot.baitItemId ? findBaitDef(catalogs.shop, activeSlot.baitItemId) : null;
    const qtyStr = baitDef?.isOrganic ? `×${baitQty}` : '∞';
    rigInfo.textContent = strengths
      ? `${strengths.rigType === 'float' ? 'Поплавок' : strengths.rigType === 'feeder' ? 'Фидер' : 'Спиннинг'} · ${baitName} (${qtyStr})`
      : 'Снасть не собрана — откройте [I]';
    depthPill.textContent = `Гл: ${activeSlot.floatDepthMeters.toFixed(1)} м`;
    dragPill.textContent = `Фр: ${activeSlot.dragLevel}`;

    // Meters
    rodFill.style.width = `${Math.round(activeRs.rodLoadRatio * 100)}%`;
    rodFill.style.background = meterColor(activeRs.rodLoadRatio);
    lineFill.style.width = `${Math.round(activeRs.lineLoadRatio * 100)}%`;
    lineFill.style.background = meterColor(activeRs.lineLoadRatio);
    if (activeRs.phase === 'fighting' && activeRs.hooked) {
      meterMeta.textContent = `Дист.: ${activeRs.hooked.distanceMeters.toFixed(1)} м · Сила: ${Math.round(activeRs.lineLoadRatio * 100)}%`;
    } else if (activeRs.phase === 'snagged') {
      meterMeta.textContent = `Зацеп! Попыток отстрела: ${activeRs.snag?.twitchAttempts ?? 0}/${activeRs.snag?.maxTwitchAttempts ?? 3}`;
    } else {
      const deb = getNeedsDebuffs(state.player.hunger, state.player.energy);
      meterMeta.textContent = deb.active ? '⚠ Усталость / голод' : `Слабое звено: ${strengths?.weakestLink === 'leader' ? 'Поводок' : strengths?.weakestLink === 'line' ? 'Леска' : strengths?.weakestLink === 'rod' ? 'Бланк!' : '—'}`;
    }

    // Buttons visibility/enabled state
    const isSnagged = activeRs.phase === 'snagged';
    btnRetriever.style.display = isSnagged ? '' : 'none';
    btnBreak.style.display = isSnagged ? '' : 'none';
    btnStrike.textContent = isSnagged ? 'Отстрел [Space]' : 'Подсечь [Space]';

    // Feed
    feedEl.innerHTML = state.eventFeed
      .slice(0, 5)
      .map((line) => `<div class="af-feed-line">${line}</div>`)
      .join('');
  }

  function resizeCanvas(): void {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // --- Canvas Interactions ---
  const onCanvasMove = (e: PointerEvent): void => {
    const rect = canvas.getBoundingClientRect();
    const res = screenToWaterNorm(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    hover = { waterX: res.nx, waterY: res.ny, inWater: res.inWater };
  };

  const onCanvasDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    sound.unlock();
    const wbId = getActiveWaterbodyId(state, catalogs);
    if (!wbId) return;
    const baked = getBaked(wbId);
    if (!baked) return;

    const rect = canvas.getBoundingClientRect();
    const res = screenToWaterNorm(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    if (!res.inWater) return;

    if (pinMode) {
      const sample = sampleBathymetry(baked, res.nx, res.ny);
      state.userPins.push({
        id: state.player.nextPinSeq++,
        waterbodyId: wbId,
        x: res.nx,
        y: res.ny,
        label: `${sample.depthMeters.toFixed(1)} м (${sample.substrate})`,
        note: sample.tactileLog,
      });
      pinMode = false;
      btnPin.className = 'af-btn';
      persist();
      updateHud();
      return;
    }

    const activeRs = state.rodStates[state.activeSlotIndex];
    if (activeRs.phase === 'fighting') {
      pointerDownOnCanvas = true;
      reeling = true;
      return;
    }
    if (activeRs.phase === 'strike' || activeRs.phase === 'nibble') {
      doStrike();
      return;
    }
    // Cast to clicked water point!
    handleEvents(castRig(state, state.activeSlotIndex, res.nx, res.ny, baked, catalogs, rng));
    persist();
    updateHud();
  };

  const onWindowUp = (): void => {
    if (pointerDownOnCanvas) {
      pointerDownOnCanvas = false;
      reeling = false;
    }
  };

  // --- Keyboard Shortcuts (RR 1.6) ---
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    sound.unlock();
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      closeActiveModal();
      return;
    }
    if (k === '1') { state.activeSlotIndex = 0; updateHud(); }
    else if (k === '2') { state.activeSlotIndex = 1; updateHud(); }
    else if (k === '3') { state.activeSlotIndex = 2; updateHud(); }
    else if (k === ' ') { e.preventDefault(); doStrike(); }
    else if (k === 'g') { reeling = true; }
    else if (k === 'h') { pulling = true; }
    else if (k === 'x') { retrieveToIdle(state, state.activeSlotIndex); updateHud(); }
    else if (k === 'q') { setSlotDrag(state, state.activeSlotIndex, state.rigSlots[state.activeSlotIndex].dragLevel - 1); updateHud(); }
    else if (k === 'e') { setSlotDrag(state, state.activeSlotIndex, state.rigSlots[state.activeSlotIndex].dragLevel + 1); updateHud(); }
    else if (k === 'r') { setSlotDepth(state, state.activeSlotIndex, state.rigSlots[state.activeSlotIndex].floatDepthMeters + 0.2); updateHud(); }
    else if (k === 'f') { setSlotDepth(state, state.activeSlotIndex, state.rigSlots[state.activeSlotIndex].floatDepthMeters - 0.2); updateHud(); }
    else if (k === 'm') { openMap(); }
    else if (k === 'i') { openInv(); }
    else if (k === 'c') { openKeep(); }
    else if (k === 'b') { doThrowChum(); }
    else if (k === 't') { openCamp(); }
    else if (k === 'o') { showDepthOverlay = !showDepthOverlay; btnDepthMap.className = showDepthOverlay ? 'af-btn active' : 'af-btn'; }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (k === 'g') reeling = false;
    else if (k === 'h') pulling = false;
  };

  // --- Main Loop ---
  let lastHudSyncMs = 0;
  function loop(nowMs: number): void {
    if (destroyed) return;
    const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const wbId = getActiveWaterbodyId(state, catalogs);
    const baked = wbId ? getBaked(wbId) : null;
    const wbCfg = wbId ? state.waterbodyConfigs[wbId] ?? null : null;
    const eco = wbId ? state.ecosystems[wbId] ?? null : null;

    if (!activeModalCleanup) {
      const evs = stepFishingTick(
        state,
        { reeling, pulling },
        dtSec,
        baked,
        catalogs,
        rng,
        { externalWeather: Boolean(options.externalWeather) },
      );
      handleEvents(evs);

      const activeRs = state.rodStates[state.activeSlotIndex];
      if (activeRs.phase === 'fighting' && activeRs.lineLoadRatio > 0.25) {
        sound.playDragClick(activeRs.lineLoadRatio, nowMs);
      }
    }

    const rect = stage.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (ctx && wbCfg && baked && eco && rect.width > 10 && rect.height > 10) {
      const echo = getBestEchoSounder(state, catalogs.shop);
      renderFishingScene({
        ctx,
        width: rect.width,
        height: rect.height,
        nowMs,
        state,
        waterbody: wbCfg,
        baked,
        eco,
        catalogs,
        showDepthOverlay,
        showsSnags: Boolean(echo?.showsSnags),
        hover,
      });

      // Live echo sounder readout pill
      const sample = hover.inWater
        ? sampleBathymetry(baked, hover.waterX, hover.waterY)
        : sampleBathymetry(baked, state.rodStates[state.activeSlotIndex].castX, state.rodStates[state.activeSlotIndex].castY);
      const pct = getFogRevealPercent(eco.fogMask);
      probeFloat.innerHTML = `
        <span>Глубина: <b>${sample.depthMeters.toFixed(2)} м</b></span>
        <span>Дно: <b>${sample.substrate}</b></span>
        <span>Разведка дна: <b>${pct.toFixed(1)}%</b></span>
        ${echo ? `<span style="color:#86efac;">📡 ${echo.name.split(' (')[0]}</span>` : ''}
      `;
    } else {
      probeFloat.textContent = '';
    }

    if (nowMs - lastHudSyncMs > 120) {
      updateHud();
      lastHudSyncMs = nowMs;
    }

    if (nowMs - lastSaveMs > 5000) {
      persist();
      lastSaveMs = nowMs;
    }

    rafId = requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resizeCanvas);
  canvas.addEventListener('pointermove', onCanvasMove);
  canvas.addEventListener('pointerdown', onCanvasDown);
  window.addEventListener('pointerup', onWindowUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  resizeCanvas();
  updateHud();
  rafId = requestAnimationFrame(loop);

  return {
    getState: () => state,
    openMap,
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      closeActiveModal();
      persist();
      window.removeEventListener('resize', resizeCanvas);
      canvas.removeEventListener('pointermove', onCanvasMove);
      canvas.removeEventListener('pointerdown', onCanvasDown);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      root.remove();
    },
  };
}
