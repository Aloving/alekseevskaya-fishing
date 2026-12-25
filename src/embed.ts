/**
 * Composition Root & Embeddable Host API for Alekseevskaya Fishing (RR 1.6 Classic Cabinet).
 * Hosts 3 primary screens inside the framed 4:3 viewport:
 *   Main Menu (Screenshot #2) <-> Base/Club (Screenshot #3) <-> Fishing Scene (Screenshot #1)
 */
import { type ExternalWeatherSync, GameController } from './app/gameController';
import { createGameUiFacade, type GameUiFacade } from './app/gameUiFacade';
import { createMultiplayerWiring } from './app/mountMultiplayerWiring';
import { getBestEchoSounder } from './core/inventory';
import type { GameState, StorageAdapter } from './core/types';
import { loadGameData } from './data/catalogs';
import { preloadMenuWarmup, preloadWaterbodyContext } from './renderer/assetPreloader';
import { renderFishingScene, type SceneHoverState } from './renderer/fishingSceneRenderer';
import { SessionManager } from './session/sessionManager';
import { UpdatesClient } from './session/updatesClient';
import { bindFishingCanvasInput } from './ui/hud/canvasInput';
import { ChumOverlayController } from './ui/hud/chumBanner';
import { ControlDeckView } from './ui/hud/controlDeckView';
import { bindKeyboardShortcuts, HoldInputState } from './ui/hud/keyboardController';
import { LocationLoaderOverlay } from './ui/hud/locationLoaderOverlay';
import { ModalRouter } from './ui/hud/modalRouter';
import { OnboardingCoachBanner } from './ui/hud/onboardingCoach';
import { RrHudOverlay } from './ui/hud/rrHudOverlay';
import { BaseClubScreen } from './ui/screens/baseClubScreen';
import { MainMenuScreen } from './ui/screens/mainMenuScreen';

export type ScreenMode = 'menu' | 'base' | 'fishing';

export interface MountFishingOptions {
  readonly initialNodeId?: string;
  readonly startScreen?: ScreenMode;
  readonly storage?: StorageAdapter;
  readonly apiBaseUrl?: string;
  readonly externalWeather?: ExternalWeatherSync;
  readonly onExit?: () => void;
}

export interface FishingHandle {
  readonly destroy: () => void;
  readonly getState: () => GameState;
  readonly openMap: () => void;
  readonly ui: GameUiFacade;
}

export function mountAlekseevskayaFishing(
  container: HTMLElement,
  options: MountFishingOptions = {},
): FishingHandle {
  const { catalogs, waterbodies } = loadGameData();
  let screen: ScreenMode = options.startScreen ?? (options.initialNodeId ? 'fishing' : 'menu');
  let fullscreen = false;
  let showDepthOverlay = false;
  let pinMode = false;
  let hover: SceneHoverState = { waterX: 0.5, waterY: 0.5, inWater: false };
  const holds = new HoldInputState();
  let lastFrameMs = performance.now();
  let lastSaveMs = performance.now();
  let lastHudSyncMs = 0;
  let rafId = 0;
  let destroyed = false;

  const session = new SessionManager({ apiBaseUrl: options.apiBaseUrl });
  const updates = new UpdatesClient({ apiBaseUrl: options.apiBaseUrl });
  const ctrl = new GameController(catalogs, waterbodies, {
    ...options,
    storage: options.storage ?? session.storage,
    onPersist: (st, immediate) => session.notifySaved(st, { immediate }),
    onCatch: (fish, gear) => { holds.resetAll(); void session.economy.registerCatch(ctrl.state, fish).then(() => syncUi()); modals.openCatchPopup(fish, gear); },
    onEvents: (evs, wbId) => { mp.reportGameEvents(evs, wbId); const j = evs.find((e) => e.kind === 'junk_caught')?.junk; if (j) { holds.resetAll(); modals.openJunkPopup(j); } },
  });

  // Outer framed 4:3 cabinet shell & fishing canvas stage
  container.innerHTML = '';
  const shell = Object.assign(document.createElement('div'), { className: 'af-shell' });
  const frame = Object.assign(document.createElement('div'), { className: 'af-frame' });
  const stage = Object.assign(document.createElement('main'), { className: 'af-stage' });
  const canvas = Object.assign(document.createElement('canvas'), { className: 'af-scene-canvas' });
  stage.appendChild(canvas); shell.appendChild(frame); container.appendChild(shell);

  const cancelPointerModes = (): void => { if (pinMode) { pinMode = false; hudOverlay.setPinActive(false); } chumOverlay.cancel(); };
  const setScreen = (next: ScreenMode): void => {
    screen = next; holds.resetAll(); cancelPointerModes();
    menuScreen.setVisible(next === 'menu'); baseScreen.setVisible(next === 'base');
    stage.style.display = next === 'fishing' ? 'block' : 'none';
    deck.element.style.display = next === 'fishing' ? 'flex' : 'none';
    if (next === 'fishing') resizeCanvas();
    syncUi();
  };
  const syncUi = (): void => {
    const sess = session.getSnapshot(ctrl.state);
    const mpSnap = mp.client.getSnapshot();
    menuScreen.sync(ctrl.state, sess, mpSnap.onlinePlayers.length);
    baseScreen.sync(ctrl.state, mpSnap.onlinePlayers);
    mp.pushPresence(screen);
    if (screen !== 'fishing') return;
    chumOverlay.sync(ctrl);
    const wbId = ctrl.getActiveWaterbodyId();
    const baked = wbId ? ctrl.getBaked(wbId) : null;
    const eco = wbId ? ctrl.state.ecosystems[wbId] ?? null : null;
    const activeRs = ctrl.state.rodStates[ctrl.state.activeSlotIndex];
    hudOverlay.sync(ctrl.state, catalogs, baked, eco, hover.inWater ? hover.waterX : activeRs.castX, hover.inWater ? hover.waterY : activeRs.castY);
    deck.sync(ctrl.state, catalogs, holds); coachBanner.sync(ctrl.state);
  };

  const modals = new ModalRouter(frame, ctrl, {
    economy: session.economy, updates, getAuthToken: () => session.getAuthToken(), onSync: syncUi, onNavigateScreen: setScreen,
    onTravelToSpot: (nodeId) => enterFishing(nodeId),
    getSettings: () => ({ fullscreen, muted: ctrl.sound.isMuted(), showDepthOverlay }),
    onToggleFullscreen: () => { fullscreen = !fullscreen; shell.classList.toggle('fullscreen', fullscreen); resizeCanvas(); return fullscreen; },
    onToggleDepthOverlay: () => { showDepthOverlay = !showDepthOverlay; hudOverlay.setDepthActive(showDepthOverlay); return showDepthOverlay; },
    getSessionSnapshot: () => session.getSnapshot(ctrl.state),
    onRenamePlayer: async (name) => { const res = await session.renamePlayer(ctrl.state, name); mp.pushPresence(screen, true); syncUi(); return res; },
    onRegister: async (u, p) => { const res = await session.register(ctrl.state, u, p); if (res.ok) mp.pushPresence(screen, true); syncUi(); return res; },
    onLogin: async (u, p) => { const res = await session.login(u, p, (r) => ctrl.hydrateState(r)); if (res.ok) mp.pushPresence(screen, true); syncUi(); return res; },
    onLogout: async () => { await session.logout(); mp.pushPresence(screen, true); syncUi(); },
    onDeclineSavePrompt: () => session.declineSavePrompt(),
    onReleaseFish: (fish) => mp.reportRelease(fish),
    onForceSync: async () => { ctrl.persist(true); const ok = await session.syncNow(ctrl.state); syncUi(); return ok; },
    apiBaseUrl: options.apiBaseUrl,
  });
  const mp = createMultiplayerWiring({
    apiBaseUrl: options.apiBaseUrl, ctrl, session, getScreen: () => screen,
    onPromptRegister: (reason) => modals.openPlayerMenu(reason),
    onPresenceChange: (s) => { menuScreen.sync(ctrl.state, session.getSnapshot(ctrl.state), s.onlinePlayers.length); baseScreen.sync(ctrl.state, s.onlinePlayers); },
  });

  const toggleChumMode = (): void => {
    chumOverlay.toggle(ctrl, () => modals.openInventory({ focusGroundbait: true }), () => {
      pinMode = false; hudOverlay.setPinActive(false);
    });
    syncUi();
  };

  const hudOverlay = new RrHudOverlay({
    onSelectSlot: (idx) => { ctrl.selectSlot(idx); syncUi(); },
    onToggleDepthMap: () => { showDepthOverlay = !showDepthOverlay; return showDepthOverlay; },
    onTogglePinMode: () => { pinMode = !pinMode; if (pinMode) chumOverlay.cancel(); return pinMode; },
    onThrowChum: toggleChumMode,
    onOpenCamp: () => modals.openCamp(),
    onOpenProvisions: () => modals.openProvisions(),
  });
  const chumOverlay = new ChumOverlayController((active) => hudOverlay.setChumActive(active));
  const coachBanner = new OnboardingCoachBanner();
  stage.append(hudOverlay.leftColumn, hudOverlay.rightBox, mp.panel.element, mp.panel.mobileToggleBtn, chumOverlay.element, coachBanner.element);

  const deck = new ControlDeckView({
    onStrike: () => { ctrl.strike(); syncUi(); }, onRetrieve: () => { ctrl.retrieveActive(); syncUi(); },
    onReelHold: (h) => { holds.setReel('btn', h); syncUi(); }, onPullHold: (h) => { holds.setPull('btn', h); syncUi(); },
    onDragStep: () => { ctrl.dragStep(); syncUi(); }, onCycleBait: () => { ctrl.cycleActiveBait(); syncUi(); },
    onSnagRetriever: () => { ctrl.snagAction('retriever'); syncUi(); }, onSnagBreak: () => { ctrl.snagAction('break'); syncUi(); },
    onOpenBackpack: () => modals.openInventory(), onOpenTackleTune: () => modals.openTackleTune(),
    onOpenSettings: () => modals.openSettings(), onOpenTrophies: () => modals.openKeepnet(),
    onOpenMap: () => modals.openMap(), onBackToMenu: () => setScreen('menu'),
    onThrowChum: toggleChumMode, onOpenNetwork: () => mp.panel.mobileToggleBtn.click(),
  });

  const locLoader = new LocationLoaderOverlay();
  const enterFishing = (nodeId?: string): void => {
    const targetId = nodeId ?? (ctrl.getActiveWaterbodyId() ? ctrl.state.player.currentNodeId : 'spot_chiganak');
    const node = catalogs.region.nodes.find((n) => n.id === targetId);
    const wb = node?.waterbodyId ? ctrl.state.waterbodyConfigs[node.waterbodyId] : undefined;
    void locLoader.transitionTo({
      label: node?.name ?? 'Переход на водоём', backdropSrc: wb?.backgroundImage,
      onCommit: () => {
        if (targetId !== ctrl.state.player.currentNodeId) ctrl.travel(targetId);
        setScreen('fishing'); drawSceneFrame(performance.now());
        if (wb) preloadWaterbodyContext({ state: ctrl.state, catalogs, waterbodyId: wb.id });
      },
    });
  };

  const menuScreen = new MainMenuScreen({
    onOpenMap: () => modals.openMap(), onOpenBase: () => setScreen('base'), onOpenTrophies: () => modals.openKeepnet(),
    onOpenBackpack: () => modals.openInventory(), onOpenSandbox: () => modals.openSandbox(), onOpenUpdates: () => modals.openUpdates(),
    onOpenSettings: () => modals.openSettings(), onOpenPlayerMenu: () => modals.openPlayerMenu(),
    onSaveGame: () => { ctrl.persist(true); void session.syncNow(ctrl.state); if (!session.getSnapshot(ctrl.state).isRegistered) modals.openSavePrompt(); },
    onContinueFishing: () => enterFishing(), onExit: options.onExit,
  });
  const unsubUpdates = updates.subscribe((snap) => menuScreen.syncUpdates(snap));

  const baseScreen = new BaseClubScreen(() => ctrl.state, catalogs, {
    economy: session.economy, onOpenShop: () => modals.openShop(), onOpenKeepnet: () => modals.openKeepnet(),
    onOpenLeaderboard: () => modals.openLeaderboard(), onOpenMap: () => modals.openMap(),
    onOpenCabin: () => { ctrl.state.player.currentNodeId = 'home_cabin'; modals.openCamp(); },
    onGoFish: () => enterFishing(), onBackToMenu: () => setScreen('menu'),
    onStateMutated: () => { ctrl.persist(); syncUi(); },
  });

  frame.append(stage, deck.element, menuScreen.element, baseScreen.element, locLoader.element);

  const drawSceneFrame = (nowMs: number): void => {
    const wbId = ctrl.getActiveWaterbodyId();
    const baked = wbId ? ctrl.getBaked(wbId) : null;
    const wbCfg = wbId ? ctrl.state.waterbodyConfigs[wbId] ?? null : null;
    const eco = wbId ? ctrl.state.ecosystems[wbId] ?? null : null;
    const rect = stage.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx || !wbCfg || !baked || !eco || rect.width <= 10 || rect.height <= 10) return;
    const echo = getBestEchoSounder(ctrl.state, catalogs.shop);
    const selGb = chumOverlay.isTargeting() ? ctrl.getSelectedGroundbait() : null;
    renderFishingScene({
      ctx, width: rect.width, height: rect.height, nowMs, state: ctrl.state, waterbody: wbCfg, baked, eco, catalogs,
      showDepthOverlay, showsSnags: Boolean(echo?.showsSnags), hover,
      chumPreview: selGb ? { radiusNorm: selGb.radiusNorm, name: selGb.name } : null,
    });
  };

  function resizeCanvas(): void {
    const rect = stage.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const nextW = Math.max(1, Math.round(rect.width * dpr)), nextH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width === nextW && canvas.height === nextH) return;
    canvas.width = nextW; canvas.height = nextH;
    canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (screen === 'fishing') drawSceneFrame(performance.now());
  }

  const unbindCanvas = bindFishingCanvasInput({
    canvas, ctrl, isFishingActive: () => screen === 'fishing',
    isPinMode: () => pinMode, isChumMode: () => chumOverlay.isTargeting(),
    onPinPlaced: () => { pinMode = false; hudOverlay.setPinActive(false); },
    onChumSpotClick: (nx, ny) => { chumOverlay.throwAt(ctrl, nx, ny); },
    onCancelModes: cancelPointerModes,
    onHover: (h) => { hover = h; },
    onReelHold: (held) => { holds.setReel('canvas', held); syncUi(); },
    onSync: syncUi,
  });

  const unbindKeys = bindKeyboardShortcuts({
    isModalOpen: () => modals.isOpen(), onUnlockAudio: () => ctrl.sound.unlock(),
    onCloseModal: () => { if (modals.isOpen()) modals.close(); else cancelPointerModes(); },
    onConfirmCatchPopup: () => modals.confirmCatchPopup(), onSelectSlot: (idx) => { ctrl.selectSlot(idx); syncUi(); },
    onStrike: () => { if (screen === 'fishing') { ctrl.strike(); syncUi(); } },
    onReelHold: (h) => { holds.setReel('key', h); syncUi(); }, onPullHold: (h) => { holds.setPull('key', h); syncUi(); },
    onResetHolds: () => { holds.resetAll(); syncUi(); }, onRetrieve: () => { ctrl.retrieveActive(); syncUi(); },
    onAdjustDrag: (d) => { ctrl.adjustDrag(d); syncUi(); }, onAdjustDepth: (d) => { ctrl.adjustDepth(d); syncUi(); },
    onOpenMap: () => modals.openMap(), onOpenInventory: () => modals.openInventory(), onOpenKeepnet: () => modals.openKeepnet(),
    onThrowChum: () => { if (screen === 'fishing') toggleChumMode(); }, onOpenCamp: () => modals.openCamp(),
    onToggleDepthMap: () => { showDepthOverlay = !showDepthOverlay; hudOverlay.setDepthActive(showDepthOverlay); },
  });

  function loop(nowMs: number): void {
    if (destroyed) return;
    const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const modalOpen = modals.isOpen();
    if (screen === 'fishing' && !modalOpen && !locLoader.isBusy()) {
      ctrl.stepFrame({ reeling: holds.reeling, pulling: holds.pulling }, dtSec, nowMs);
    }

    if (screen === 'fishing' && !modalOpen) {
      drawSceneFrame(nowMs);
    }

    if (!modalOpen && nowMs - lastHudSyncMs > 120) { syncUi(); lastHudSyncMs = nowMs; }
    if (nowMs - lastSaveMs > 5000) { ctrl.persist(); lastSaveMs = nowMs; }
    rafId = requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resizeCanvas);
  const stageResizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeCanvas) : null;
  stageResizeObs?.observe(stage);
  const ui = createGameUiFacade({
    ctrl, session, modals, mp, setScreen, syncUi,
    getDepthOverlay: () => showDepthOverlay,
    setDepthOverlay: (on) => { showDepthOverlay = on; hudOverlay.setDepthActive(on); },
  });
  if (screen === 'fishing') enterFishing(); else { setScreen(screen); preloadMenuWarmup({ state: ctrl.state, catalogs }); }
  mp.start();
  void updates.refresh();
  void session.bootstrap(ctrl.state, { onRemoteHydrate: (r) => { ctrl.hydrateState(r); syncUi(); }, onStatusChange: () => syncUi() });
  rafId = requestAnimationFrame(loop);

  return {
    getState: () => ctrl.state, openMap: () => modals.openMap(), ui,
    destroy: () => {
      destroyed = true; cancelAnimationFrame(rafId); unsubUpdates();
      modals.close(); locLoader.destroy(); chumOverlay.destroy(); coachBanner.destroy(); mp.destroy(); unbindKeys(); unbindCanvas();
      ctrl.persist(true); session.destroy(ctrl.state); stageResizeObs?.disconnect(); window.removeEventListener('resize', resizeCanvas); shell.remove();
    },
  };
}
