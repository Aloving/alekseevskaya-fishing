/**
 * Strategy-driven bite bobber animations & candidate fish selection (tracked_fish vs cohorts).
 */
import { getTrackedBaitFearMultiplier, lengthFromWeightKg } from '../ecosystem';
import { clamp, rngRange, rngWeightedPick, type RngFn } from '../rng';
import type {
  BiteSignature,
  DistanceSizeProfile,
  HookedFish,
  RodRuntimeState,
  SpeciesDef,
  WaterbodyEcosystem,
} from '../types';

type StrikeAnimator = (progress: number) => { offsetY: number; tilt: number };

const STRIKE_ANIMATORS: Readonly<Record<BiteSignature, StrikeAnimator>> = {
  sharp_sink: (p) => ({ offsetY: 12 + Math.sin(p * Math.PI * 4) * 3, tilt: 0.08 }),
  lift_lay: (p) => ({ offsetY: -8 - p * 3, tilt: 1.25 }),
  dip_and_pull: (p) => ({ offsetY: 7 + p * 6, tilt: 0.48 }),
};

export function updateBiteAnimation(rs: RodRuntimeState, dtSec: number): void {
  const b = rs.bite;
  if (!b) return;
  b.phaseElapsedSec += dtSec;
  const p = clamp(b.phaseElapsedSec / Math.max(0.1, b.phaseDurationSec), 0, 1);

  if (rs.phase === 'nibble') {
    const wave = Math.sin(p * Math.PI * 5);
    b.floatOffsetY = wave * 3.5;
    b.floatTilt = wave * 0.16;
    return;
  }

  if (rs.phase === 'strike') {
    const anim = STRIKE_ANIMATORS[b.signature](p);
    b.floatOffsetY = anim.offsetY;
    b.floatTilt = anim.tilt;
  }
}

export interface FishCandidate {
  readonly trackedId: string | null;
  readonly weightKg: number;
  readonly lengthCm: number;
  readonly nickname: string;
  readonly aggression: number;
}

export interface CandidatePickOptions {
  readonly hookSize?: number;
  readonly maxSafeWeightKg?: number;
  readonly shoreDistanceNorm?: number;
  readonly distanceSizeProfile?: DistanceSizeProfile;
  readonly baitTrophyBias?: number;
}

function distanceWeightScale(
  shoreDistanceNorm: number | undefined,
  profile: DistanceSizeProfile | undefined,
): number {
  if (!profile || shoreDistanceNorm === undefined) return 1;
  const t = clamp(shoreDistanceNorm, 0, 1);
  return profile.nearWeightMult + (profile.farWeightMult - profile.nearWeightMult) * t;
}

function distanceCohortFactor(
  weightKg: number,
  species: SpeciesDef,
  shoreDistanceNorm: number | undefined,
  profile: DistanceSizeProfile | undefined,
): number {
  if (!profile || shoreDistanceNorm === undefined) return 1;
  const t = clamp(shoreDistanceNorm, 0, 1);
  const rel = clamp(
    (weightKg - species.minWeightKg) / Math.max(0.05, species.trophyWeightKg - species.minWeightKg),
    0,
    1.2,
  );
  // Near shore (t ~ 0) favors small fish (rel ~ 0); far water (t ~ 1) favors large fish (rel ~ 1).
  const nearBias = 1.65 - 1.25 * clamp(rel, 0, 1);
  const farBias = 0.45 + 1.35 * clamp(rel, 0, 1.2);
  return Math.max(0.15, nearBias + (farBias - nearBias) * t);
}

function hookSizeWeightFactor(weightKg: number, hookSize: number | undefined): number {
  if (hookSize === undefined) return 1;
  // Larger hook numbers (e.g. №10) are physically smaller hooks -> continuously favor lighter fish.
  if (hookSize >= 9) {
    return 1.6 / (1 + Math.pow(Math.max(0.05, weightKg) / 0.6, 1.25));
  }
  // Smaller hook numbers (e.g. №2, №4) are large carp/predator hooks -> continuously favor heavier fish.
  if (hookSize <= 4) {
    return 0.25 + Math.min(2.4, Math.pow(Math.max(0.05, weightKg) / 0.6, 0.72));
  }
  return 1;
}

function baitSizeWeightFactor(
  weightKg: number,
  species: SpeciesDef,
  baitTrophyBias: number | undefined,
): number {
  if (!baitTrophyBias || baitTrophyBias <= 0) return 1;
  const rel = clamp(
    (weightKg - species.minWeightKg) / Math.max(0.05, species.trophyWeightKg - species.minWeightKg),
    0,
    1.3,
  );
  // Selective trophy baits filter out tiny fry (rel ~ 0) and strongly attract adult/trophy fish (rel >= 0.7).
  const smallMult = Math.max(0.22, 1 - baitTrophyBias * 1.65);
  const trophyMult = 1 + baitTrophyBias * 3.4;
  return smallMult + (trophyMult - smallMult) * clamp(rel, 0, 1.2);
}

export function pickCandidateFishForSpecies(
  eco: WaterbodyEcosystem,
  species: SpeciesDef,
  baitCategory: HookedFish['baitCategory'],
  spotX: number,
  spotY: number,
  inSnagShelter: boolean,
  shelterTrophyBonus: number,
  rng: RngFn,
  options?: CandidatePickOptions,
): FishCandidate | null {
  const candidates: { item: FishCandidate; weight: number }[] = [];
  const hookSize = options?.hookSize;
  const maxSafe = options?.maxSafeWeightKg;
  const shoreDist = options?.shoreDistanceNorm;
  const distProfile = options?.distanceSizeProfile;
  const baitTrophyBias = Math.max(0, options?.baitTrophyBias ?? 0);
  const distScale = distanceWeightScale(shoreDist, distProfile);

  for (const tf of eco.trackedFish) {
    if (!tf.alive || tf.speciesId !== species.id) continue;
    if (Math.hypot(spotX - tf.homeX, spotY - tf.homeY) > tf.roamRadiusNorm * 1.9) continue;
    if (maxSafe !== undefined && tf.weightKg > maxSafe) continue;
    const w =
      getTrackedBaitFearMultiplier(tf, baitCategory) *
      (1.2 - tf.caution * 0.45) *
      2.2 *
      hookSizeWeightFactor(tf.weightKg, hookSize) *
      distanceCohortFactor(tf.weightKg, species, shoreDist, distProfile) *
      baitSizeWeightFactor(tf.weightKg, species, baitTrophyBias);
    if (w > 0.02) {
      candidates.push({
        item: {
          trackedId: tf.id,
          weightKg: tf.weightKg,
          lengthCm: tf.lengthCm,
          nickname: tf.nickname,
          aggression: tf.aggression,
        },
        weight: w,
      });
    }
  }

  for (const c of eco.cohorts) {
    if (c.speciesId !== species.id || c.count <= 0) continue;
    const shelterBoost = (inSnagShelter ? 1 + shelterTrophyBonus : 1) * (1 + baitTrophyBias * 0.65);
    let weightKg = clamp(
      Math.round(c.avgWeightKg * rngRange(rng, 0.72, 1.38) * shelterBoost * distScale * 1000) / 1000,
      species.minWeightKg,
      species.maxWeightKg,
    );
    if (maxSafe !== undefined && weightKg > maxSafe && species.minWeightKg <= maxSafe) {
      weightKg = Math.round(rngRange(rng, species.minWeightKg, maxSafe) * 1000) / 1000;
    }
    const baseWeight = Math.min(8, 1 + Math.log10(c.count + 1) * 1.8);
    const sizeMult =
      hookSizeWeightFactor(weightKg, hookSize) *
      distanceCohortFactor(c.avgWeightKg, species, shoreDist, distProfile) *
      baitSizeWeightFactor(c.avgWeightKg, species, baitTrophyBias);
    const safeMult = maxSafe !== undefined && weightKg > maxSafe ? 0.15 : 1;
    candidates.push({
      item: {
        trackedId: null,
        weightKg,
        lengthCm: lengthFromWeightKg(species, weightKg),
        nickname: '',
        aggression: rngRange(rng, 0.25, 0.7),
      },
      weight: Math.max(0.05, baseWeight * sizeMult * safeMult),
    });
  }

  return rngWeightedPick(rng, candidates);
}
