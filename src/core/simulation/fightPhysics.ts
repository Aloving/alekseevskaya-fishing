/**
 * Pure fighting physics (Weakest Link Rule RR 1.6, blank shock absorption, drag smoothness,
 * line stretch, stamina, overload grace window, dashes, and pike bite-off).
 */
import { clamp, rngRange, type RngFn } from '../rng';
import type { HookedFish } from '../types';

const OVERLOAD_INSTANT_RATIO = 1.4;
const BASE_OVERLOAD_BREAK_SEC = 0.62;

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
  shockAbsorption?: number;
  dragSmoothness?: number;
  lineStretch?: number;
  escapeReduction?: number;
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
    shockAbsorption = 0.2,
    dragSmoothness = 0.78,
    lineStretch = 0.12,
    escapeReduction = 0,
  } = params;

  if (!hooked.isJunk && hooked.speciesId === 'pike' && !hasAntiBiteOff && dtSec > 0 && rng() < 0.032 * dtSec) {
    return { outcome: 'bite_off', rodLoadRatio: 0, lineLoadRatio: 0 };
  }

  if (!hooked.isJunk) {
    hooked.dashTimerSec -= dtSec;
    if (hooked.dashTimerSec <= 0) {
      const tiredRatio = clamp(hooked.stamina / Math.max(1, hooked.maxStamina), 0.14, 1);
      hooked.dashStrength =
        rngRange(rng, 0.42, 1.05 + hooked.aggression * 0.35) * (0.35 + 0.65 * tiredRatio);
      hooked.dashTimerSec = rngRange(rng, 1.0, 2.6);
    }
  }

  // Combined blank + feeder-gum + monofilament stretch damping ("вязание рыбы")
  const totalDamping = clamp(shockAbsorption + lineStretch * 0.45, 0.04, 0.72);
  const smooth = clamp(dragSmoothness, 0.45, 0.99);

  // Elastic blanks absorb excess surge peaks; stiff bamboo transmits sharp spikes directly to line
  const effectiveDash =
    hooked.dashStrength > 0.6
      ? 0.6 + (hooked.dashStrength - 0.6) * (1 - totalDamping * 0.58)
      : hooked.dashStrength;

  const dragSettingKg = reelDragMaxKg * (dragLevel / 10);
  // Sunken junk (boot / tire) acts as dead hydrodynamic weight: resists pulling, settles when slack
  const fishPullKg = hooked.isJunk
    ? hooked.fightPower * (reeling || pulling ? 0.94 : 0.28)
    : hooked.fightPower * effectiveDash;

  const reelTensionKg = reeling
    ? (0.12 + hooked.fightPower * 0.36) * (0.55 + dragLevel * 0.06)
    : 0;
  const pullTensionKg = pulling
    ? (0.2 + hooked.fightPower * 0.5) * (0.65 + dragLevel * 0.05)
    : 0;

  // Coarse reels (e.g. Nevskaya) exhibit clutch chatter & spike overrun; smooth reels slip cleanly
  const clutchChatter = 1 + (1 - smooth) * rngRange(rng, -0.06, 0.24);
  const rawTensionKg = (fishPullKg * 0.78 + reelTensionKg + pullTensionKg) * clutchChatter;

  const excessPullKg = Math.max(0, fishPullKg - dragSettingKg);
  const overrunFactor = 0.08 + (1 - smooth) * 0.24;
  const slipCap = pulling
    ? dragSettingKg * (1.28 + overrunFactor * 0.7) + excessPullKg * (0.34 + (1 - smooth) * 0.24)
    : dragSettingKg * (1.03 + overrunFactor * 0.45) + excessPullKg * (0.12 + (1 - smooth) * 0.2);
  const lineTensionKg = Math.min(rawTensionKg, slipCap);

  const effectiveDeliveredKg = Math.min(lineTensionKg, effectiveLineBreakKg);
  const rodTensionKg =
    effectiveDeliveredKg * 0.94 + (pulling ? Math.min(0.35, effectiveLineBreakKg * 0.04) : 0);

  const lineLoadRatio = lineTensionKg / Math.max(0.05, effectiveLineBreakKg);
  const rodLoadRatio = rodTensionKg / Math.max(0.05, rodMaxLoadKg);
  const peakLoadRatio = Math.max(lineLoadRatio, rodLoadRatio);

  // Elastic blanks give a wider reaction grace window before snapping; stiff bamboo snaps sooner
  const overloadBreakSec = clamp(BASE_OVERLOAD_BREAK_SEC * (0.76 + totalDamping * 0.85), 0.45, 0.95);
  let overloadSec = hooked.overloadSec ?? 0;
  if (peakLoadRatio >= OVERLOAD_INSTANT_RATIO) {
    overloadSec = overloadBreakSec;
  } else if (peakLoadRatio >= 1.0) {
    overloadSec += dtSec * (1 + (peakLoadRatio - 1.0) * 3.5);
  } else {
    overloadSec = Math.max(0, overloadSec - dtSec * (1.6 + totalDamping * 0.9));
  }
  hooked.overloadSec = overloadSec;

  if (peakLoadRatio >= OVERLOAD_INSTANT_RATIO || (peakLoadRatio >= 1.0 && overloadSec >= overloadBreakSec)) {
    if (effectiveLineBreakKg <= rodMaxLoadKg || lineLoadRatio >= rodLoadRatio) {
      return { outcome: 'line_break', rodLoadRatio: clamp(rodLoadRatio, 0, 1), lineLoadRatio: 1 };
    }
    return { outcome: 'rod_break', rodLoadRatio: 1, lineLoadRatio: clamp(lineLoadRatio, 0, 1) };
  }

  // Better blank flex tires fish noticeably faster by keeping steady counter-tension
  const blankTireBonus = 0.88 + totalDamping * 0.65;
  hooked.stamina = Math.max(
    0,
    hooked.stamina - (0.42 + lineTensionKg * 0.55 + (pulling ? 0.55 : 0)) * blankTireBonus * dtSec,
  );

  const pullSpeed =
    (reeling ? retrieveSpeedMps * (0.68 + dragLevel * 0.055) : 0) + (pulling ? 1.1 : 0);
  const fishRunSpeed = hooked.isJunk
    ? reeling || pulling
      ? rawTensionKg > dragSettingKg
        ? pullSpeed * 1.48 // Heavy tire stalls until drag or rod power overcomes dead weight
        : hooked.fightPower * 0.24
      : 0
    : rawTensionKg > dragSettingKg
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

  // Stiff bamboo/braid without gum loses fish more often on slack dashes; elastic blanks & forged hooks hold firm
  const escapeMult = clamp((1.3 - totalDamping * 0.85) * (1 - clamp(escapeReduction, 0, 0.55)), 0.35, 1.45);
  if (!hooked.isJunk && !reeling && !pulling && hooked.dashStrength > 0.85 && rng() < 0.015 * escapeMult * dtSec) {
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
