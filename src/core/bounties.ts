/**
 * Deterministic Hunter's Cabin Weekly Bounty Board ("Доска объявлений недели").
 * Rotates every 7 in-game days (simDay 1..7 -> week 1, 8..14 -> week 2, etc.)
 * with per-order delivery limits, trophy/keeper weight thresholds, and +20% completion bonus.
 */
import type { GameState, KeepnetFish } from './types';

export interface BountyOrder {
  readonly id: string;
  readonly weekIndex: number;
  readonly tierLabel: string;
  readonly speciesId: string;
  readonly minWeightKg: number;
  readonly maxCount: number;
  readonly rewardPerFish: number;
  readonly completionBonus: number;
  readonly customerNote: string;
}

export type BountyProgressMap = Record<string, Record<string, number>>;

interface BountyTemplate {
  readonly key: string;
  readonly tierLabel: string;
  readonly speciesId: string;
  readonly minWeightKg: number;
  readonly maxCount: number;
  readonly rewardPerFish: number;
  readonly customerNote: string;
}

const SLOT_1_POOL: readonly BountyTemplate[] = [
  { key: 'rudd_500', tierLabel: 'Поплавок', speciesId: 'rudd', minWeightKg: 0.5, maxCount: 10, rewardPerFish: 260, customerNote: 'Трактир у станицы берёт крупную краснопёрку на вяление' },
  { key: 'roach_450', tierLabel: 'Поплавок', speciesId: 'roach', minWeightKg: 0.45, maxCount: 8, rewardPerFish: 215, customerNote: 'Заказ от егеря на отборную хопёрскую плотву' },
  { key: 'rudd_600', tierLabel: 'Поплавок', speciesId: 'rudd', minWeightKg: 0.6, maxCount: 8, rewardPerFish: 320, customerNote: 'Коллекционная трофейная краснопёрка для гостей базы' },
  { key: 'gudgeon_75', tierLabel: 'Поплавок', speciesId: 'gudgeon', minWeightKg: 0.075, maxCount: 10, rewardPerFish: 115, customerNote: 'Царская уха: требуются самые крупные пескари' },
];

const SLOT_2_POOL: readonly BountyTemplate[] = [
  { key: 'roach_350', tierLabel: 'Зачёт', speciesId: 'roach', minWeightKg: 0.35, maxCount: 10, rewardPerFish: 155, customerNote: 'Свежая зачётная плотва на засолку к выходным' },
  { key: 'crucian_750', tierLabel: 'Зачёт', speciesId: 'crucian', minWeightKg: 0.75, maxCount: 6, rewardPerFish: 380, customerNote: 'Сковородные караси в сметане — хит недели в станице' },
  { key: 'silver_bream_450', tierLabel: 'Зачёт', speciesId: 'silver_bream', minWeightKg: 0.45, maxCount: 8, rewardPerFish: 230, customerNote: 'Жирная осенняя густера на сушку' },
  { key: 'bleak_65', tierLabel: 'Зачёт', speciesId: 'bleak', minWeightKg: 0.065, maxCount: 12, rewardPerFish: 95, customerNote: 'Крупная серебристая уклейка под шпроты' },
];

const SLOT_3_POOL: readonly BountyTemplate[] = [
  { key: 'bream_1800', tierLabel: 'Донка', speciesId: 'bream', minWeightKg: 1.8, maxCount: 5, rewardPerFish: 740, customerNote: 'Отборные лещи с бровки для праздничного стола' },
  { key: 'tench_1000', tierLabel: 'Донка', speciesId: 'tench', minWeightKg: 1.0, maxCount: 4, rewardPerFish: 760, customerNote: 'Редкий золотистый линь из тихих затонов' },
  { key: 'chub_1100', tierLabel: 'Река', speciesId: 'chub', minWeightKg: 1.1, maxCount: 5, rewardPerFish: 560, customerNote: 'Речной голавль с перекатов Хопра' },
  { key: 'ide_1300', tierLabel: 'Река', speciesId: 'ide', minWeightKg: 1.3, maxCount: 4, rewardPerFish: 710, customerNote: 'Крупный язь — гордость станичных рыбаков' },
];

const SLOT_4_POOL: readonly BountyTemplate[] = [
  { key: 'pike_2300', tierLabel: 'Хищник', speciesId: 'pike', minWeightKg: 2.3, maxCount: 4, rewardPerFish: 920, customerNote: 'Нужна крупная щука на фаршировку к ярмарке' },
  { key: 'perch_550', tierLabel: 'Хищник', speciesId: 'perch', minWeightKg: 0.55, maxCount: 6, rewardPerFish: 340, customerNote: 'Горбачи-окуни — лучший бульон для тройной ухи' },
  { key: 'zander_2200', tierLabel: 'Хищник', speciesId: 'zander', minWeightKg: 2.2, maxCount: 4, rewardPerFish: 1180, customerNote: 'Ночной судак с ракушечных ям' },
];

const SLOT_5_POOL: readonly BountyTemplate[] = [
  { key: 'zander_4200', tierLabel: 'Трофей недели', speciesId: 'zander', minWeightKg: 4.2, maxCount: 1, rewardPerFish: 3300, customerNote: 'Клыкастый гигант с глубинной бровки' },
  { key: 'carp_6000', tierLabel: 'Трофей недели', speciesId: 'carp', minWeightKg: 6.0, maxCount: 1, rewardPerFish: 4400, customerNote: 'Рекордный карп — главная награда Дома охотника' },
  { key: 'bream_2800', tierLabel: 'Трофей недели', speciesId: 'bream', minWeightKg: 2.8, maxCount: 2, rewardPerFish: 1650, customerNote: 'Трофейный бронзовый лещ для доски почёта' },
  { key: 'pike_5000', tierLabel: 'Трофей недели', speciesId: 'pike', minWeightKg: 5.0, maxCount: 1, rewardPerFish: 3500, customerNote: 'Трофейная щука-крокодил из коряжника' },
  { key: 'tench_1600', tierLabel: 'Трофей недели', speciesId: 'tench', minWeightKg: 1.6, maxCount: 2, rewardPerFish: 1380, customerNote: 'Трофейный линь — редчайший экземпляр станицы' },
];

const ALL_POOLS = [SLOT_1_POOL, SLOT_2_POOL, SLOT_3_POOL, SLOT_4_POOL, SLOT_5_POOL] as const;

export function getGameWeekIndex(simDay: number): number {
  const safeDay = Number.isFinite(simDay) ? Math.max(1, Math.floor(simDay)) : 1;
  return Math.floor((safeDay - 1) / 7) + 1;
}

export function getWeekKey(weekIndex: number): string {
  return `w${Math.max(1, Math.floor(weekIndex))}`;
}

export function getWeekDayRange(weekIndex: number): { readonly startDay: number; readonly endDay: number } {
  const w = Math.max(1, Math.floor(weekIndex));
  return { startDay: (w - 1) * 7 + 1, endDay: w * 7 };
}

export function getWeeklyBounties(simDay: number): BountyOrder[] {
  const weekIndex = getGameWeekIndex(simDay);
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
      customerNote: tpl.customerNote,
    };
  });
}

export function getBountyDeliveredCount(
  progress: BountyProgressMap | undefined,
  weekIndex: number,
  orderId: string,
): number {
  const wk = progress?.[getWeekKey(weekIndex)];
  return Math.max(0, Math.floor(wk?.[orderId] ?? 0));
}

export function findMatchingBountyForFish(
  fish: Pick<KeepnetFish, 'speciesId' | 'weightKg' | 'smoked'>,
  simDay: number,
  progress: BountyProgressMap | undefined,
): BountyOrder | null {
  if (fish.smoked) return null;
  const orders = getWeeklyBounties(simDay);
  let best: BountyOrder | null = null;
  for (const order of orders) {
    if (order.speciesId !== fish.speciesId) continue;
    if (fish.weightKg + 1e-6 < order.minWeightKg) continue;
    const delivered = getBountyDeliveredCount(progress, order.weekIndex, order.id);
    if (delivered >= order.maxCount) continue;
    if (!best || order.rewardPerFish > best.rewardPerFish) {
      best = order;
    }
  }
  return best;
}

export function countEligibleBountyFish(
  keepnet: readonly KeepnetFish[],
  simDay: number,
  progress: BountyProgressMap | undefined,
): number {
  const orders = getWeeklyBounties(simDay);
  const remaining = new Map<string, number>();
  for (const o of orders) {
    remaining.set(o.id, Math.max(0, o.maxCount - getBountyDeliveredCount(progress, o.weekIndex, o.id)));
  }
  let count = 0;
  for (const fish of keepnet) {
    if (fish.smoked) continue;
    let best: BountyOrder | null = null;
    for (const o of orders) {
      if (o.speciesId !== fish.speciesId || fish.weightKg + 1e-6 < o.minWeightKg) continue;
      if ((remaining.get(o.id) ?? 0) <= 0) continue;
      if (!best || o.rewardPerFish > best.rewardPerFish) best = o;
    }
    if (best) {
      count += 1;
      remaining.set(best.id, (remaining.get(best.id) ?? 1) - 1);
    }
  }
  return count;
}

export function fulfillBountyLocal(
  state: GameState,
  fishId: number,
  orderId: string,
): { ok: true; earned: number; bonus: number; completed: boolean } | { ok: false; reason: string } {
  const idx = state.keepnet.findIndex((f) => f.id === fishId);
  const fish = idx >= 0 ? state.keepnet[idx] : undefined;
  if (!fish) return { ok: false, reason: 'FISH_NOT_FOUND' };
  if (fish.smoked) return { ok: false, reason: 'BOUNTY_FRESH_ONLY' };

  const weekIndex = getGameWeekIndex(state.player.simDay);
  const order = getWeeklyBounties(state.player.simDay).find((o) => o.id === orderId);
  if (!order) return { ok: false, reason: 'BOUNTY_NOT_FOUND' };
  if (fish.speciesId !== order.speciesId || fish.weightKg + 1e-6 < order.minWeightKg) {
    return { ok: false, reason: 'BOUNTY_FISH_MISMATCH' };
  }

  if (!state.bountyProgress) state.bountyProgress = {};
  const wkKey = getWeekKey(weekIndex);
  if (!state.bountyProgress[wkKey]) state.bountyProgress[wkKey] = {};
  const delivered = state.bountyProgress[wkKey]![order.id] ?? 0;
  if (delivered >= order.maxCount) return { ok: false, reason: 'BOUNTY_LIMIT_REACHED' };

  const nextDelivered = delivered + 1;
  state.bountyProgress[wkKey]![order.id] = nextDelivered;
  state.keepnet.splice(idx, 1);

  const completed = nextDelivered >= order.maxCount;
  const bonus = completed ? order.completionBonus : 0;
  const earned = order.rewardPerFish + bonus;
  state.player.money += earned;
  return { ok: true, earned, bonus, completed };
}
