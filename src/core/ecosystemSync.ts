/**
 * Pure helper to apply authoritative shared waterbody pool updates from the server
 * while preserving client-only exploration state (fogMask) and local chum patches.
 * Zero DOM, zero Math.random, zero Date.now.
 */
import type { CohortState, TrackedFish, WaterbodyEcosystem } from './types';

export interface SharedWaterbodyPoolPayload {
  readonly waterbodyId: string;
  readonly simDay: number;
  readonly cohorts: readonly CohortState[];
  readonly trackedFish: readonly TrackedFish[];
}

export function applySharedWaterbodyPool(
  eco: WaterbodyEcosystem,
  pool: SharedWaterbodyPoolPayload,
): void {
  if (Number.isFinite(pool.simDay) && pool.simDay > 0) {
    eco.simDay = pool.simDay;
  }
  if (Array.isArray(pool.cohorts)) {
    eco.cohorts = pool.cohorts.map((c) => ({ ...c }));
  }
  if (Array.isArray(pool.trackedFish)) {
    eco.trackedFish = pool.trackedFish.map((tf) => ({
      ...tf,
      baitTrauma: { ...tf.baitTrauma },
      embeddedGear: [...tf.embeddedGear],
    }));
  }
}
