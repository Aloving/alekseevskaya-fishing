/**
 * Pointer input controller for the fishing canvas (hover water coordinates, casting,
 * click-to-strike, hold-to-reel, groundbait spot throwing, and placing / removing user depth pins).
 */
import type { GameController } from '../../app/gameController';
import { removePinNear } from '../../core/pins';
import { DEFAULT_PHOTO_DIMS, isScreenPointInWater } from '../../core/shoreline';
import { getLoadedBackdrop } from '../../renderer/backdropLoader';
import {
  WATER_TOP_RATIO,
  screenToWaterNorm,
  type SceneHoverState,
} from '../../renderer/fishingSceneRenderer';

export function bindFishingCanvasInput(params: {
  canvas: HTMLCanvasElement;
  ctrl: GameController;
  isFishingActive: () => boolean;
  isPinMode: () => boolean;
  isChumMode: () => boolean;
  onPinPlaced: () => void;
  onChumSpotClick: (nx: number, ny: number) => void;
  onCancelModes: () => void;
  onHover: (hover: SceneHoverState) => void;
  onReelHold: (held: boolean) => void;
  onSync: () => void;
}): () => void {
  const {
    canvas,
    ctrl,
    isFishingActive,
    isPinMode,
    isChumMode,
    onPinPlaced,
    onChumSpotClick,
    onCancelModes,
    onHover,
    onReelHold,
    onSync,
  } = params;
  let pointerDownOnCanvas = false;
  let suppressedCastPt: { x: number; y: number } | null = null;
  let cachedRect: DOMRect | null = null;
  const clearHover = (waterX = 0.5, waterY = 0.5): void => {
    onHover({ waterX, waterY, inWater: false });
  };
  const invalidateRect = (): void => { cachedRect = null; };
  const rectObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(invalidateRect) : null;
  rectObs?.observe(canvas);
  window.addEventListener('resize', invalidateRect);
  window.addEventListener('scroll', invalidateRect, true);

  const samplePointer = (e: PointerEvent, forceRect = false): { nx: number; ny: number; inWater: boolean } => {
    const r = !forceRect && cachedRect && cachedRect.width > 0 ? cachedRect : (cachedRect = canvas.getBoundingClientRect());
    const lx = e.clientX - r.left;
    const ly = e.clientY - r.top;
    const wbId = ctrl.getActiveWaterbodyId();
    const wb = wbId ? ctrl.state.waterbodyConfigs[wbId] : undefined;
    const horizonRatio = wb?.waterHorizonRatio ?? WATER_TOP_RATIO;
    const res = screenToWaterNorm(lx, ly, r.width, r.height, horizonRatio);
    if (!wb) return res;
    const img = getLoadedBackdrop(wb.backgroundImage);
    const dims = img ? { width: img.naturalWidth, height: img.naturalHeight } : DEFAULT_PHOTO_DIMS;
    const inWater = isScreenPointInWater(lx, ly, r.width, r.height, wb, dims, horizonRatio);
    return { nx: res.nx, ny: res.ny, inWater };
  };

  const onMove = (e: PointerEvent): void => {
    // Touch screens have no hover cursor — ignore touch pointermove so no cast circle lingers after tapping
    if (e.pointerType === 'touch') return;
    if (suppressedCastPt) {
      if (Math.hypot(e.clientX - suppressedCastPt.x, e.clientY - suppressedCastPt.y) < 12) return;
      suppressedCastPt = null;
    }
    const res = samplePointer(e);
    canvas.style.cursor = res.inWater ? 'crosshair' : 'default';
    onHover({ waterX: res.nx, waterY: res.ny, inWater: res.inWater, movedAtMs: performance.now() });
  };

  const onLeave = (): void => {
    suppressedCastPt = null;
    canvas.style.cursor = 'default';
    clearHover();
  };

  const onDown = (e: PointerEvent): void => {
    if (!isFishingActive()) return;
    if (e.button === 2 && (isChumMode() || isPinMode())) {
      onCancelModes();
      onSync();
      return;
    }
    if (e.button !== 0) return;
    ctrl.sound.unlock();
    const res = samplePointer(e, true);

    const activeRs = ctrl.state.rodStates[ctrl.state.activeSlotIndex];
    if (activeRs.phase === 'fighting') {
      pointerDownOnCanvas = true;
      onReelHold(true);
      return;
    }
    if (activeRs.phase === 'strike' || activeRs.phase === 'nibble') {
      if (isChumMode() || isPinMode()) onCancelModes();
      clearHover(res.nx, res.ny);
      ctrl.strike();
      if (ctrl.state.rodStates[ctrl.state.activeSlotIndex].phase === 'fighting') {
        pointerDownOnCanvas = true;
        onReelHold(true);
      }
      onSync();
      return;
    }

    if (!res.inWater) {
      clearHover(res.nx, res.ny);
      return;
    }

    if (isChumMode()) {
      clearHover(res.nx, res.ny);
      onChumSpotClick(res.nx, res.ny);
      onSync();
      return;
    }

    if (isPinMode()) {
      // Tapping an existing pin removes it; tapping empty water places a new one.
      clearHover(res.nx, res.ny);
      const wbId = ctrl.getActiveWaterbodyId();
      const removed = wbId ? removePinNear(ctrl.state.userPins, wbId, res.nx, res.ny) : null;
      if (removed) {
        ctrl.state.eventFeed.unshift(`📍 Булавка «${removed.label}» убрана.`);
        ctrl.persist();
      } else {
        ctrl.addPinAt(res.nx, res.ny);
      }
      onPinPlaced();
      onSync();
      return;
    }

    // Clear aiming circle immediately on cast and suppress micro-jitter until mouse moves away
    suppressedCastPt = { x: e.clientX, y: e.clientY };
    clearHover(res.nx, res.ny);
    ctrl.castAt(res.nx, res.ny);
    onSync();
  };

  const onContextMenu = (e: MouseEvent): void => {
    if (pointerDownOnCanvas) {
      e.preventDefault();
      return;
    }
    if (isChumMode() || isPinMode()) {
      e.preventDefault();
      onCancelModes();
      onSync();
    }
  };

  const onUp = (): void => {
    if (pointerDownOnCanvas) {
      pointerDownOnCanvas = false;
      onReelHold(false);
    }
  };

  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  return () => {
    rectObs?.disconnect();
    window.removeEventListener('resize', invalidateRect);
    window.removeEventListener('scroll', invalidateRect, true);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };
}
