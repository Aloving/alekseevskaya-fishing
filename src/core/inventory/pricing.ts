/**
 * Pure non-linear Russian Fishing 1.6 fish valuation ("Мелочь / Стандарт / Зачёт / Трофей").
 * Rewards trophy & keeper catches across all species (including rudd, roach, bleak, gudgeon)
 * while keeping small undersized fish modest (encouraging live bait, ukha, or catch-and-release).
 */
import { clamp } from '../rng';
import type { KeepnetFish, SpeciesDef } from '../types';

export type FishGrade = 'small' | 'standard' | 'keeper' | 'trophy';

export interface FishValuation {
  readonly grade: FishGrade;
  readonly gradeLabelRu: string;
  readonly basePrice: number;
  readonly finalPrice: number;
}

export function computeFishValuation(params: {
  readonly weightKg: number;
  readonly pricePerKg: number;
  readonly trophyWeightKg: number;
  readonly maxWeightKg: number;
  readonly smoked: boolean;
}): FishValuation {
  const weightKg = Math.max(0.01, params.weightKg);
  const pricePerKg = Math.max(20, params.pricePerKg);
  const trophyKg = Math.max(0.04, params.trophyWeightKg);
  const maxKg = Math.max(trophyKg * 1.15, params.maxWeightKg);
  const ratio = weightKg / trophyKg;

  let grade: FishGrade;
  let gradeLabelRu: string;
  let mult: number;
  let floorBonus = 0;

  if (ratio < 0.35) {
    grade = 'small';
    gradeLabelRu = 'Мелочь';
    mult = 0.55 + (ratio / 0.35) * 0.25;
  } else if (ratio < 0.65) {
    grade = 'standard';
    gradeLabelRu = 'Обычная';
    mult = 0.85 + ((ratio - 0.35) / 0.3) * 0.25;
  } else if (ratio < 1.0) {
    grade = 'keeper';
    gradeLabelRu = 'Зачёт';
    const t = (ratio - 0.65) / 0.35;
    mult = 1.45 + t * 0.55;
    floorBonus = Math.round(18 + t * 26);
  } else {
    grade = 'trophy';
    gradeLabelRu = 'Трофей';
    const overRatio = clamp((weightKg - trophyKg) / Math.max(0.05, maxKg - trophyKg), 0, 1);
    mult = 2.05 + overRatio * 0.65;
    floorBonus = Math.round(35 + Math.sqrt(trophyKg) * 65);
  }

  const basePrice = Math.max(5, Math.round(weightKg * pricePerKg * mult + floorBonus));
  const smokedMult = params.smoked ? 1.35 : 1.0;
  const finalPrice = Math.max(5, Math.round(basePrice * smokedMult));

  return { grade, gradeLabelRu, basePrice, finalPrice };
}

export function evaluateKeepnetFishPrice(
  fish: Pick<KeepnetFish, 'weightKg' | 'smoked'>,
  species: Pick<SpeciesDef, 'pricePerKg' | 'trophyWeightKg' | 'maxWeightKg'> | undefined,
): FishValuation {
  return computeFishValuation({
    weightKg: fish.weightKg,
    pricePerKg: species?.pricePerKg ?? 100,
    trophyWeightKg: species?.trophyWeightKg ?? 1.0,
    maxWeightKg: species?.maxWeightKg ?? 2.0,
    smoked: fish.smoked,
  });
}
