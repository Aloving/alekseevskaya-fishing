/**
 * Spot-level predator pressure, prey fear attenuation, and composite per-species bite rates.
 */
import {
  computeChumBonus,
  computeDepthMultiplier,
  computeHourlyActivity,
  computeSubstrateMultiplier,
  computeWeatherAndPressureMultiplier,
  getBaitMultiplier,
  getNightBlend,
} from './ecologyModifiers';
import {
  computeBaitSizeRateMultiplier,
  evaluateChumSynergy,
  evaluateNicheKeysAtSpot,
} from './nicheKeys';
import { clamp } from './rng';
import type {
  BaitDef,
  BathymetrySample,
  GroundbaitFlavorDef,
  SpeciesDef,
  WaterbodyEcosystem,
  WeatherState,
} from './types';

export * from './ecologyModifiers';
export * from './nicheKeys';

export function computePredatorActivityAtSpot(
  eco: WaterbodyEcosystem,
  speciesMap: Readonly<Record<string, SpeciesDef>>,
  sample: BathymetrySample,
  simHour: number,
  weather: WeatherState,
): number {
  let predatorActivity = 0;
  const nightBlend = getNightBlend(simHour);

  for (const cohort of eco.cohorts) {
    if (cohort.count <= 0) continue;
    const sp = speciesMap[cohort.speciesId];
    if (!sp || sp.role !== 'predator') continue;

    const act = computeHourlyActivity(sp, simHour);
    const subMult = computeSubstrateMultiplier(sp, sample.substrate, simHour);
    const weatherMult = computeWeatherAndPressureMultiplier(sp, weather);
    const shelterMult = sample.inShelter ? sp.likesSnagShelter : 1;
    const biomassFactor = clamp((cohort.count * cohort.avgWeightKg) / 35, 0.08, 1.0);
    const raidBoost =
      nightBlend > 0.2 && sp.nightRaidSubstrates[sample.substrate] !== undefined
        ? 1 + 0.85 * nightBlend
        : 1;

    predatorActivity += act * subMult * weatherMult * shelterMult * biomassFactor * raidBoost * 0.42;
  }

  for (const tf of eco.trackedFish) {
    if (!tf.alive) continue;
    const sp = speciesMap[tf.speciesId];
    if (!sp || sp.role !== 'predator') continue;
    const act = computeHourlyActivity(sp, simHour);
    const dist = Math.hypot(sample.x - tf.homeX, sample.y - tf.homeY);
    const nightRaiding =
      nightBlend > 0.2 && sp.nightRaidSubstrates[sample.substrate] !== undefined;
    if (dist <= tf.roamRadiusNorm * 2.1 || nightRaiding) {
      predatorActivity += act * 0.18;
    }
  }

  return clamp(predatorActivity, 0, 1.25);
}

export function computePredatorFearMultiplier(
  species: SpeciesDef,
  predatorActivity: number,
  coverBonus: number,
): number {
  if (species.predatorFear <= 0) return 1;
  return Math.max(
    0.15,
    1 - species.predatorFear * clamp(predatorActivity, 0, 1) * (1 - clamp(coverBonus, 0, 0.92)),
  );
}

export interface SpeciesSpotRate {
  readonly speciesId: string;
  readonly ratePerMin: number;
  readonly predatorFearMult: number;
  readonly baitMult: number;
  readonly depthMult: number;
  readonly substrateMult: number;
  readonly chumMult: number;
  readonly activityMult: number;
  readonly nicheMult?: number;
  readonly trophyBiasBonus?: number;
  readonly matchedNicheKeyId?: string | null;
}

export interface RigEcologyModifiers {
  readonly lineVisibilityMult?: number;
  readonly shynessReduction?: number;
  readonly currentBonus?: number;
  readonly chumBonusMult?: number;
}

export interface EcosystemSpeciesCounts {
  readonly cohortCounts: ReadonlyMap<string, number>;
  readonly trackedCounts: ReadonlyMap<string, number>;
}

export function buildEcosystemSpeciesCounts(eco: WaterbodyEcosystem): EcosystemSpeciesCounts {
  const cohortCounts = new Map<string, number>();
  for (const c of eco.cohorts) {
    if (c.count > 0) cohortCounts.set(c.speciesId, (cohortCounts.get(c.speciesId) ?? 0) + c.count);
  }
  const trackedCounts = new Map<string, number>();
  for (const tf of eco.trackedFish) {
    if (tf.alive) trackedCounts.set(tf.speciesId, (trackedCounts.get(tf.speciesId) ?? 0) + 1);
  }
  return { cohortCounts, trackedCounts };
}

export function evaluateSpotSpeciesRates(params: {
  eco: WaterbodyEcosystem;
  speciesCatalog: readonly SpeciesDef[];
  speciesMap: Readonly<Record<string, SpeciesDef>>;
  sample: BathymetrySample;
  hookDepthMeters: number;
  bait: BaitDef;
  lineDiameterMm: number;
  simHour: number;
  currentSimHours: number;
  currentStrength: number;
  weather: WeatherState;
  rigModifiers?: RigEcologyModifiers;
  groundbaitFlavors?: readonly GroundbaitFlavorDef[];
  precomputedCounts?: EcosystemSpeciesCounts;
}): { rates: SpeciesSpotRate[]; predatorActivity: number } {
  const {
    eco,
    speciesCatalog,
    speciesMap,
    sample,
    hookDepthMeters,
    bait,
    lineDiameterMm,
    simHour,
    currentSimHours,
    currentStrength,
    weather,
    rigModifiers,
    groundbaitFlavors,
    precomputedCounts,
  } = params;

  const predatorActivity = computePredatorActivityAtSpot(eco, speciesMap, sample, simHour, weather);
  const { cohortCounts, trackedCounts } = precomputedCounts ?? buildEcosystemSpeciesCounts(eco);

  const rates: SpeciesSpotRate[] = [];
  for (const sp of speciesCatalog) {
    const cCount = cohortCounts.get(sp.id) ?? 0;
    const tCount = trackedCounts.get(sp.id) ?? 0;
    const baitMult = cCount <= 0 && tCount <= 0 ? 0 : getBaitMultiplier(sp, bait);

    if (baitMult <= 0) {
      rates.push({
        speciesId: sp.id,
        ratePerMin: 0,
        predatorFearMult: 1,
        baitMult: 0,
        depthMult: 0,
        substrateMult: 0,
        chumMult: 1,
        activityMult: 0,
      });
      continue;
    }

    const depthMult = computeDepthMultiplier(sp, sample.depthMeters, hookDepthMeters, simHour);
    const substrateMult = computeSubstrateMultiplier(sp, sample.substrate, simHour);
    const activityMult = computeHourlyActivity(sp, simHour);
    const weatherMult = computeWeatherAndPressureMultiplier(sp, weather);
    const predatorFearMult = computePredatorFearMultiplier(sp, predatorActivity, sample.coverBonus);
    const chumRaw = computeChumBonus(sp.id, sample.x, sample.y, eco.chumPatches, currentSimHours);
    const chumSynergy = evaluateChumSynergy({
      speciesId: sp.id,
      baitId: bait.id,
      x: sample.x,
      y: sample.y,
      patches: eco.chumPatches,
      currentSimHours,
      flavors: groundbaitFlavors,
    });
    const chumMult = (1 + chumRaw * (rigModifiers?.chumBonusMult ?? 1)) * chumSynergy.rateMult;
    const nicheEval = evaluateNicheKeysAtSpot({
      activeKeys: sample.activeNicheKeys,
      speciesId: sp.id,
      x: sample.x,
      y: sample.y,
      hookDepthMeters,
      baitId: bait.id,
      simHour,
      weatherCondition: weather.condition,
      activeFlavorIds: chumSynergy.activeFlavorIds,
    });
    const baitSizeMult = computeBaitSizeRateMultiplier(sp, bait);
    const currentBonus = currentStrength > 0.25 ? 1 + (rigModifiers?.currentBonus ?? 0) * clamp(currentStrength, 0, 1) : 1;
    const currentMult = clamp(1 + (sp.likesCurrent - 0.85) * (currentStrength - 0.35) * 0.65, 0.55, 1.4) * currentBonus;
    const dropOffBonus = sample.dropOff > 0.12 ? clamp(1 + sample.dropOff * 0.9, 1, 1.38) : 1;
    const shelterMult = sample.inShelter ? sp.likesSnagShelter : 1;
    const visMult = clamp(rigModifiers?.lineVisibilityMult ?? 1, 0.45, 1.35);
    const shyFactor = clamp(1 - (rigModifiers?.shynessReduction ?? 0), 0.55, 1.0);
    const lineMult = clamp(1 - Math.max(0, lineDiameterMm - 0.15) * sp.lineShyness * 2.4 * visMult * shyFactor, 0.28, 1.0);
    const lureSpecBonus = bait.speciesBonus?.[sp.id] ?? 1.0;
    const abundanceMult = clamp(Math.log10(cCount + tCount * 2 + 1) / 1.45, 0.25, 1.35);
    const zoneMult = sample.zoneSpeciesMultipliers?.[sp.id] ?? 1;

    rates.push({
      speciesId: sp.id,
      ratePerMin: Math.max(
        0,
        sp.baseRatePerMin *
          baitMult *
          baitSizeMult *
          lureSpecBonus *
          depthMult *
          substrateMult *
          activityMult *
          weatherMult *
          predatorFearMult *
          chumMult *
          nicheEval.rateMult *
          currentMult *
          dropOffBonus *
          shelterMult *
          lineMult *
          abundanceMult *
          zoneMult,
      ),
      predatorFearMult,
      baitMult,
      depthMult,
      substrateMult,
      chumMult,
      activityMult,
      nicheMult: nicheEval.rateMult,
      trophyBiasBonus: chumSynergy.trophyBiasAdd + nicheEval.trophyBiasAdd,
      matchedNicheKeyId: nicheEval.matchedKeyId,
    });
  }

  return { rates, predatorActivity };
}
