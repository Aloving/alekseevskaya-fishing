/**
 * Pure fighting physics (Weakest Link Rule RR 1.6, drag slip, stamina, overload grace, dashes, pike bite-off).
 */
import { clamp, rngRange, type RngFn } from '../rng';
import type { HookedFish } from '../types';

const OVERLOAD_INSTANT_RATIO = 1.4;
const OVERLOAD_BREAK_SEC = 0.65;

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

  if (hooked.speciesId === 'pike' && !hasAntiBiteOff && dtSec > 0 && rng() < 0.032 * dtSec) {
    return { outcome: 'bite_off', rodLoadRatio: 0, lineLoadRatio: 0 };
  }

  hooked.dashTimerSec -= dtSec;
  if (hooked.dashTimerSec <= 0) {
    const tiredRatio = clamp(hooked.stamina / Math.max(1, hooked.maxStamina), 0.14, 1);
    hooked.dashStrength =
      rngRange(rng, 0.42, 1.05 + hooked.aggression * 0.35) * (0.35 + 0.65 * tiredRatio);
    hooked.dashTimerSec = rngRange(rng, 1.0, 2.6);
  }

  const dragSettingKg = reelDragMaxKg * (dragLevel / 10);
  const fishPullKg = hooked.fightPower * hooked.dashStrength;

  // User tension scales with fish resistance & drag setting (small fish cannot generate multi-kg tension).
  const reelTensionKg = reeling
    ? (0.12 + hooked.fightPower * 0.36) * (0.55 + dragLevel * 0.06)
    : 0;
  const pullTensionKg = pulling
    ? (0.20 + hooked.fightPower * 0.50) * (0.65 + dragLevel * 0.05)
    : 0;

  const rawTensionKg = fishPullKg * 0.78 + reelTensionKg + pullTensionKg;

  // Friction drag clutch caps line tension near dragSettingKg with modest overrun on sudden surges.
  const excessPullKg = Math.max(0, fishPullKg - dragSettingKg);
  const slipCap = pulling
    ? dragSettingKg * 1.38 + excessPullKg * 0.42
    : dragSettingKg * 1.08 + excessPullKg * 0.18;
  const lineTensionKg = Math.min(rawTensionKg, slipCap);

  const effectiveDeliveredKg = Math.min(lineTensionKg, effectiveLineBreakKg);
  const rodTensionKg =
    effectiveDeliveredKg * 0.94 + (pulling ? Math.min(0.35, effectiveLineBreakKg * 0.04) : 0);

  const lineLoadRatio = lineTensionKg / Math.max(0.05, effectiveLineBreakKg);
  const rodLoadRatio = rodTensionKg / Math.max(0.05, rodMaxLoadKg);
  const peakLoadRatio = Math.max(lineLoadRatio, rodLoadRatio);

  // Grace window for borderline red-zone (1.0..1.28) so players can react; catastrophic overload snaps immediately.
  let overloadSec = hooked.overloadSec ?? 0;
  if (peakLoadRatio >= OVERLOAD_INSTANT_RATIO) {
    overloadSec = OVERLOAD_BREAK_SEC;
  } else if (peakLoadRatio >= 1.0) {
    overloadSec += dtSec * (1 + (peakLoadRatio - 1.0) * 3.5);
  } else {
    overloadSec = Math.max(0, overloadSec - dtSec * 1.8);
  }
  hooked.overloadSec = overloadSec;

  if (peakLoadRatio >= OVERLOAD_INSTANT_RATIO || (peakLoadRatio >= 1.0 && overloadSec >= OVERLOAD_BREAK_SEC)) {
    if (effectiveLineBreakKg <= rodMaxLoadKg || lineLoadRatio >= rodLoadRatio) {
      return { outcome: 'line_break', rodLoadRatio: clamp(rodLoadRatio, 0, 1), lineLoadRatio: 1 };
    }
    return { outcome: 'rod_break', rodLoadRatio: 1, lineLoadRatio: clamp(lineLoadRatio, 0, 1) };
  }

  hooked.stamina = Math.max(
    0,
    hooked.stamina - (0.42 + lineTensionKg * 0.55 + (pulling ? 0.55 : 0)) * dtSec,
  );

  const pullSpeed =
    (reeling ? retrieveSpeedMps * (0.68 + dragLevel * 0.055) : 0) + (pulling ? 1.1 : 0);
  const fishRunSpeed =
    rawTensionKg > dragSettingKg
      ? (fishPullKg / Math.max(0.35, dragSettingKg)) * 1.15
      : fishPullKg * 0.22;
  hooked.distanceMeters = clamp(
    hooked.distanceMeters - (pullSpeed - fishRunSpeed * 0.65) * dtSec,
    0,
    75,
  );

  if (hooked.distanceMeters <= 1.2) {
    return {
      outcome: 'caught',
      rodLoadRatio: clamp(rodLoadRatio, 0, 1),
      lineLoadRatio: clamp(lineLoadRatio, 0, 1),
    };
  }

  if (!reeling && !pulling && hooked.dashStrength > 0.85 && rng() < 0.015 * dtSec) {
    return {
      outcome: 'escaped',
      rodLoadRatio: clamp(rodLoadRatio, 0, 1),
      lineLoadRatio: clamp(lineLoadRatio, 0, 1),
    };
  }

  return {
    outcome: 'ongoing',
    rodLoadRatio: clamp(rodLoadRatio, 0, 1),
    lineLoadRatio: clamp(lineLoadRatio, 0, 1),
  };
}
