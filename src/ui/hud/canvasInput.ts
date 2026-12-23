/**
 * Pointer input controller for the fishing canvas (hover water coordinates, casting,
 * click-to-strike, hold-to-reel, groundbait spot throwing, and placing user depth pins).
 */
import type { GameController } from '../../app/gameController';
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

  const getHorizonRatio = (): number => {
    const wbId = ctrl.getActiveWaterbodyId();
    return (wbId ? ctrl.state.waterbodyConfigs[wbId]?.waterHorizonRatio : undefined) ?? WATER_TOP_RATIO;
  };

  const onMove = (e: PointerEvent): void => {
    const r = canvas.getBoundingClientRect();
    const res = screenToWaterNorm(
      e.clientX - r.left,
      e.clientY - r.top,
      r.width,
      r.height,
      getHorizonRatio(),
    );
    onHover({ waterX: res.nx, waterY: res.ny, inWater: res.inWater });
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
    const r = canvas.getBoundingClientRect();
    const res = screenToWaterNorm(
      e.clientX - r.left,
      e.clientY - r.top,
      r.width,
      r.height,
      getHorizonRatio(),
    );
    if (!res.inWater) return;

    if (isChumMode()) {
      onChumSpotClick(res.nx, res.ny);
      onSync();
      return;
    }

    if (isPinMode()) {
      ctrl.addPinAt(res.nx, res.ny);
      onPinPlaced();
      onSync();
      return;
    }

    const activeRs = ctrl.state.rodStates[ctrl.state.activeSlotIndex];
    if (activeRs.phase === 'fighting') {
      pointerDownOnCanvas = true;
      onReelHold(true);
    } else if (activeRs.phase === 'strike' || activeRs.phase === 'nibble') {
      ctrl.strike();
      if (ctrl.state.rodStates[ctrl.state.activeSlotIndex].phase === 'fighting') {
        pointerDownOnCanvas = true;
        onReelHold(true);
      }
      onSync();
    } else {
      ctrl.castAt(res.nx, res.ny);
      onSync();
    }
  };

  const onContextMenu = (e: MouseEvent): void => {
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
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  return () => {
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };
}
