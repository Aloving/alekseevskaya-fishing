/**
 * Individual tracked_fish memory: baitTrauma fear multiplier, auto-promotion on escape/release,
 * embeddedGear tracking, and cohort removal on catch.
 */
import { createTrackedFish } from './ecosystem';
import { clamp, type RngFn } from './rng';
import type {
  BaitCategory,
  CohortState,
  EncounterOutcome,
  SpeciesDef,
  TrackedFish,
  WaterbodyEcosystem,
} from './types';

export function getTrackedBaitFearMultiplier(
  tf: TrackedFish,
  baitCategory: BaitCategory,
): number {
  const trauma = tf.baitTrauma[baitCategory] ?? 0;
  const lineFear = tf.lineTrauma * 0.25;
  const stressMult = tf.stressHoursLeft > 0 ? 0.35 : 1;
  return clamp((1 - trauma * 0.85) * (1 - lineFear) * stressMult, 0.08, 1);
}

export function recordFishOutcome(params: {
  eco: WaterbodyEcosystem;
  species: SpeciesDef;
  outcome: EncounterOutcome;
  baitCategory: BaitCategory;
  weightKg: number;
  x: number;
  y: number;
  trackedFishId: string | null;
  nickname: string;
  lostGearName: string | null;
  rng: RngFn;
}): TrackedFish | null {
  const {
    eco,
    species,
    outcome,
    baitCategory,
    weightKg,
    x,
    y,
    trackedFishId,
    nickname,
    lostGearName,
    rng,
  } = params;

  let tracked: TrackedFish | null = trackedFishId
    ? eco.trackedFish.find((f) => f.id === trackedFishId) ?? null
    : null;

  if (outcome === 'caught') {
    if (tracked) {
      tracked.alive = false;
      tracked.embeddedGear = [];
    } else {
      let bestCohort: CohortState | null = null;
      let bestDiff = Number.POSITIVE_INFINITY;
      for (const c of eco.cohorts) {
        if (c.speciesId !== species.id || c.count <= 0) continue;
        const diff = Math.abs(c.avgWeightKg - weightKg);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestCohort = c;
        }
      }
      if (bestCohort) bestCohort.count = Math.max(0, bestCohort.count - 1);
    }
    return tracked;
  }

  if (!tracked) {
    tracked = createTrackedFish({
      id: `tf_${eco.waterbodyId}_${eco.nextEntitySeq++}`,
      waterbodyId: eco.waterbodyId,
      species,
      weightKg,
      x,
      y,
      nickname: nickname || `${species.name} (${weightKg.toFixed(2)} кг)`,
      rng,
    });
    eco.trackedFish.push(tracked);
  } else {
    tracked.alive = true;
  }

  if (outcome === 'released') {
    tracked.crCount += 1;
    tracked.caution = clamp(tracked.caution + 0.05, 0.1, 0.95);
    tracked.stressHoursLeft = Math.max(tracked.stressHoursLeft, 6);
    tracked.baitTrauma[baitCategory] = clamp((tracked.baitTrauma[baitCategory] ?? 0) + 0.35, 0, 0.95);
  } else {
    tracked.escapeCount += 1;
    tracked.caution = clamp(tracked.caution + 0.09, 0.1, 0.95);
    tracked.stressHoursLeft = Math.max(tracked.stressHoursLeft, 14);
    tracked.baitTrauma[baitCategory] = clamp((tracked.baitTrauma[baitCategory] ?? 0) + 0.72, 0, 0.95);
    tracked.lineTrauma = clamp(tracked.lineTrauma + 0.45, 0, 0.95);
    if (lostGearName && (outcome === 'line_break' || outcome === 'rod_break')) {
      tracked.embeddedGear.push(lostGearName);
    }
  }

  return tracked;
}
