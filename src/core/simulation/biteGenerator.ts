/**
 * Strategy-driven bite bobber animations & candidate fish selection (tracked_fish vs cohorts).
 */
import { getTrackedBaitFearMultiplier, lengthFromWeightKg } from '../ecosystem';
import { clamp, rngRange, rngWeightedPick, type RngFn } from '../rng';
import type {
  BiteSignature,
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

export function pickCandidateFishForSpecies(
  eco: WaterbodyEcosystem,
  species: SpeciesDef,
  baitCategory: HookedFish['baitCategory'],
  spotX: number,
  spotY: number,
  inSnagShelter: boolean,
  shelterTrophyBonus: number,
  rng: RngFn,
): FishCandidate | null {
  const candidates: { item: FishCandidate; weight: number }[] = [];

  for (const tf of eco.trackedFish) {
    if (!tf.alive || tf.speciesId !== species.id) continue;
    if (Math.hypot(spotX - tf.homeX, spotY - tf.homeY) > tf.roamRadiusNorm * 1.9) continue;
    const w = getTrackedBaitFearMultiplier(tf, baitCategory) * (1.2 - tf.caution * 0.45) * 2.2;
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
    const shelterBoost = inSnagShelter ? 1 + shelterTrophyBonus : 1;
    const weightKg = clamp(
      Math.round(c.avgWeightKg * rngRange(rng, 0.72, 1.38) * shelterBoost * 100) / 100,
      species.minWeightKg,
      species.maxWeightKg,
    );
    candidates.push({
      item: {
        trackedId: null,
        weightKg,
        lengthCm: lengthFromWeightKg(species, weightKg),
        nickname: '',
        aggression: rngRange(rng, 0.28, 0.75),
      },
      weight: Math.min(8, 1 + Math.log10(c.count + 1) * 1.8),
    });
  }

  return rngWeightedPick(rng, candidates);
}
