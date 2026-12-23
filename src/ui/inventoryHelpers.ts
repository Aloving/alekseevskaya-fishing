/**
 * Pure UI helper functions for the RR 1.6 Inventory modal:
 * listing backpack tackle items, formatting concise specs, and mapping categories to RigSlot fields.
 */
import {
  findBaitDef,
  findHookOrToolDef,
  findLeaderDef,
  findLineDef,
  findReelDef,
  findRodDef,
  getItemName,
} from '../core/inventory';
import type { BaitCategory, GameCatalogs, GameState, InventoryItem, RigSlot } from '../core/types';

export type TackleBoxCategory = 'bait' | 'hook' | 'line' | 'leader' | 'reel';

export const TACKLE_CATEGORY_ORDER: readonly TackleBoxCategory[] = [
  'bait',
  'hook',
  'line',
  'leader',
  'reel',
];

export const TACKLE_CATEGORY_LABEL: Readonly<Record<TackleBoxCategory, string>> = {
  bait: 'Наживки',
  hook: 'Крючки',
  line: 'Лески',
  leader: 'Поводки',
  reel: 'Катушки',
};

export interface TackleListEntry {
  readonly key: string;
  readonly category: TackleBoxCategory;
  readonly itemId: string;
  readonly name: string;
  readonly qty: number;
  readonly durabilityPct: number;
  readonly specLine: string;
  readonly baitCategory?: BaitCategory;
  readonly image?: string;
  readonly equippedHere: boolean;
  readonly otherSlotNum: number | null;
}

export function categoryToSlotField(
  cat: TackleBoxCategory,
): 'baitItemId' | 'hookInstanceId' | 'lineInstanceId' | 'leaderInstanceId' | 'reelInstanceId' {
  switch (cat) {
    case 'bait':
      return 'baitItemId';
    case 'hook':
      return 'hookInstanceId';
    case 'line':
      return 'lineInstanceId';
    case 'leader':
      return 'leaderInstanceId';
    case 'reel':
      return 'reelInstanceId';
  }
}

export function findOtherSlotHolding(
  state: GameState,
  field: 'rodInstanceId' | 'reelInstanceId' | 'lineInstanceId' | 'leaderInstanceId',
  instanceId: string,
  excludeSlot: 0 | 1 | 2,
): number | null {
  for (const s of state.rigSlots) {
    if (s.slotIndex !== excludeSlot && s[field] === instanceId) {
      return s.slotIndex + 1;
    }
  }
  return null;
}

export function formatItemSpec(
  cat: TackleBoxCategory | 'rod',
  itemId: string,
  durability: number,
  catalogs: GameCatalogs,
): string {
  const pct = Math.round(durability * 100);
  if (cat === 'rod') {
    const d = findRodDef(catalogs.shop, itemId);
    if (!d) return '';
    const typeRu = d.type === 'float' ? 'Поплавок' : d.type === 'feeder' ? 'Фидер' : 'Спиннинг';
    return `${typeRu} · до ${(d.maxLoadKg * durability).toFixed(1)} кг · ${d.castRangeMeters} м`;
  }
  if (cat === 'reel') {
    const d = findReelDef(catalogs.shop, itemId);
    return d ? `Фрикц. ${d.dragPowerKg} кг · ${d.retrieveSpeedMps} м/с · ${pct}%` : '';
  }
  if (cat === 'line') {
    const d = findLineDef(catalogs.shop, itemId);
    return d ? `Тест ${(d.breakLoadKg * durability).toFixed(1)} кг · ${d.diameterMm} мм · ${pct}%` : '';
  }
  if (cat === 'leader') {
    const d = findLeaderDef(catalogs.shop, itemId);
    if (!d) return '';
    return `${(d.breakLoadKg * durability).toFixed(1)} кг · ${d.diameterMm} мм${d.antiBiteOff ? ' · антисрез' : ''}`;
  }
  if (cat === 'hook') {
    const d = findHookOrToolDef(catalogs.shop, itemId);
    if (!d) return '';
    return `Размер №${d.size ?? '?'}${d.weedless ? ' · незацепляйка' : ''}`;
  }
  const b = findBaitDef(catalogs.shop, itemId);
  if (!b) return '';
  const clsMap: Record<BaitCategory, string> = {
    dough: 'растительная',
    worm: 'червь',
    larva: 'личинка',
    insect: 'насекомое',
    boilie: 'бойл',
    live_bait: 'живец',
    lure: 'приманка (спиннинг)',
  };
  return `Класс: ${clsMap[b.category]}`;
}

export function buildTackleListEntries(
  state: GameState,
  catalogs: GameCatalogs,
  slot: RigSlot,
  category: TackleBoxCategory,
): TackleListEntry[] {
  const field = categoryToSlotField(category);
  const backpack = state.inventory.filter(
    (i) => i.category === category && i.storedIn === 'backpack' && i.quantity > 0,
  );

  if (category === 'bait') {
    const qtyById = new Map<string, number>();
    for (const item of backpack) {
      qtyById.set(item.itemId, (qtyById.get(item.itemId) ?? 0) + item.quantity);
    }
    return Array.from(qtyById.entries()).map(([itemId, qty]) => {
      const def = findBaitDef(catalogs.shop, itemId);
      return {
        key: itemId,
        category,
        itemId,
        name: getItemName(catalogs.shop, 'bait', itemId),
        qty,
        durabilityPct: 100,
        specLine: formatItemSpec('bait', itemId, 1, catalogs),
        baitCategory: def?.category,
        image: def?.image,
        equippedHere: slot.baitItemId === itemId,
        otherSlotNum: null,
      };
    });
  }

  return backpack.map((item: InventoryItem) => {
    const otherSlotNum =
      category === 'line' || category === 'leader' || category === 'reel'
        ? findOtherSlotHolding(state, field as 'lineInstanceId' | 'leaderInstanceId' | 'reelInstanceId', item.instanceId, slot.slotIndex)
        : null;
    return {
      key: item.instanceId,
      category,
      itemId: item.itemId,
      name: getItemName(catalogs.shop, category, item.itemId),
      qty: item.quantity,
      durabilityPct: Math.round(item.durability * 100),
      specLine: formatItemSpec(category, item.itemId, item.durability, catalogs),
      equippedHere: slot[field] === item.instanceId,
      otherSlotNum,
    };
  });
}

export function countBaitTotal(state: GameState, baitItemId: string): number {
  return state.inventory
    .filter((i) => i.category === 'bait' && i.storedIn === 'backpack' && i.itemId === baitItemId)
    .reduce((sum, i) => sum + i.quantity, 0);
}
