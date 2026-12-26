/**
 * Client-side visual animation state for smooth rod whip, parabolic cast flight,
 * retrieve pullback, and landing splash rings (purely visual; zero core side-effects).
 */
import { clamp, lerp } from '../core/rng';
import type { RodRuntimeState } from '../core/types';

interface SlotVisualState {
  initialized: boolean;
  waterbodyId: string;
  lastPhase: RodRuntimeState['phase'];
  lastCastX: number;
  lastCastY: number;
  lastFrameMs: number;
  smoothedBend: number;
  smoothedLeanX: number;
  castStartMs: number;
  castDurationMs: number;
  recastFromX: number;
  recastFromY: number;
  hasRecastFrom: boolean;
  retrieveStartMs: number;
  retrieveFromX: number;
  retrieveFromY: number;
  splashStartMs: number;
  splashX: number;
  splashY: number;
  castLabelStartMs: number;
}

const CAST_DURATION_MS = 400;
const RECAST_DURATION_MS = 460;
const RETRIEVE_DURATION_MS = 220;
const SPLASH_DURATION_MS = 560;
const CAST_LABEL_HOLD_MS = 1450;
const CAST_LABEL_FADE_MS = 850;
const CAST_LABEL_TOTAL_MS = CAST_LABEL_HOLD_MS + CAST_LABEL_FADE_MS;

function createSlotVisual(): SlotVisualState {
  return {
    initialized: false,
    waterbodyId: '',
    lastPhase: 'idle',
    lastCastX: 0.5,
    lastCastY: 0.5,
    lastFrameMs: 0,
    smoothedBend: 0,
    smoothedLeanX: -2,
    castStartMs: -1,
    castDurationMs: CAST_DURATION_MS,
    recastFromX: 0.5,
    recastFromY: 0.5,
    hasRecastFrom: false,
    retrieveStartMs: -1,
    retrieveFromX: 0.5,
    retrieveFromY: 0.5,
    splashStartMs: -1,
    splashX: 0.5,
    splashY: 0.5,
    castLabelStartMs: -1,
  };
}

const slotVisuals: [SlotVisualState, SlotVisualState, SlotVisualState] = [
  createSlotVisual(),
  createSlotVisual(),
  createSlotVisual(),
];

export interface RodVisualPose {
  readonly bendPx: number;
  readonly leanX: number;
  readonly inCastFlight: boolean;
  readonly castFlightT: number;
  readonly hasRecastOrigin: boolean;
  readonly recastOriginNorm: { readonly nx: number; readonly ny: number };
  readonly inRetrieveAnim: boolean;
  readonly retrieveT: number;
  readonly retrieveOriginNorm: { readonly nx: number; readonly ny: number };
  readonly splashProgress: number | null;
  readonly splashNorm: { readonly nx: number; readonly ny: number };
  readonly castLabelAlpha: number;
}

export function stepSlotVisualPose(params: {
  readonly slotIndex: 0 | 1 | 2;
  readonly waterbodyId: string;
  readonly rs: RodRuntimeState;
  readonly targetBendPx: number;
  readonly targetLeanX: number;
  readonly nowMs: number;
}): RodVisualPose {
  const { slotIndex, waterbodyId, rs, targetBendPx, targetLeanX, nowMs } = params;
  const vis = slotVisuals[slotIndex];

  if (!vis.initialized || vis.waterbodyId !== waterbodyId) {
    vis.initialized = true;
    vis.waterbodyId = waterbodyId;
    vis.lastPhase = rs.phase;
    vis.lastCastX = rs.castX;
    vis.lastCastY = rs.castY;
    vis.lastFrameMs = nowMs;
    vis.smoothedBend = targetBendPx;
    vis.smoothedLeanX = targetLeanX;
    vis.castStartMs = -1;
    vis.retrieveStartMs = -1;
    vis.splashStartMs = -1;
    vis.castLabelStartMs = -1;
  }

  const dtSec = clamp((nowMs - vis.lastFrameMs) / 1000, 0.001, 0.08);
  vis.lastFrameMs = nowMs;

  const isFreshCast =
    rs.phase === 'waiting' &&
    rs.elapsedWaitingSec < 0.35 &&
    (vis.lastPhase !== 'waiting' ||
      Math.abs(vis.lastCastX - rs.castX) > 0.002 ||
      Math.abs(vis.lastCastY - rs.castY) > 0.002);

  if (isFreshCast) {
    const wasInWater = vis.lastPhase !== 'idle';
    vis.hasRecastFrom = wasInWater;
    vis.recastFromX = vis.lastCastX;
    vis.recastFromY = vis.lastCastY;
    vis.castStartMs = nowMs;
    vis.castDurationMs = wasInWater ? RECAST_DURATION_MS : CAST_DURATION_MS;
    vis.retrieveStartMs = -1;
    vis.splashStartMs = -1;
    vis.castLabelStartMs = -1;
  } else if (rs.phase === 'idle' && vis.lastPhase !== 'idle') {
    vis.retrieveStartMs = nowMs;
    vis.retrieveFromX = vis.lastCastX;
    vis.retrieveFromY = vis.lastCastY;
    vis.castStartMs = -1;
    vis.castLabelStartMs = -1;
  } else if (rs.phase !== 'waiting' && rs.phase !== 'idle') {
    vis.castStartMs = -1;
    vis.retrieveStartMs = -1;
    vis.castLabelStartMs = -1;
  }

  vis.lastPhase = rs.phase;
  if (rs.phase !== 'idle') {
    vis.lastCastX = rs.castX;
    vis.lastCastY = rs.castY;
  }

  let extraWhipBend = 0;
  let inCastFlight = false;
  let castFlightT = 1;
  if (vis.castStartMs >= 0) {
    const p = clamp((nowMs - vis.castStartMs) / vis.castDurationMs, 0, 1);
    if (p < 1) {
      inCastFlight = true;
      castFlightT = p;
      const whipSplit = vis.hasRecastFrom ? 0.38 : 0.32;
      if (p < whipSplit) {
        extraWhipBend = Math.sin((p / whipSplit) * Math.PI) * 28;
      } else {
        const settle = (p - whipSplit) / (1 - whipSplit);
        extraWhipBend = Math.sin(settle * 6) * Math.exp(-settle * 5.2) * 5;
      }
    } else {
      vis.castStartMs = -1;
      vis.splashStartMs = nowMs;
      vis.castLabelStartMs = nowMs;
      vis.splashX = rs.castX;
      vis.splashY = rs.castY;
    }
  }

  let inRetrieveAnim = false;
  let retrieveT = 1;
  if (vis.retrieveStartMs >= 0) {
    const p = clamp((nowMs - vis.retrieveStartMs) / RETRIEVE_DURATION_MS, 0, 1);
    if (p < 1) {
      inRetrieveAnim = true;
      retrieveT = p;
    } else {
      vis.retrieveStartMs = -1;
    }
  }

  let splashProgress: number | null = null;
  if (vis.splashStartMs >= 0) {
    const sp = (nowMs - vis.splashStartMs) / SPLASH_DURATION_MS;
    if (sp >= 0 && sp < 1) splashProgress = sp;
    else vis.splashStartMs = -1;
  }

  let castLabelAlpha = 0;
  if (vis.castLabelStartMs >= 0 && rs.phase === 'waiting') {
    const elapsed = nowMs - vis.castLabelStartMs;
    if (elapsed >= 0 && elapsed < CAST_LABEL_TOTAL_MS) {
      castLabelAlpha =
        elapsed <= CAST_LABEL_HOLD_MS
          ? 1
          : clamp(1 - (elapsed - CAST_LABEL_HOLD_MS) / CAST_LABEL_FADE_MS, 0, 1);
    } else {
      vis.castLabelStartMs = -1;
    }
  } else if (rs.phase !== 'waiting') {
    vis.castLabelStartMs = -1;
  }

  const ease = 1 - Math.exp(-10 * dtSec);
  vis.smoothedBend = lerp(vis.smoothedBend, targetBendPx, ease);
  vis.smoothedLeanX = lerp(vis.smoothedLeanX, targetLeanX, ease);

  return {
    bendPx: vis.smoothedBend + extraWhipBend,
    leanX: vis.smoothedLeanX,
    inCastFlight,
    castFlightT,
    hasRecastOrigin: vis.hasRecastFrom,
    recastOriginNorm: { nx: vis.recastFromX, ny: vis.recastFromY },
    inRetrieveAnim,
    retrieveT,
    retrieveOriginNorm: { nx: vis.retrieveFromX, ny: vis.retrieveFromY },
    splashProgress,
    splashNorm: { nx: vis.splashX, ny: vis.splashY },
    castLabelAlpha,
  };
}
