/**
 * Pure deterministic niche keys, bait-size selectivity, and groundbait-flavor synergy evaluators.
 * Zero DOM/Canvas/RNG/Date dependencies; 100% data-driven from JSON catalogs.
 */
import { clamp } from './rng';
import type {
  BaitDef,
  BaitSize,
  ChumPatch,
  GroundbaitFlavorDef,
  NicheKeyDef,
  SpeciesDef,
  WeatherCondition,
} from './types';

export const BAIT_SIZE_TROPHY_BIAS: Readonly<Record<BaitSize, number>> = {
  small: 0,
  medium: 0.03,
  large: 0.13,
  xlarge: 0.22,
};

export function getBaitSizeTrophyBias(bait: BaitDef): number {
  return bait.baitSize ? BAIT_SIZE_TROPHY_BIAS[bait.baitSize] : 0;
}

/**
 * Physical mouth/bait size compatibility multiplier:
 * Small-mouthed prey species (bleak, gudgeon) struggle with large/xlarge baits unless
 * the species explicitly declares an override for that bait ID.
 */
export function computeBaitSizeRateMultiplier(species: SpeciesDef, bait: BaitDef): number {
  const size = bait.baitSize;
  if (!size || size === 'small' || size === 'medium') return 1;
  if (species.baitProfile.baitOverrides[bait.id] !== undefined) return 1;

  if (species.maxWeightKg <= 0.2) {
    return size === 'xlarge' ? 0.22 : 0.45;
  }
  if (species.maxWeightKg <= 1.4 && size === 'xlarge') {
    return 0.6;
  }
  return 1;
}

export function isHourInWindow(simHour: number, window: readonly [number, number]): boolean {
  const h = ((simHour % 24) + 24) % 24;
  const [start, end] = window;
  if (start === end) return true;
  return start < end ? h >= start && h <= end : h >= start || h <= end;
}

export interface ChumSynergyResult {
  readonly rateMult: number;
  readonly trophyBiasAdd: number;
  readonly activeFlavorIds: readonly string[];
}

export function evaluateChumSynergy(params: {
  readonly speciesId: string;
  readonly baitId: string;
  readonly x: number;
  readonly y: number;
  readonly patches: readonly ChumPatch[];
  readonly currentSimHours: number;
  readonly flavors?: readonly GroundbaitFlavorDef[];
}): ChumSynergyResult {
  const { speciesId, baitId, x, y, patches, currentSimHours, flavors } = params;
  let rateAdd = 0;
  let trophyAdd = 0;
  const activeFlavorIds: string[] = [];

  for (const patch of patches) {
    const ageHours = currentSimHours - patch.createdAtHours;
    if (ageHours < 0 || ageHours >= patch.durationGameHours) continue;
    const dist = Math.hypot(x - patch.x, y - patch.y);
    if (dist > patch.radiusNorm) continue;

    const spatial = 1 - dist / Math.max(0.001, patch.radiusNorm);
    const decay = Math.exp(-ageHours / Math.max(0.5, patch.durationGameHours * 0.6));
    const strength = (0.45 + 0.55 * spatial) * decay;
    const isTarget = patch.targetSpecies.includes(speciesId);

    if (patch.flavorId) {
      activeFlavorIds.push(patch.flavorId);
    }

    // "Match the hatch": feeding with the same organic bait that is on the hook
    if (patch.additiveBaitId && patch.additiveBaitId === baitId && isTarget) {
      rateAdd += 0.16 * strength;
      trophyAdd += 0.06 * strength;
    }

    // Recognizable flavor + target species + synergistic bait combo
    if (patch.flavorId && flavors) {
      const fl = flavors.find((f) => f.id === patch.flavorId);
      if (fl && fl.targetSpecies.includes(speciesId)) {
        const baitMatches = fl.synergyBaits?.includes(baitId) ?? false;
        if (baitMatches) {
          rateAdd += 0.24 * strength;
          trophyAdd += (fl.trophyBiasAdd ?? 0.11) * strength;
        } else {
          trophyAdd += (fl.trophyBiasAdd ?? 0.06) * 0.35 * strength;
        }
      }
    }
  }

  return {
    rateMult: clamp(1 + rateAdd, 1, 1.48),
    trophyBiasAdd: clamp(trophyAdd, 0, 0.24),
    activeFlavorIds,
  };
}

export interface NicheKeyEvalResult {
  readonly rateMult: number;
  readonly trophyBiasAdd: number;
  readonly matchedKeyId: string | null;
}

export function evaluateNicheKeysAtSpot(params: {
  readonly activeKeys: readonly NicheKeyDef[] | undefined;
  readonly speciesId: string;
  readonly x: number;
  readonly y: number;
  readonly hookDepthMeters: number;
  readonly baitId: string;
  readonly simHour: number;
  readonly weatherCondition: WeatherCondition;
  readonly activeFlavorIds: readonly string[];
}): NicheKeyEvalResult {
  const {
    activeKeys,
    speciesId,
    x,
    y,
    hookDepthMeters,
    baitId,
    simHour,
    weatherCondition,
    activeFlavorIds,
  } = params;
  if (!activeKeys || activeKeys.length === 0) {
    return { rateMult: 1, trophyBiasAdd: 0, matchedKeyId: null };
  }

  let bestRate = 1;
  let bestTrophy = 0;
  let matchedKeyId: string | null = null;

  for (const key of activeKeys) {
    if (key.speciesId !== speciesId) continue;
    if (!key.preferredBaits.includes(baitId)) continue;

    const dx = (x - key.x) / Math.max(0.01, key.rx);
    const dy = (y - key.y) / Math.max(0.01, key.ry);
    const dist = Math.hypot(dx, dy);
    if (dist >= 1) continue;

    const [minH, maxH] = key.hookDepthRange;
    if (hookDepthMeters < minH || hookDepthMeters > maxH) continue;

    if (key.timeWindow && !isHourInWindow(simHour, key.timeWindow)) continue;
    if (key.weatherConditions && key.weatherConditions.length > 0 && !key.weatherConditions.includes(weatherCondition)) {
      continue;
    }

    const plateau = clamp((1 - dist) * (1 - dist) * (3 - 2 * (1 - dist)) * 1.5, 0.35, 1);
    const flavorSynergy =
      key.synergyFlavors && key.synergyFlavors.some((fid) => activeFlavorIds.includes(fid))
        ? 1.18
        : 1.0;

    const rate = (1 + (key.rateMultiplier - 1) * plateau) * flavorSynergy;
    const trophy = key.trophyBiasBonus * plateau * (flavorSynergy > 1 ? 1.2 : 1.0);
    if (rate > bestRate || trophy > bestTrophy) {
      bestRate = Math.max(bestRate, rate);
      bestTrophy = Math.max(bestTrophy, trophy);
      matchedKeyId = key.id;
    }
  }

  return {
    rateMult: clamp(bestRate, 1, 2.5),
    trophyBiasAdd: clamp(bestTrophy, 0, 0.45),
    matchedKeyId,
  };
}
