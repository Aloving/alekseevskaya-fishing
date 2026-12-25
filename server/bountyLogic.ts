/**
 * Server-side mirror of non-linear fish valuation and Hunter's Cabin Weekly Bounty Board.
 * Kept strictly identical to src/core/inventory/pricing.ts and src/core/bounties.ts
 * so client previews and server-authoritative payouts match 1:1.
 */
import type { ServerKeepnetFish } from './economyTypes';

export interface ServerBountyOrder {
  readonly id: string;
  readonly weekIndex: number;
  readonly tierLabel: string;
  readonly speciesId: string;
  readonly minWeightKg: number;
  readonly maxCount: number;
  readonly rewardPerFish: number;
  readonly completionBonus: number;
}

export type ServerBountyProgressMap = Record<string, Record<string, number>>;

interface BountyTemplate {
  readonly key: string;
  readonly tierLabel: string;
  readonly speciesId: string;
  readonly minWeightKg: number;
  readonly maxCount: number;
  readonly rewardPerFish: number;
}

const SLOT_1_POOL: readonly BountyTemplate[] = [
  { key: 'rudd_500', tierLabel: 'Поплавок', speciesId: 'rudd', minWeightKg: 0.5, maxCount: 10, rewardPerFish: 260 },
  { key: 'roach_450', tierLabel: 'Поплавок', speciesId: 'roach', minWeightKg: 0.45, maxCount: 8, rewardPerFish: 215 },
  { key: 'rudd_600', tierLabel: 'Поплавок', speciesId: 'rudd', minWeightKg: 0.6, maxCount: 8, rewardPerFish: 320 },
  { key: 'gudgeon_75', tierLabel: 'Поплавок', speciesId: 'gudgeon', minWeightKg: 0.075, maxCount: 10, rewardPerFish: 115 },
];

const SLOT_2_POOL: readonly BountyTemplate[] = [
  { key: 'roach_350', tierLabel: 'Зачёт', speciesId: 'roach', minWeightKg: 0.35, maxCount: 10, rewardPerFish: 155 },
  { key: 'crucian_750', tierLabel: 'Зачёт', speciesId: 'crucian', minWeightKg: 0.75, maxCount: 6, rewardPerFish: 380 },
  { key: 'silver_bream_450', tierLabel: 'Зачёт', speciesId: 'silver_bream', minWeightKg: 0.45, maxCount: 8, rewardPerFish: 230 },
  { key: 'bleak_65', tierLabel: 'Зачёт', speciesId: 'bleak', minWeightKg: 0.065, maxCount: 12, rewardPerFish: 95 },
];

const SLOT_3_POOL: readonly BountyTemplate[] = [
  { key: 'bream_1800', tierLabel: 'Донка', speciesId: 'bream', minWeightKg: 1.8, maxCount: 5, rewardPerFish: 740 },
  { key: 'tench_1000', tierLabel: 'Донка', speciesId: 'tench', minWeightKg: 1.0, maxCount: 4, rewardPerFish: 760 },
  { key: 'chub_1100', tierLabel: 'Река', speciesId: 'chub', minWeightKg: 1.1, maxCount: 5, rewardPerFish: 560 },
  { key: 'ide_1300', tierLabel: 'Река', speciesId: 'ide', minWeightKg: 1.3, maxCount: 4, rewardPerFish: 710 },
];

const SLOT_4_POOL: readonly BountyTemplate[] = [
  { key: 'pike_2300', tierLabel: 'Хищник', speciesId: 'pike', minWeightKg: 2.3, maxCount: 4, rewardPerFish: 920 },
  { key: 'perch_550', tierLabel: 'Хищник', speciesId: 'perch', minWeightKg: 0.55, maxCount: 6, rewardPerFish: 340 },
  { key: 'zander_2200', tierLabel: 'Хищник', speciesId: 'zander', minWeightKg: 2.2, maxCount: 4, rewardPerFish: 1180 },
];

const SLOT_5_POOL: readonly BountyTemplate[] = [
  { key: 'zander_4200', tierLabel: 'Трофей недели', speciesId: 'zander', minWeightKg: 4.2, maxCount: 1, rewardPerFish: 3300 },
  { key: 'carp_6000', tierLabel: 'Трофей недели', speciesId: 'carp', minWeightKg: 6.0, maxCount: 1, rewardPerFish: 4400 },
  { key: 'bream_2800', tierLabel: 'Трофей недели', speciesId: 'bream', minWeightKg: 2.8, maxCount: 2, rewardPerFish: 1650 },
  { key: 'pike_5000', tierLabel: 'Трофей недели', speciesId: 'pike', minWeightKg: 5.0, maxCount: 1, rewardPerFish: 3500 },
  { key: 'tench_1600', tierLabel: 'Трофей недели', speciesId: 'tench', minWeightKg: 1.6, maxCount: 2, rewardPerFish: 1380 },
];

const ALL_POOLS = [SLOT_1_POOL, SLOT_2_POOL, SLOT_3_POOL, SLOT_4_POOL, SLOT_5_POOL] as const;

export function computeNonlinearFishPrice(params: {
  readonly weightKg: number;
  readonly pricePerKg: number;
  readonly trophyWeightKg: number;
  readonly maxWeightKg: number;
  readonly smoked: boolean;
}): number {
  const weightKg = Math.max(0.01, params.weightKg);
  const pricePerKg = Math.max(20, params.pricePerKg);
  const trophyKg = Math.max(0.04, params.trophyWeightKg);
  const maxKg = Math.max(trophyKg * 1.15, params.maxWeightKg);
  const ratio = weightKg / trophyKg;

  let mult: number;
  let floorBonus = 0;

  if (ratio < 0.35) {
    mult = 0.55 + (ratio / 0.35) * 0.25;
  } else if (ratio < 0.65) {
    mult = 0.85 + ((ratio - 0.35) / 0.3) * 0.25;
  } else if (ratio < 1.0) {
    const t = (ratio - 0.65) / 0.35;
    mult = 1.45 + t * 0.55;
    floorBonus = Math.round(18 + t * 26);
  } else {
    const overRatio = Math.max(0, Math.min(1, (weightKg - trophyKg) / Math.max(0.05, maxKg - trophyKg)));
    mult = 2.05 + overRatio * 0.65;
    floorBonus = Math.round(35 + Math.sqrt(trophyKg) * 65);
  }

  const basePrice = Math.max(5, Math.round(weightKg * pricePerKg * mult + floorBonus));
  const smokedMult = params.smoked ? 1.35 : 1.0;
  return Math.max(5, Math.round(basePrice * smokedMult));
}

export function getServerGameWeekIndex(simDay: number): number {
  const safeDay = Number.isFinite(simDay) ? Math.max(1, Math.min(100_000, Math.floor(simDay))) : 1;
  return Math.floor((safeDay - 1) / 7) + 1;
}

export function getServerWeekKey(weekIndex: number): string {
  return `w${Math.max(1, Math.floor(weekIndex))}`;
}

export function getServerWeeklyBounties(simDay: number): ServerBountyOrder[] {
  const weekIndex = getServerGameWeekIndex(simDay);
  const w0 = weekIndex - 1;
  return ALL_POOLS.map((pool, slotIdx) => {
    const pickIdx = w0 % pool.length;
    const tpl = pool[pickIdx]!;
    return {
      id: `w${weekIndex}_s${slotIdx + 1}_${tpl.key}`,
      weekIndex,
      tierLabel: tpl.tierLabel,
      speciesId: tpl.speciesId,
      minWeightKg: tpl.minWeightKg,
      maxCount: tpl.maxCount,
      rewardPerFish: tpl.rewardPerFish,
      completionBonus: Math.round(tpl.rewardPerFish * tpl.maxCount * 0.2),
    };
  });
}

export function doesServerFishMatchOpenBounty(
  fish: ServerKeepnetFish,
  simDay: number,
  progress: ServerBountyProgressMap | undefined,
): boolean {
  if (fish.smoked) return false;
  const weekIndex = getServerGameWeekIndex(simDay);
  const wk = progress?.[getServerWeekKey(weekIndex)];
  for (const o of getServerWeeklyBounties(simDay)) {
    if (o.speciesId !== fish.speciesId || fish.weightKg + 1e-6 < o.minWeightKg) continue;
    if ((wk?.[o.id] ?? 0) < o.maxCount) return true;
  }
  return false;
}

export function cloneBountyProgress(raw: ServerBountyProgressMap | undefined): ServerBountyProgressMap {
  const out: ServerBountyProgressMap = {};
  if (!raw) return out;
  for (const [wk, orders] of Object.entries(raw)) {
    if (!orders || typeof orders !== 'object') continue;
    const clean: Record<string, number> = {};
    for (const [oid, val] of Object.entries(orders)) {
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        clean[oid] = Math.floor(val);
      }
    }
    if (Object.keys(clean).length > 0) out[wk] = clean;
  }
  return out;
}
