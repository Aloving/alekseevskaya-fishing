/**
 * Coordinate transforms and sky/water color blending for the panoramic fishing scene.
 */
import { getNightBlend } from '../core/ecology';
import { clamp, lerp } from '../core/rng';

export const WATER_TOP_RATIO = 0.34;
export const WATER_BOTTOM_RATIO = 1.0;

export function screenToWaterNorm(
  sx: number,
  sy: number,
  width: number,
  height: number,
  waterTopRatio = WATER_TOP_RATIO,
): { nx: number; ny: number; inWater: boolean } {
  const top = height * waterTopRatio;
  const bot = height * WATER_BOTTOM_RATIO;
  const nx = clamp(sx / Math.max(1, width), 0.02, 0.98);
  const ny = (sy - top) / Math.max(1, bot - top);
  return { nx, ny: clamp(ny, 0.05, 0.92), inWater: sy >= top && sy <= bot };
}

export function waterNormToScreen(
  nx: number,
  ny: number,
  width: number,
  height: number,
  waterTopRatio = WATER_TOP_RATIO,
): { sx: number; sy: number } {
  const top = height * waterTopRatio;
  const bot = height * WATER_BOTTOM_RATIO;
  return { sx: nx * width, sy: top + ny * (bot - top) };
}

export function mixColor(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): string {
  const k = clamp(t, 0, 1);
  return `rgb(${Math.round(lerp(a[0], b[0], k))},${Math.round(lerp(a[1], b[1], k))},${Math.round(lerp(a[2], b[2], k))})`;
}

export interface SkyPalette {
  readonly top: string;
  readonly horizon: string;
  readonly waterTop: string;
  readonly waterBot: string;
}

export function getSkyColors(simHour: number, isRainy: boolean): SkyPalette {
  const h = ((simHour % 24) + 24) % 24;
  const night = getNightBlend(h);
  const twilight = Math.max(
    h >= 4 && h <= 8 ? 1 - Math.abs(h - 6) / 2 : 0,
    h >= 17.5 && h <= 21.5 ? 1 - Math.abs(h - 19.5) / 2 : 0,
  );

  const dayTop: readonly [number, number, number] = isRainy ? [88, 108, 128] : [72, 148, 214];
  const dayHor: readonly [number, number, number] = isRainy ? [148, 166, 178] : [202, 232, 248];
  const nightTop: readonly [number, number, number] = [11, 20, 44];
  const nightHor: readonly [number, number, number] = [28, 46, 78];
  const duskHor: readonly [number, number, number] = [242, 152, 92];

  const baseHor: readonly [number, number, number] = [
    lerp(dayHor[0], nightHor[0], night),
    lerp(dayHor[1], nightHor[1], night),
    lerp(dayHor[2], nightHor[2], night),
  ];

  const wDayTop: readonly [number, number, number] = isRainy ? [46, 90, 108] : [36, 114, 156];
  const wDayBot: readonly [number, number, number] = isRainy ? [28, 56, 70] : [22, 68, 92];

  return {
    top: mixColor(dayTop, nightTop, night),
    horizon: mixColor(baseHor, duskHor, twilight * (isRainy ? 0.35 : 0.72)),
    waterTop: mixColor(wDayTop, [12, 32, 54], night),
    waterBot: mixColor(wDayBot, [6, 18, 32], night),
  };
}
