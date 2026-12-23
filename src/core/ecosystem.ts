/**
 * Two-tier living ecosystem: age cohorts + tracked_fish with Von Bertalanffy growth,
 * carrying capacity (foodAvail), and predator/prey population dynamics.
 */
import { createFogMask } from './bathymetry';
import { clamp, rngRange, type RngFn } from './rng';
import type {
  BaitCategory,
  CohortState,
  SpeciesDef,
  TrackedFish,
  WaterbodyConfig,
  WaterbodyEcosystem,
} from './types';

export { getTrackedBaitFearMultiplier, recordFishOutcome } from './ecosystemMemory';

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
  return Math.round(Math.pow(Math.max(5, weightKg * 1000) / g.weightA, 1 / g.weightB) * 100) / 100;
}

export function weightKgFromLengthCm(species: SpeciesDef, lengthCm: number): number {
  const g = species.growth;
  return Math.round(((g.weightA * Math.pow(Math.max(1, lengthCm), g.weightB)) / 1000) * 1000) / 1000;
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
  const ageYears = clamp((lengthCm / Math.max(1, g.lInfCm)) * g.maxAgeYears * 0.65, 1.0, g.maxAgeYears * 0.78);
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
    const liveBaitCap = sp.canBeLiveBait ? sp.liveBaitMaxWeightKg : undefined;
    if (liveBaitCap !== undefined && liveBaitCap > sp.minWeightKg) {
      const fryAvgW = Math.max(
        sp.minWeightKg,
        Math.round((sp.minWeightKg + (liveBaitCap - sp.minWeightKg) * 0.55) * 1000) / 1000,
      );
      cohorts.push({
        speciesId: sp.id,
        ageYears: 0.5,
        count: Math.max(4, Math.round((targetBiomass * 0.14) / Math.max(0.015, fryAvgW))),
        avgWeightKg: fryAvgW,
      });
    }
    const tiers = liveBaitCap !== undefined
      ? [
          { age: 1, biomassShare: 0.22, wFactor: 0.22 },
          { age: 2, biomassShare: 0.38, wFactor: 0.46 },
          { age: 3, biomassShare: 0.26, wFactor: 0.76 },
        ]
      : [
          { age: 1, biomassShare: 0.28, wFactor: 0.22 },
          { age: 2, biomassShare: 0.42, wFactor: 0.46 },
          { age: 3, biomassShare: 0.3, wFactor: 0.76 },
        ];
    for (const aw of tiers) {
      const avgW = Math.max(
        sp.minWeightKg,
        Math.round((sp.minWeightKg + (sp.trophyWeightKg - sp.minWeightKg) * aw.wFactor) * 1000) / 1000,
      );
      cohorts.push({
        speciesId: sp.id,
        ageYears: aw.age,
        count: Math.max(2, Math.round((targetBiomass * aw.biomassShare) / Math.max(0.015, avgW))),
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
    const b = c.count * c.avgWeightKg;
    if (speciesMap[c.speciesId]?.role === 'predator') predKg += b;
    else preyKg += b;
  }

  for (const tf of eco.trackedFish) {
    if (!tf.alive) continue;
    aliveTrackedCount++;
    if (speciesMap[tf.speciesId]?.role === 'predator') predKg += tf.weightKg;
    else preyKg += tf.weightKg;
  }

  const totalKg = preyKg + predKg;
  const capacityKg = Math.max(1, eco.areaHa * eco.carryingCapacityKgHa);
  return {
    preyKg,
    predKg,
    totalKg,
    capacityKg,
    foodAvail: clamp(1.15 - 0.55 * (totalKg / capacityKg), 0.4, 1.18),
    predatorShare: totalKg > 0 ? predKg / totalKg : 0,
    aliveTrackedCount,
  };
}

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
      const rate =
        sp.role === 'predator'
          ? (0.3 * clamp(totals.preyKg / Math.max(1, totals.predKg * 6.5), 0.2, 1.45) - 0.2 - harvest) * dtY
          : (0.52 * eco.spawningQuality * (1 - totals.totalKg / totals.capacityKg) -
              ((totals.predKg * 2.1) / Math.max(15, totals.preyKg)) * 0.35 -
              harvest) *
            dtY;
      c.count = Math.max(0, c.count + Math.round(c.count * rate));
    }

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

      for (const cat of Object.keys(tf.baitTrauma) as BaitCategory[]) {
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

      if (tf.ageYears > g.maxAgeYears * tf.geneticCeiling) tf.alive = false;
    }
  }
}
