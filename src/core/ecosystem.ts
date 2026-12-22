/**
 * Two-tier living ecosystem: age cohorts + tracked_fish with Von Bertalanffy growth,
 * predator/prey balance, baitTrauma decay, lineTrauma, and embeddedGear memory.
 * Pure TypeScript — zero DOM, zero Math.random, zero Date.now.
 */
import { createFogMask } from './bathymetry';
import { clamp, rngRange, type RngFn } from './rng';
import type {
  BaitCategory,
  CohortState,
  EncounterOutcome,
  SpeciesDef,
  TrackedFish,
  WaterbodyConfig,
  WaterbodyEcosystem,
} from './types';

export interface EcosystemTotals {
  readonly preyKg: number;
  readonly predKg: number;
  readonly totalKg: number;
  readonly capacityKg: number;
  readonly foodAvail: number;
  readonly predatorShare: number;
  readonly aliveTrackedCount: number;
}

export function lengthFromWeightKg(species: SpeciesDef, weightKg: number): number {
  const g = species.growth;
  const grams = Math.max(5, weightKg * 1000);
  return Math.round(Math.pow(grams / g.weightA, 1 / g.weightB) * 100) / 100;
}

export function weightKgFromLengthCm(species: SpeciesDef, lengthCm: number): number {
  const g = species.growth;
  const grams = g.weightA * Math.pow(Math.max(1, lengthCm), g.weightB);
  return Math.round((grams / 1000) * 1000) / 1000;
}

export function createTrackedFish(params: {
  id: string;
  waterbodyId: string;
  species: SpeciesDef;
  weightKg: number;
  x: number;
  y: number;
  nickname: string;
  rng: RngFn;
  geneticCeiling?: number;
  caution?: number;
  aggression?: number;
}): TrackedFish {
  const { id, waterbodyId, species, weightKg, x, y, nickname, rng } = params;
  const g = species.growth;
  const clampedW = clamp(weightKg, species.minWeightKg, species.maxWeightKg);
  const lengthCm = lengthFromWeightKg(species, clampedW);
  const geneticCeiling = params.geneticCeiling ?? rngRange(rng, 0.92, 1.24);
  const ageYears = clamp(
    (lengthCm / Math.max(1, g.lInfCm)) * g.maxAgeYears * 0.65,
    1.0,
    g.maxAgeYears * 0.78,
  );
  return {
    id,
    waterbodyId,
    speciesId: species.id,
    nickname: nickname || species.name,
    ageYears: Math.round(ageYears * 100) / 100,
    lengthCm,
    weightKg: Math.round(clampedW * 100) / 100,
    geneticCeiling: Math.round(geneticCeiling * 1000) / 1000,
    caution: params.caution ?? rngRange(rng, 0.25, 0.65),
    aggression: params.aggression ?? rngRange(rng, 0.25, 0.78),
    homeX: clamp(x, 0.05, 0.95),
    homeY: clamp(y, 0.05, 0.95),
    roamRadiusNorm: species.role === 'predator' ? 0.16 : 0.11,
    hunger: 0.65,
    stressHoursLeft: 0,
    escapeCount: 0,
    crCount: 0,
    baitTrauma: {},
    lineTrauma: 0,
    embeddedGear: [],
    alive: true,
  };
}

export function initWaterbodyEcosystem(
  config: WaterbodyConfig,
  speciesCatalog: readonly SpeciesDef[],
  speciesMap: Readonly<Record<string, SpeciesDef>>,
  rng: RngFn,
): WaterbodyEcosystem {
  const capacityKg = config.areaHa * config.carryingCapacityKgPerHa;
  const cohorts: CohortState[] = [];
  const trackedFish: TrackedFish[] = [];
  let seq = 1;

  for (const sp of speciesCatalog) {
    const share = config.initialSpeciesMix[sp.id] ?? 0;
    if (share <= 0) continue;
    const targetBiomass = capacityKg * 0.56 * share;

    // Split into 3 age cohorts (0+, 1+, 2+)
    const ageWeights = [
      { age: 1, biomassShare: 0.28, wFactor: 0.22 },
      { age: 2, biomassShare: 0.42, wFactor: 0.46 },
      { age: 3, biomassShare: 0.3, wFactor: 0.76 },
    ];
    for (const aw of ageWeights) {
      const avgW = Math.max(
        sp.minWeightKg,
        Math.round((sp.minWeightKg + (sp.trophyWeightKg - sp.minWeightKg) * aw.wFactor) * 1000) /
          1000,
      );
      const count = Math.max(2, Math.round((targetBiomass * aw.biomassShare) / Math.max(0.015, avgW)));
      cohorts.push({
        speciesId: sp.id,
        ageYears: aw.age,
        count,
        avgWeightKg: avgW,
      });
    }
  }

  for (const tSpec of config.starterTrophies) {
    const sp = speciesMap[tSpec.speciesId];
    if (!sp) continue;
    trackedFish.push(
      createTrackedFish({
        id: `tf_${config.id}_${seq++}`,
        waterbodyId: config.id,
        species: sp,
        weightKg: tSpec.weightKg,
        x: tSpec.x,
        y: tSpec.y,
        nickname: tSpec.nickname,
        rng,
      }),
    );
  }

  return {
    waterbodyId: config.id,
    simDay: 1,
    areaHa: config.areaHa,
    carryingCapacityKgHa: config.carryingCapacityKgPerHa,
    spawningQuality: config.spawningQuality,
    npcFishingPressure: config.npcFishingPressure,
    winterkillRisk: config.winterkillRisk,
    cohorts,
    trackedFish,
    chumPatches: [],
    fogMask: createFogMask(),
    nextEntitySeq: seq,
  };
}

export function computeEcosystemTotals(
  eco: WaterbodyEcosystem,
  speciesMap: Readonly<Record<string, SpeciesDef>>,
): EcosystemTotals {
  let preyKg = 0;
  let predKg = 0;
  let aliveTrackedCount = 0;

  for (const c of eco.cohorts) {
    if (c.count <= 0) continue;
    const sp = speciesMap[c.speciesId];
    const b = c.count * c.avgWeightKg;
    if (sp?.role === 'predator') predKg += b;
    else preyKg += b;
  }

  for (const tf of eco.trackedFish) {
    if (!tf.alive) continue;
    aliveTrackedCount++;
    const sp = speciesMap[tf.speciesId];
    if (sp?.role === 'predator') predKg += tf.weightKg;
    else preyKg += tf.weightKg;
  }

  const totalKg = preyKg + predKg;
  const capacityKg = Math.max(1, eco.areaHa * eco.carryingCapacityKgHa);
  const foodAvail = clamp(1.15 - 0.55 * (totalKg / capacityKg), 0.4, 1.18);
  const predatorShare = totalKg > 0 ? predKg / totalKg : 0;

  return {
    preyKg,
    predKg,
    totalKg,
    capacityKg,
    foodAvail,
    predatorShare,
    aliveTrackedCount,
  };
}

/**
 * Advances cohorts, Von Bertalanffy tracked_fish growth, baitTrauma decay (~7%/day),
 * and stress recovery deterministically.
 */
export function advanceEcosystemDays(
  eco: WaterbodyEcosystem,
  dtDays: number,
  speciesMap: Readonly<Record<string, SpeciesDef>>,
): void {
  if (dtDays <= 0) return;

  const steps = Math.max(1, Math.min(90, Math.ceil(dtDays)));
  const stepDays = dtDays / steps;
  const dtHours = stepDays * 24;

  for (let s = 0; s < steps; s++) {
    eco.simDay += stepDays;
    const totals = computeEcosystemTotals(eco, speciesMap);
    const dtY = stepDays / 365;

    for (const c of eco.cohorts) {
      if (c.count <= 0) continue;
      const sp = speciesMap[c.speciesId];
      if (!sp) continue;

      const harvest = eco.npcFishingPressure * 0.32 * dtY;
      let rate: number;
      if (sp.role === 'predator') {
        const preyRatio = totals.preyKg / Math.max(1, totals.predKg * 6.5);
        rate = (0.3 * clamp(preyRatio, 0.2, 1.45) - 0.2 - harvest) * dtY;
      } else {
        const predLoss = (totals.predKg * 2.1) / Math.max(15, totals.preyKg);
        const logistic = 0.52 * eco.spawningQuality * (1 - totals.totalKg / totals.capacityKg);
        rate = (logistic - predLoss * 0.35 - harvest) * dtY;
      }

      const deltaCount = Math.round(c.count * rate);
      c.count = Math.max(0, c.count + deltaCount);
    }

    // Tracked fish Von Bertalanffy growth + memory decay
    const traumaDecay = Math.pow(0.93, stepDays);
    for (const tf of eco.trackedFish) {
      if (!tf.alive) continue;
      const sp = speciesMap[tf.speciesId];
      if (!sp) continue;
      const g = sp.growth;
      const maxL = g.lInfCm * tf.geneticCeiling;
      tf.ageYears += dtY;
      const dL = g.kPerYear * totals.foodAvail * Math.max(0, maxL - tf.lengthCm) * dtY;
      tf.lengthCm = Math.min(maxL, Math.round((tf.lengthCm + dL) * 1000) / 1000);
      tf.weightKg = Math.round(weightKgFromLengthCm(sp, tf.lengthCm) * 100) / 100;

      // Decay bait trauma (~7% per game day)
      const cats = Object.keys(tf.baitTrauma) as BaitCategory[];
      for (const cat of cats) {
        const cur = tf.baitTrauma[cat];
        if (cur === undefined) continue;
        const next = cur * traumaDecay;
        if (next < 0.01) delete tf.baitTrauma[cat];
        else tf.baitTrauma[cat] = Math.round(next * 1000) / 1000;
      }

      tf.lineTrauma = tf.lineTrauma * traumaDecay;
      if (tf.lineTrauma < 0.01) tf.lineTrauma = 0;

      tf.stressHoursLeft = Math.max(0, tf.stressHoursLeft - dtHours);
      tf.hunger = clamp(tf.hunger + 0.08 * stepDays, 0, 1);

      if (tf.ageYears > g.maxAgeYears * tf.geneticCeiling) {
        tf.alive = false;
      }
    }
  }
}

export function getTrackedBaitFearMultiplier(
  tf: TrackedFish,
  baitCategory: BaitCategory,
): number {
  const trauma = tf.baitTrauma[baitCategory] ?? 0;
  const lineFear = tf.lineTrauma * 0.25;
  const stressMult = tf.stressHoursLeft > 0 ? 0.35 : 1;
  return clamp((1 - trauma * 0.85) * (1 - lineFear) * stressMult, 0.08, 1);
}

/**
 * Records catch / release / escape / line_break outcome in ecosystem memory.
 * Any escaped, line_break, or released fish is auto-promoted into tracked_fish!
 */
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

  let tracked: TrackedFish | null = null;
  if (trackedFishId) {
    tracked = eco.trackedFish.find((f) => f.id === trackedFishId) ?? null;
  }

  if (outcome === 'caught') {
    if (tracked) {
      tracked.alive = false;
      tracked.embeddedGear = [];
    } else {
      // Remove one specimen from nearest weight cohort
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
      if (bestCohort) {
        bestCohort.count = Math.max(0, bestCohort.count - 1);
      }
    }
    return tracked;
  }

  // Auto-promote escaped / line_break / rod_break / released fish to tracked_fish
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
    const prev = tracked.baitTrauma[baitCategory] ?? 0;
    tracked.baitTrauma[baitCategory] = clamp(prev + 0.35, 0, 0.95);
  } else {
    // escaped / line_break / rod_break
    tracked.escapeCount += 1;
    tracked.caution = clamp(tracked.caution + 0.09, 0.1, 0.95);
    tracked.stressHoursLeft = Math.max(tracked.stressHoursLeft, 14);
    const prev = tracked.baitTrauma[baitCategory] ?? 0;
    tracked.baitTrauma[baitCategory] = clamp(prev + 0.72, 0, 0.95);
    tracked.lineTrauma = clamp(tracked.lineTrauma + 0.45, 0, 0.95);
    if (lostGearName && (outcome === 'line_break' || outcome === 'rod_break')) {
      tracked.embeddedGear.push(lostGearName);
    }
  }

  return tracked;
}
