/**
 * Soft bait matrix, depth horizon & night predator shift, predator fear,
 * snag probability (strictly 0 above snag), groundbait chum bonus, and per-species bite rates.
 * Pure TypeScript — zero DOM, zero Math.random, zero Date.now.
 */
import { isHookInsideSnag } from './bathymetry';
import { clamp } from './rng';
import type {
  BaitDef,
  BathymetrySample,
  ChumPatch,
  HookOrToolDef,
  RigType,
  Snag3D,
  SpeciesDef,
  SubstrateType,
  WaterbodyEcosystem,
  WeatherState,
} from './types';

export const RIG_SNAG_FACTOR: Readonly<Record<RigType, number>> = {
  float: 0.25,
  feeder: 0.9,
  spin: 1.2,
};

export function isNightHour(simHour: number): boolean {
  const h = ((simHour % 24) + 24) % 24;
  return h >= 21 || h < 4.5;
}

export function getNightBlend(simHour: number): number {
  const h = ((simHour % 24) + 24) % 24;
  if (h >= 22 || h < 4) return 1;
  if (h >= 20 && h < 22) return (h - 20) / 2;
  if (h >= 4 && h < 6) return 1 - (h - 4) / 2;
  return 0;
}

/**
 * Two-tier soft bait matrix:
 * 1) exact override in baitOverrides[bait.id]
 * 2) category coefficient in categoryAffinity[bait.category]
 * 3) organic fallback for edible baits (0 for unsuitable artificial lures)
 */
export function getBaitMultiplier(species: SpeciesDef, bait: BaitDef): number {
  const override = species.baitProfile.baitOverrides[bait.id];
  if (override !== undefined) return override;

  const catMult = species.baitProfile.categoryAffinity[bait.category];
  if (catMult !== undefined && catMult > 0) return catMult;

  return bait.isOrganic ? species.baitProfile.organicFallback : 0;
}

export function computeDepthMultiplier(
  species: SpeciesDef,
  waterDepthMeters: number,
  hookDepthMeters: number,
  simHour: number,
): number {
  const profile = species.depthProfile;
  const nightBlend = getNightBlend(simHour);
  const [minW, maxW] = profile.waterDepthRange;

  let waterRangeMult = 1;
  if (waterDepthMeters < minW) {
    waterRangeMult = Math.max(0.12, 1 - (minW - waterDepthMeters) * 0.7);
  } else if (waterDepthMeters > maxW) {
    waterRangeMult = Math.max(0.18, 1 - (waterDepthMeters - maxW) * 0.35);
  }

  const shiftedPref = clamp(
    profile.preferredHookDepth + profile.nightDepthShiftMeters * nightBlend,
    0.25,
    Math.max(0.35, waterDepthMeters),
  );

  // Bottom-dwelling species prefer hook near the bottom when water depth fits
  const targetHook = profile.bottomOnly
    ? Math.min(waterDepthMeters, shiftedPref)
    : shiftedPref;

  const diff = Math.abs(hookDepthMeters - targetHook);
  const sigma = Math.max(0.25, profile.depthSigmaMeters);
  let horizMult = Math.exp(-(diff * diff) / (2 * sigma * sigma));

  if (profile.bottomOnly && waterDepthMeters - hookDepthMeters > 0.65) {
    horizMult *= 0.25;
  }

  return clamp(waterRangeMult * Math.max(0.08, horizMult), 0.02, 1.3);
}

export function computeSubstrateMultiplier(
  species: SpeciesDef,
  substrate: SubstrateType,
  simHour: number,
): number {
  const base = species.substrates[substrate] ?? 1;
  const nightBlend = getNightBlend(simHour);
  if (nightBlend <= 0) return base;

  const nightVal = species.nightRaidSubstrates[substrate];
  if (nightVal === undefined) return base;
  return base + (nightVal - base) * nightBlend;
}

export function computeHourlyActivity(species: SpeciesDef, simHour: number): number {
  const h = ((simHour % 24) + 24) % 24;
  const i0 = Math.floor(h) % 24;
  const i1 = (i0 + 1) % 24;
  const frac = h - Math.floor(h);
  const a0 = species.hourlyActivity[i0] ?? 0.5;
  const a1 = species.hourlyActivity[i1] ?? a0;
  return a0 + (a1 - a0) * frac;
}

export function computeWeatherAndPressureMultiplier(
  species: SpeciesDef,
  weather: WeatherState,
): number {
  const condMult = species.weatherAffinity[weather.condition] ?? 0.85;
  const deviation = Math.abs(weather.pressureMmHg - species.idealPressureMmHg);
  const pressureDevPenalty = clamp(1 - (deviation / 25) * species.pressureSensitivity * 0.65, 0.35, 1.1);
  const jumpPenalty = Math.abs(weather.pressureDelta6h) > 6
    ? clamp(1 - ((Math.abs(weather.pressureDelta6h) - 6) / 15) * species.pressureSensitivity * 0.55, 0.3, 1)
    : 1;
  return clamp(condMult * pressureDevPenalty * jumpPenalty, 0.15, 1.35);
}

/**
 * Snag probability strictly equals 0 when hook is above snag top (`hookDepth < waterDepth - heightAboveBottom`).
 */
export function computeSnagProbability(
  snag: Snag3D,
  waterDepthMeters: number,
  hookDepthMeters: number,
  rigType: RigType,
  hookDef: HookOrToolDef | null,
  distToSnagCenter: number,
): number {
  if (distToSnagCenter > snag.radiusNorm) return 0;
  if (!isHookInsideSnag(hookDepthMeters, waterDepthMeters, snag)) return 0;

  const snagTopDepth = waterDepthMeters - snag.heightAboveBottomMeters;
  const penetration = clamp(
    (hookDepthMeters - snagTopDepth) / Math.max(0.15, snag.heightAboveBottomMeters),
    0,
    1,
  );
  const radial = clamp(1 - distToSnagCenter / Math.max(0.001, snag.radiusNorm), 0.15, 1);
  const kRig = RIG_SNAG_FACTOR[rigType];
  const kHook = hookDef?.weedless ? (hookDef.snagFactor ?? 0.35) : 1.0;
  return clamp(snag.density * kRig * kHook * (0.4 + 0.6 * penetration) * radial, 0, 0.95);
}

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

    // Night predators (like zander) raid shallow sand/shell edges intensely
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
  const clampedPred = clamp(predatorActivity, 0, 1);
  const clampedCover = clamp(coverBonus, 0, 0.92);
  return Math.max(0.15, 1 - species.predatorFear * clampedPred * (1 - clampedCover));
}

export function computeChumBonus(
  speciesId: string,
  x: number,
  y: number,
  patches: readonly ChumPatch[],
  currentSimHours: number,
): number {
  let bonus = 0;
  for (const patch of patches) {
    const ageHours = currentSimHours - patch.createdAtHours;
    if (ageHours < 0 || ageHours >= patch.durationGameHours) continue;

    const dist = Math.hypot(x - patch.x, y - patch.y);
    if (dist > patch.radiusNorm) continue;

    const spatial = 1 - dist / Math.max(0.001, patch.radiusNorm);
    const timeDecay = Math.exp(-ageHours / Math.max(0.5, patch.durationGameHours * 0.55));
    const speciesAffinity = patch.targetSpecies.includes(speciesId) ? 1.0 : 0.22;
    bonus += patch.baseBonus * speciesAffinity * (0.4 + 0.6 * spatial) * timeDecay;
  }
  return clamp(bonus, 0, 1.4);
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
  } = params;

  const predatorActivity = computePredatorActivityAtSpot(
    eco,
    speciesMap,
    sample,
    simHour,
    weather,
  );

  // Sum population counts per species
  const cohortCounts = new Map<string, number>();
  for (const c of eco.cohorts) {
    if (c.count > 0) {
      cohortCounts.set(c.speciesId, (cohortCounts.get(c.speciesId) ?? 0) + c.count);
    }
  }
  const trackedCounts = new Map<string, number>();
  for (const tf of eco.trackedFish) {
    if (tf.alive) {
      trackedCounts.set(tf.speciesId, (trackedCounts.get(tf.speciesId) ?? 0) + 1);
    }
  }

  const rates: SpeciesSpotRate[] = [];

  for (const sp of speciesCatalog) {
    const cCount = cohortCounts.get(sp.id) ?? 0;
    const tCount = trackedCounts.get(sp.id) ?? 0;

    // T-05 invariant: depleted species has strictly 0 bite rate
    if (cCount <= 0 && tCount <= 0) {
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

    const baitMult = getBaitMultiplier(sp, bait);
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
    const predatorFearMult = computePredatorFearMultiplier(
      sp,
      predatorActivity,
      sample.coverBonus,
    );
    const chumBonus = computeChumBonus(sp.id, sample.x, sample.y, eco.chumPatches, currentSimHours);
    const chumMult = 1 + chumBonus;

    // Current affinity (high-current fish like chub/ide thrive at river bridge)
    const flowDelta = currentStrength - 0.35;
    const currentMult = clamp(1 + (sp.likesCurrent - 0.85) * flowDelta * 0.65, 0.55, 1.4);

    // Drop-off (бровка) bonus & snag shelter bonus
    const dropOffBonus = sample.dropOff > 0.12 ? clamp(1 + sample.dropOff * 0.9, 1, 1.38) : 1;
    const shelterMult = sample.inShelter ? sp.likesSnagShelter : 1;

    // Line shyness penalty for thick lines (0.14–0.16mm is subtle; 0.28mm scares cautious fish)
    const lineExcess = Math.max(0, lineDiameterMm - 0.16);
    const lineMult = clamp(1 - lineExcess * sp.lineShyness * 2.4, 0.28, 1.0);

    // Population abundance scaling
    const abundanceMult = clamp(Math.log10(cCount + tCount * 2 + 1) / 1.45, 0.25, 1.35);

    const ratePerMin =
      sp.baseRatePerMin *
      baitMult *
      depthMult *
      substrateMult *
      activityMult *
      weatherMult *
      predatorFearMult *
      chumMult *
      currentMult *
      dropOffBonus *
      shelterMult *
      lineMult *
      abundanceMult;

    rates.push({
      speciesId: sp.id,
      ratePerMin: Math.max(0, ratePerMin),
      predatorFearMult,
      baitMult,
      depthMult,
      substrateMult,
      chumMult,
      activityMult,
    });
  }

  return { rates, predatorActivity };
}
