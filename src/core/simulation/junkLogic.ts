/**
 * Pure deterministic Russian Fishing 1.6 sunken junk mechanics ("Старый сапог" & "Старая покрышка").
 * Junk behaves as steady dead weight (no dashes or stamina bursts): boots can be hauled in on light
 * tackle, while waterlogged car tires challenge light lines and reward careful reeling or heavier gear.
 */
import { clamp, rngRange, type RngFn } from '../rng';
import type {
  BathymetrySample,
  HookedFish,
  RigType,
  SunkenJunkCatch,
  SunkenJunkKind,
} from '../types';

const BOOT_FLAVORS: readonly string[] = [
  'Старый резиновый сапог 43-го размера, доверху набитый хопёрским илом!',
  'Потерянный кем-то болотный сапог с отклеенным носком — классика рыбалки!',
  'Кирзовый сапог со дна: рыбой и не пахнет, зато водоём стал чище.',
];

const TIRE_FLAVORS: readonly string[] = [
  'Тяжёлая старая покрышка от «Нивы», обросшая ракушкой и тиной!',
  'Затонувшая автомобильная покрышка — тянулась как трофейный сом!',
  'Донная покрышка с полведром песка внутри. Отличная тренировка для удилища!',
];

export function getJunkDisplayName(kind: SunkenJunkKind): string {
  return kind === 'old_tire' ? 'Старая покрышка' : 'Старый сапог';
}

/**
 * Probabilistic chance to hook sunken debris when dragging or fishing right along the bottom.
 * Strictly 0 when the hook/lure is suspended cleanly above the bottom (> 0.45 m off bottom).
 */
export function computeJunkHookChance(
  sample: BathymetrySample,
  hookDepthMeters: number,
  rigType: RigType,
  context: 'drag' | 'wait' | 'snag_release',
): number {
  const offBottom = sample.depthMeters - hookDepthMeters;
  if (context !== 'snag_release' && offBottom > 0.45) return 0;

  if (context === 'snag_release') {
    return 0.2;
  }

  const base = context === 'drag' ? 0.045 : 0.025;
  const rigMult = rigType === 'feeder' ? 1.25 : rigType === 'spin' ? 1.15 : 0.65;
  const siltMult = sample.substrate === 'silt' ? 1.35 : sample.substrate === 'sand' ? 1.0 : 0.8;
  const shoreMult = sample.shoreDistanceNorm < 0.22 ? 1.45 : 1.0;
  const snagMult = sample.nearSnag && sample.snagDistanceNorm <= sample.nearSnag.radiusNorm * 1.4 ? 1.35 : 1.0;

  return clamp(base * rigMult * siltMult * shoreMult * snagMult, 0, context === 'drag' ? 0.14 : 0.07);
}

export function pickSunkenJunkKind(
  sample: BathymetrySample,
  rng: RngFn,
): SunkenJunkKind {
  // Tires are slightly more common near snags or deeper silt; boots dominate near shore
  const tireBias =
    (sample.nearSnag && sample.snagDistanceNorm <= sample.nearSnag.radiusNorm * 1.3 ? 0.12 : 0) +
    (sample.depthMeters >= 2.2 ? 0.08 : 0);
  return rng() < clamp(0.28 + tireBias, 0.2, 0.48) ? 'old_tire' : 'old_boot';
}

export function createHookedJunk(params: {
  readonly kind: SunkenJunkKind;
  readonly distanceMeters: number;
  readonly castX: number;
  readonly castY: number;
  readonly rng: RngFn;
}): HookedFish {
  const { kind, distanceMeters, castX, castY, rng } = params;
  const isTire = kind === 'old_tire';
  const weightKg = Math.round(rngRange(rng, isTire ? 5.6 : 1.15, isTire ? 13.4 : 2.85) * 100) / 100;
  // Dead-weight hydrodynamic drag: steady pull proportional to waterlogged mass
  const fightPower = isTire
    ? clamp(1.9 + (weightKg - 5.5) * 0.36, 1.9, 4.9)
    : clamp(0.55 + (weightKg - 1.1) * 0.32, 0.55, 1.18);

  return {
    speciesId: kind,
    weightKg,
    lengthCm: isTire ? Math.round(rngRange(rng, 52, 68)) : Math.round(rngRange(rng, 28, 38)),
    isTrophy: false,
    isJunk: true,
    junkKind: kind,
    trackedFishId: null,
    nickname: getJunkDisplayName(kind),
    baitCategory: 'worm',
    baitItemId: 'junk',
    fightPower,
    stamina: 999,
    maxStamina: 999,
    dashTimerSec: 99,
    dashStrength: isTire ? 0.54 : 0.48,
    aggression: 0,
    overloadSec: 0,
    distanceMeters: Math.max(4.5, distanceMeters),
    initialDistanceMeters: Math.max(4.5, distanceMeters),
    headingX: castX,
    headingY: castY,
    embeddedGearFound: [],
  };
}

export function buildSunkenJunkCatch(
  hooked: HookedFish,
  waterbodyId: string,
  caughtDay: number,
  rng: RngFn,
): SunkenJunkCatch {
  const kind: SunkenJunkKind = hooked.junkKind === 'old_tire' ? 'old_tire' : 'old_boot';
  const flavors = kind === 'old_tire' ? TIRE_FLAVORS : BOOT_FLAVORS;
  const flavorText = flavors[Math.floor(rng() * flavors.length) % flavors.length] ?? flavors[0]!;
  return {
    kind,
    name: getJunkDisplayName(kind),
    weightKg: hooked.weightKg,
    flavorText,
    waterbodyId,
    caughtDay,
  };
}
