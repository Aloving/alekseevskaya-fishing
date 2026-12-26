/**
 * Pure perspective cast-distance geometry, waterbody span scaling, and wind-drag range model.
 * Shared by core casting physics and canvas aiming guides so HUD & physics match 1:1.
 */
import { clamp } from '../rng';
import type { RigType } from '../types';

export const DEFAULT_WATER_SPAN_METERS = 34;
export const CAST_ORIGIN_X = 0.5;
export const CAST_ORIGIN_Y = 0.98;
export const CAST_X_SCALE = 0.72;
export const PERSPECTIVE_POWER = 1.38;
export const MIN_CAST_METERS = 2.5;
export const CAST_MIN_X = 0.04;
export const CAST_MAX_X = 0.96;
export const CAST_MIN_Y = 0.06;
export const CAST_MAX_Y = 0.9;

export interface EffectiveCastRange {
  readonly effectiveRangeMeters: number;
  readonly windPenaltyRatio: number;
}

export interface CastTargetEvaluation {
  readonly targetX: number;
  readonly targetY: number;
  readonly landX: number;
  readonly landY: number;
  readonly targetDistanceMeters: number;
  readonly landDistanceMeters: number;
  readonly effectiveRangeMeters: number;
  readonly windPenaltyRatio: number;
  readonly maxNormRadius: number;
  readonly outOfRange: boolean;
  readonly coversWholeWaterbody: boolean;
}

/**
 * Heavy feeder sinkers cut through wind cleanly; light float rigs lose up to 16% reach in strong wind.
 */
export function computeEffectiveCastRange(
  baseRangeMeters: number,
  rigType: RigType,
  windSpeedMps: number,
): EffectiveCastRange {
  const wind = Math.max(0, windSpeedMps);
  let windPenaltyRatio = 0;
  if (rigType === 'float') {
    windPenaltyRatio = clamp((wind - 3.0) * 0.018, 0, 0.16);
  } else if (rigType === 'spin') {
    windPenaltyRatio = clamp((wind - 5.0) * 0.008, 0, 0.06);
  }
  const effectiveRangeMeters = Math.max(
    4,
    Math.round(baseRangeMeters * (1 - windPenaltyRatio) * 10) / 10,
  );
  return { effectiveRangeMeters, windPenaltyRatio };
}

export function waterNormRadius(nx: number, ny: number): number {
  const dx = (nx - CAST_ORIGIN_X) * CAST_X_SCALE;
  const dy = Math.max(0, CAST_ORIGIN_Y - ny);
  return Math.hypot(dx, dy);
}

/**
 * Converts normalized water coordinates (ny: 0 = far bank, 1 = near shore) into real meters
 * using a gentle foreshortening perspective curve so near/mid ranges feel spacious on screen.
 */
export function waterNormToDistanceMeters(
  nx: number,
  ny: number,
  waterSpanMeters: number,
): number {
  const span = Math.max(12, waterSpanMeters);
  const r = waterNormRadius(nx, ny);
  const meters = span * Math.pow(clamp(r, 0, 1.35), PERSPECTIVE_POWER);
  return Math.max(MIN_CAST_METERS, Math.round(meters * 10) / 10);
}

export function distanceMetersToNormRadius(meters: number, waterSpanMeters: number): number {
  const span = Math.max(12, waterSpanMeters);
  return Math.pow(Math.max(0, meters) / span, 1 / PERSPECTIVE_POWER);
}

export function evaluateCastTarget(params: {
  readonly targetX: number;
  readonly targetY: number;
  readonly baseRangeMeters: number;
  readonly rigType: RigType;
  readonly windSpeedMps: number;
  readonly waterSpanMeters: number;
}): CastTargetEvaluation {
  const nx = clamp(params.targetX, CAST_MIN_X, CAST_MAX_X);
  const ny = clamp(params.targetY, CAST_MIN_Y, CAST_MAX_Y);
  const span = Math.max(12, params.waterSpanMeters);

  const { effectiveRangeMeters, windPenaltyRatio } = computeEffectiveCastRange(
    params.baseRangeMeters,
    params.rigType,
    params.windSpeedMps,
  );
  const maxNormRadius = distanceMetersToNormRadius(effectiveRangeMeters, span);
  const rNorm = waterNormRadius(nx, ny);
  // Float and bottom/feeder rigs cast freely anywhere on the water without artificial range clamping.
  const coversWholeWaterbody =
    params.rigType === 'float' || params.rigType === 'feeder' || maxNormRadius >= 1.0;

  let landX = nx;
  let landY = ny;
  let outOfRange = false;

  if (!coversWholeWaterbody && rNorm > maxNormRadius && rNorm > 0.0001) {
    outOfRange = true;
    const scale = maxNormRadius / rNorm;
    landX = clamp(CAST_ORIGIN_X + (nx - CAST_ORIGIN_X) * scale, CAST_MIN_X, CAST_MAX_X);
    landY = clamp(CAST_ORIGIN_Y - (CAST_ORIGIN_Y - ny) * scale, CAST_MIN_Y, CAST_MAX_Y);
  }

  return {
    targetX: nx,
    targetY: ny,
    landX,
    landY,
    targetDistanceMeters: waterNormToDistanceMeters(nx, ny, span),
    landDistanceMeters: waterNormToDistanceMeters(landX, landY, span),
    effectiveRangeMeters,
    windPenaltyRatio,
    maxNormRadius,
    outOfRange,
    coversWholeWaterbody,
  };
}
