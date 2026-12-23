/**
 * Pure environmental & tackle ecological multipliers:
 * soft bait matrix, depth horizon & night shift, substrate, weather/pressure, snags, and chum.
 */
import { isHookInsideSnag } from './bathymetry';
import { clamp } from './rng';
import type {
  BaitDef,
  ChumPatch,
  HookOrToolDef,
  RigType,
  Snag3D,
  SpeciesDef,
  SubstrateType,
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
  const targetHook = profile.bottomOnly ? Math.min(waterDepthMeters, shiftedPref) : shiftedPref;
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
  return nightVal === undefined ? base : base + (nightVal - base) * nightBlend;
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
  const devPenalty = clamp(1 - (deviation / 25) * species.pressureSensitivity * 0.65, 0.35, 1.1);
  const jumpPenalty =
    Math.abs(weather.pressureDelta6h) > 6
      ? clamp(1 - ((Math.abs(weather.pressureDelta6h) - 6) / 15) * species.pressureSensitivity * 0.55, 0.3, 1)
      : 1;
  return clamp(condMult * devPenalty * jumpPenalty, 0.15, 1.35);
}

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
