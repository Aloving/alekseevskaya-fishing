/**
 * Pure fighting physics (Weakest Link Rule RR 1.6, drag slip, stamina, dashes, pike bite-off).
 */
import { clamp, rngRange, type RngFn } from '../rng';
import type { HookedFish } from '../types';

export interface FightStepResult {
  readonly outcome: 'ongoing' | 'caught' | 'line_break' | 'rod_break' | 'escaped' | 'bite_off' | 'snagged';
  readonly rodLoadRatio: number;
  readonly lineLoadRatio: number;
}

export function stepFightPhysics(params: {
  hooked: HookedFish;
  rodMaxLoadKg: number;
  reelDragMaxKg: number;
  effectiveLineBreakKg: number;
  dragLevel: number;
  retrieveSpeedMps: number;
  hasAntiBiteOff: boolean;
  reeling: boolean;
  pulling: boolean;
  dtSec: number;
  rng: RngFn;
}): FightStepResult {
  const {
    hooked,
    rodMaxLoadKg,
    reelDragMaxKg,
    effectiveLineBreakKg,
    dragLevel,
    retrieveSpeedMps,
    hasAntiBiteOff,
    reeling,
    pulling,
    dtSec,
    rng,
  } = params;

  if (hooked.speciesId === 'pike' && !hasAntiBiteOff && dtSec > 0 && rng() < 0.038 * dtSec) {
    return { outcome: 'bite_off', rodLoadRatio: 0, lineLoadRatio: 0 };
  }

  hooked.dashTimerSec -= dtSec;
  if (hooked.dashTimerSec <= 0) {
    const tiredRatio = clamp(hooked.stamina / Math.max(1, hooked.maxStamina), 0.12, 1);
    hooked.dashStrength = rngRange(rng, 0.45, 1.15 + hooked.aggression * 0.45) * (0.35 + 0.65 * tiredRatio);
    hooked.dashTimerSec = rngRange(rng, 0.9, 2.6);
  }

  const dragSettingKg = reelDragMaxKg * (dragLevel / 10);
  const fishPullKg = hooked.fightPower * hooked.dashStrength;
  const userTensionKg = (reeling ? 1.45 : 0) + (pulling ? 1.65 : 0);

  const rawTensionKg = fishPullKg * 0.95 + userTensionKg * (0.6 + dragLevel * 0.09);
  const slipCap = pulling
    ? Math.max(dragSettingKg * 1.45, rawTensionKg)
    : dragSettingKg * 1.18 + userTensionKg * 0.28;
  const lineTensionKg = Math.min(rawTensionKg, Math.max(fishPullKg * 0.85, slipCap));
  const effectiveDeliveredKg = Math.min(lineTensionKg, effectiveLineBreakKg);
  const rodTensionKg =
    effectiveDeliveredKg * 0.94 + (pulling ? Math.min(0.45, effectiveLineBreakKg * 0.05) : 0);

  const lineLoadRatio = lineTensionKg / Math.max(0.05, effectiveLineBreakKg);
  const rodLoadRatio = rodTensionKg / Math.max(0.05, rodMaxLoadKg);

  if (lineLoadRatio >= 1.0 || rodLoadRatio >= 1.0) {
    if (effectiveLineBreakKg <= rodMaxLoadKg || lineLoadRatio >= rodLoadRatio) {
      return { outcome: 'line_break', rodLoadRatio: clamp(rodLoadRatio, 0, 1), lineLoadRatio: 1 };
    }
    return { outcome: 'rod_break', rodLoadRatio: 1, lineLoadRatio: clamp(lineLoadRatio, 0, 1) };
  }

  hooked.stamina = Math.max(0, hooked.stamina - (0.35 + lineTensionKg * 0.48 + (pulling ? 0.5 : 0)) * dtSec);

  const pullSpeed = (reeling ? retrieveSpeedMps * (0.55 + dragLevel * 0.06) : 0) + (pulling ? 1.15 : 0);
  const fishRunSpeed =
    lineTensionKg > dragSettingKg
      ? (fishPullKg / Math.max(0.3, dragSettingKg)) * 1.35
      : fishPullKg * 0.25;
  hooked.distanceMeters = clamp(hooked.distanceMeters - (pullSpeed - fishRunSpeed * 0.72) * dtSec, 0, 75);

  if (hooked.distanceMeters <= 1.2) {
    return { outcome: 'caught', rodLoadRatio: clamp(rodLoadRatio, 0, 1), lineLoadRatio: clamp(lineLoadRatio, 0, 1) };
  }

  if (!reeling && !pulling && hooked.dashStrength > 0.7 && rng() < 0.03 * dtSec) {
    return { outcome: 'escaped', rodLoadRatio: clamp(rodLoadRatio, 0, 1), lineLoadRatio: clamp(lineLoadRatio, 0, 1) };
  }

  return { outcome: 'ongoing', rodLoadRatio: clamp(rodLoadRatio, 0, 1), lineLoadRatio: clamp(lineLoadRatio, 0, 1) };
}
