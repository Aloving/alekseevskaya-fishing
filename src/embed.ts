/**
 * Composition Root & Embeddable Host API for Alekseevskaya Fishing.
 * Ready for standalone web play AND direct integration inside lemon-boards 2.5D/3D globe!
 */
import { type ExternalWeatherSync, GameController } from './app/gameController';
import { getFogRevealPercent, sampleBathymetry } from './core/bathymetry';
import { getBestEchoSounder } from './core/inventory';
import type { GameState, StorageAdapter } from './core/types';
import { findWorldNode } from './core/worldMap';
import { loadGameData } from './data/catalogs';
import {
  renderFishingScene,
  screenToWaterNorm,
  type SceneHoverState,
} from './renderer/fishingSceneRenderer';
import { ControlDeckView } from './ui/hud/controlDeckView';
import { bindKeyboardShortcuts } from './ui/hud/keyboardController';
import { ModalRouter } from './ui/hud/modalRouter';
import { TopBarView } from './ui/hud/topBarView';

export interface MountFishingOptions {
  readonly initialNodeId?: string;
  readonly storage?: StorageAdapter;
  readonly externalWeather?: ExternalWeatherSync;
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
  const ctrl = new GameController(catalogs, waterbodies, options);

  let showDepthOverlay = false;
  let pinMode = false;
  let hover: SceneHoverState = { waterX: 0.5, waterY: 0.5, inWater: false };
  let reeling = false;
  let pulling = false;
  let pointerDownOnCanvas = false;
  let lastFrameMs = performance.now();
  let lastSaveMs = performance.now();
  let lastHudSyncMs = 0;
  let rafId = 0;
  let destroyed = false;

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'af-root';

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

  const syncUi = (): void => {
    topBar.sync(ctrl.state, catalogs);
    deck.sync(ctrl.state, catalogs);
    syncNonSpotBanner();
  };

  const modals = new ModalRouter(root, ctrl, syncUi);

  const topBar = new TopBarView({
    onMap: () => modals.openMap(),
    onInventory: () => modals.openInventory(),
    onKeepnet: () => modals.openKeepnet(),
    onCamp: () => modals.openCamp(),
    onShop: () => modals.openShop(),
    onSandbox: () => modals.openSandbox(),
    onToggleMute: () => { ctrl.sound.unlock(); return ctrl.sound.toggleMute(); },
    onExit: options.onExit,
  });

  const deck = new ControlDeckView({
    onSelectSlot: (idx) => { ctrl.selectSlot(idx); syncUi(); },
    onAdjustDepth: (d) => { ctrl.adjustDepth(d); syncUi(); },
    onAdjustDrag: (d) => { ctrl.adjustDrag(d); syncUi(); },
    onStrike: () => { ctrl.strike(); syncUi(); },
    onReelHold: (h) => { reeling = h; },
    onPullHold: (h) => { pulling = h; },
    onDragStep: () => { ctrl.dragStep(); syncUi(); },
    onRetrieve: () => { ctrl.retrieveActive(); syncUi(); },
    onThrowChum: () => { ctrl.throwChum(); syncUi(); },
    onToggleDepthMap: () => { showDepthOverlay = !showDepthOverlay; return showDepthOverlay; },
    onTogglePinMode: () => { pinMode = !pinMode; return pinMode; },
    onSnagRetriever: () => { ctrl.snagAction('retriever'); syncUi(); },
    onSnagBreak: () => { ctrl.snagAction('break'); syncUi(); },
  });

  root.append(topBar.element, stage, deck.element);
  container.appendChild(root);

  function syncNonSpotBanner(): void {
    const node = findWorldNode(catalogs.region, ctrl.state.player.currentNodeId);
    if (!node || node.waterbodyId) {
      nonSpotBanner.style.display = 'none';
      return;
    }
    nonSpotBanner.style.display = 'flex';
    nonSpotBanner.innerHTML = `
      <h2>${node.type === 'cabin' ? '🏡 Мой домик (ул. Набережная)' : '🛒 Магазин «У Михалыча»'}</h2>
      <p>${node.description}</p>
    `;
    const row = document.createElement('div');
    row.className = 'af-row';
    const b1 = document.createElement('button');
    b1.className = 'af-btn primary';
    b1.textContent = node.type === 'cabin' ? 'Открыть домик и печь' : 'Открыть прилавок';
    b1.onclick = () => (node.type === 'cabin' ? modals.openCamp() : modals.openShop());
    const b2 = document.createElement('button');
    b2.className = 'af-btn amber';
    b2.textContent = '🗺️ Выбрать водоём на карте';
    b2.onclick = () => modals.openMap();
    row.append(b1, b2);
    nonSpotBanner.appendChild(row);
  }

  function resizeCanvas(): void {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const onCanvasMove = (e: PointerEvent): void => {
    const rect = canvas.getBoundingClientRect();
    const res = screenToWaterNorm(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    hover = { waterX: res.nx, waterY: res.ny, inWater: res.inWater };
  };

  const onCanvasDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    ctrl.sound.unlock();
    const rect = canvas.getBoundingClientRect();
    const res = screenToWaterNorm(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    if (!res.inWater) return;

    if (pinMode) {
      ctrl.addPinAt(res.nx, res.ny);
      pinMode = false;
      deck.setPinModeActive(false);
      syncUi();
      return;
    }

    const activeRs = ctrl.state.rodStates[ctrl.state.activeSlotIndex];
    if (activeRs.phase === 'fighting') {
      pointerDownOnCanvas = true;
      reeling = true;
    } else if (activeRs.phase === 'strike' || activeRs.phase === 'nibble') {
      ctrl.strike();
      syncUi();
    } else {
      ctrl.castAt(res.nx, res.ny);
      syncUi();
    }
  };

  const onWindowUp = (): void => {
    if (pointerDownOnCanvas) {
      pointerDownOnCanvas = false;
      reeling = false;
    }
  };

  const unbindKeys = bindKeyboardShortcuts({
    onUnlockAudio: () => ctrl.sound.unlock(),
    onCloseModal: () => modals.close(),
    onSelectSlot: (idx) => { ctrl.selectSlot(idx); syncUi(); },
    onStrike: () => { ctrl.strike(); syncUi(); },
    onReelHold: (h) => { reeling = h; },
    onPullHold: (h) => { pulling = h; },
    onRetrieve: () => { ctrl.retrieveActive(); syncUi(); },
    onAdjustDrag: (d) => { ctrl.adjustDrag(d); syncUi(); },
    onAdjustDepth: (d) => { ctrl.adjustDepth(d); syncUi(); },
    onOpenMap: () => modals.openMap(),
    onOpenInventory: () => modals.openInventory(),
    onOpenKeepnet: () => modals.openKeepnet(),
    onThrowChum: () => { ctrl.throwChum(); syncUi(); },
    onOpenCamp: () => modals.openCamp(),
    onToggleDepthMap: () => {
      showDepthOverlay = !showDepthOverlay;
      deck.setDepthMapActive(showDepthOverlay);
    },
  });

  function loop(nowMs: number): void {
    if (destroyed) return;
    const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (!modals.isOpen()) {
      ctrl.stepFrame({ reeling, pulling }, dtSec, nowMs);
    }

    const wbId = ctrl.getActiveWaterbodyId();
    const baked = wbId ? ctrl.getBaked(wbId) : null;
    const wbCfg = wbId ? ctrl.state.waterbodyConfigs[wbId] ?? null : null;
    const eco = wbId ? ctrl.state.ecosystems[wbId] ?? null : null;
    const rect = stage.getBoundingClientRect();
    const ctx = canvas.getContext('2d');

    if (ctx && wbCfg && baked && eco && rect.width > 10 && rect.height > 10) {
      const echo = getBestEchoSounder(ctrl.state, catalogs.shop);
      renderFishingScene({
        ctx,
        width: rect.width,
        height: rect.height,
        nowMs,
        state: ctrl.state,
        waterbody: wbCfg,
        baked,
        eco,
        catalogs,
        showDepthOverlay,
        showsSnags: Boolean(echo?.showsSnags),
        hover,
      });

      const activeRs = ctrl.state.rodStates[ctrl.state.activeSlotIndex];
      const sample = hover.inWater
        ? sampleBathymetry(baked, hover.waterX, hover.waterY)
        : sampleBathymetry(baked, activeRs.castX, activeRs.castY);
      probeFloat.innerHTML = `
        <span>Глубина: <b>${sample.depthMeters.toFixed(2)} м</b></span>
        <span>Дно: <b>${sample.substrate}</b></span>
        <span>Разведка дна: <b>${getFogRevealPercent(eco.fogMask).toFixed(1)}%</b></span>
        ${echo ? `<span style="color:#86efac;">📡 ${echo.name.split(' (')[0]}</span>` : ''}
      `;
    } else {
      probeFloat.textContent = '';
    }

    if (nowMs - lastHudSyncMs > 120) {
      syncUi();
      lastHudSyncMs = nowMs;
    }
    if (nowMs - lastSaveMs > 5000) {
      ctrl.persist();
      lastSaveMs = nowMs;
    }
    rafId = requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resizeCanvas);
  canvas.addEventListener('pointermove', onCanvasMove);
  canvas.addEventListener('pointerdown', onCanvasDown);
  window.addEventListener('pointerup', onWindowUp);

  resizeCanvas();
  syncUi();
  rafId = requestAnimationFrame(loop);

  return {
    getState: () => ctrl.state,
    openMap: () => modals.openMap(),
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      modals.close();
      unbindKeys();
      ctrl.persist();
      window.removeEventListener('resize', resizeCanvas);
      canvas.removeEventListener('pointermove', onCanvasMove);
      canvas.removeEventListener('pointerdown', onCanvasDown);
      window.removeEventListener('pointerup', onWindowUp);
      root.remove();
    },
  };
}
