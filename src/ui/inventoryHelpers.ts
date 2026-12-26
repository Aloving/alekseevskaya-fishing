/**
 * Pure UI helper functions for the RR 1.6 modular Inventory modal:
 * listing backpack tackle items per rig type, formatting specs, and mapping categories to RigSlot fields.
 */
import {
  findBaitDef,
  findBiteAlarmDef,
  findFeederGumDef,
  findFeederWeightDef,
  findFloatDef,
  findHookOrToolDef,
  findLeaderDef,
  findLineDef,
  findReelDef,
  findRodDef,
  formatShelfLifeRu,
  getItemName,
  getSimHours,
  getSoonestBaitShelfLifeHours,
  isItemExpired,
  type EquipSlotField,
} from '../core/inventory';
import type { BaitCategory, GameCatalogs, GameState, InventoryItem, RigSlot, RigType } from '../core/types';

export type TackleBoxCategory =
  | 'bait'
  | 'hook'
  | 'float'
  | 'feeder_weight'
  | 'bite_alarm'
  | 'feeder_gum'
  | 'line'
  | 'leader'
  | 'reel';

export const TACKLE_CATEGORY_ORDER: readonly TackleBoxCategory[] = [
  'bait',
  'hook',
  'float',
  'feeder_weight',
  'bite_alarm',
  'feeder_gum',
  'line',
  'leader',
  'reel',
];

export function getCategoryOrderForRig(rigType: RigType): readonly TackleBoxCategory[] {
  if (rigType === 'feeder') {
    return ['feeder_weight', 'bite_alarm', 'feeder_gum', 'hook', 'bait', 'line', 'leader', 'reel'];
  }
  if (rigType === 'spin') {
    return ['bait', 'line', 'leader', 'reel'];
  }
  return ['float', 'hook', 'bait', 'line', 'leader', 'reel'];
}

export const TACKLE_CATEGORY_LABEL: Readonly<Record<TackleBoxCategory, string>> = {
  bait: 'Наживки / Блёсны',
  hook: 'Крючки',
  float: 'Поплавки',
  feeder_weight: 'Кормушки / Грузила',
  bite_alarm: 'Сигнализаторы',
  feeder_gum: 'Фидергам',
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
  readonly shelfLifeLabel?: string;
  readonly baitCategory?: BaitCategory;
  readonly image?: string;
  readonly equippedHere: boolean;
  readonly otherSlotNum: number | null;
}

export function categoryToSlotField(cat: TackleBoxCategory): EquipSlotField {
  switch (cat) {
    case 'bait': return 'baitItemId';
    case 'hook': return 'hookInstanceId';
    case 'float': return 'floatInstanceId';
    case 'feeder_weight': return 'feederWeightInstanceId';
    case 'bite_alarm': return 'biteAlarmInstanceId';
    case 'feeder_gum': return 'feederGumInstanceId';
    case 'line': return 'lineInstanceId';
    case 'leader': return 'leaderInstanceId';
    case 'reel': return 'reelInstanceId';
  }
}

export function findOtherSlotHolding(
  state: GameState,
  field: Exclude<EquipSlotField, 'baitItemId' | 'hookInstanceId'>,
  instanceId: string,
  excludeSlot: 0 | 1 | 2,
): number | null {
  for (const s of state.rigSlots) {
    if (s.slotIndex !== excludeSlot && s[field] === instanceId) return s.slotIndex + 1;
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
    return d ? `Фрикц. ${d.dragPowerKg} кг · ${d.retrieveSpeedMps} м/с · плавн. ${Math.round((d.dragSmoothness ?? 0.7) * 100)}%` : '';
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
    return `Размер №${d.size ?? '?'}${d.weedless ? ' · незацепляйка' : d.hookupBonus ? ` · +${Math.round(d.hookupBonus * 100)}% засечка` : ''}`;
  }
  if (cat === 'float') {
    const d = findFloatDef(catalogs.shop, itemId);
    if (!d) return '';
    return `Ветер ${Math.round(d.windStability * 100)}%${d.nightVisibility >= 0.9 ? ' · 🌙 Светлячок' : ''}${d.castRangeBonus > 0 ? ` · +${Math.round(d.castRangeBonus * 100)}% дальн.` : ''}`;
  }
  if (cat === 'feeder_weight') {
    const d = findFeederWeightDef(catalogs.shop, itemId);
    if (!d) return '';
    return `${d.weightGrams} г · ${d.isCage ? 'Кормушка' : 'Грузило'}${d.allowsMethod ? ' · Метод' : ''}`;
  }
  if (cat === 'bite_alarm') {
    const d = findBiteAlarmDef(catalogs.shop, itemId);
    if (!d) return '';
    return `${d.soundStyle === 'electronic' ? 'Электронный LED' : d.alertsOnNibble ? 'Чуткий бубенчик' : 'Колокольчик'} · +${d.biteWindowBonusSec}с`;
  }
  if (cat === 'feeder_gum') {
    const d = findFeederGumDef(catalogs.shop, itemId);
    if (!d) return '';
    return `Амортизация +${Math.round(d.shockAbsorptionBonus * 100)}% · −${Math.round(d.escapeReduction * 100)}% сходов`;
  }
  const b = findBaitDef(catalogs.shop, itemId);
  if (!b) return '';
  if (b.category === 'lure') {
    const sub = b.lureSubType === 'silicone' ? 'силикон' : b.lureSubType === 'metal' ? 'металл' : 'воблер';
    return `Спиннинг (${sub}) · гл. ${(b.runningDepthMeters ?? 2.0).toFixed(1)} м`;
  }
  const clsMap: Record<BaitCategory, string> = {
    dough: 'растительная',
    worm: 'червь',
    larva: 'личинка',
    insect: 'насекомое',
    boilie: 'бойл',
    live_bait: 'живец',
    lure: 'приманка',
  };
  return `Класс: ${clsMap[b.category]}`;
}

function findTackleImage(cat: TackleBoxCategory, itemId: string, catalogs: GameCatalogs): string | undefined {
  if (cat === 'reel') return findReelDef(catalogs.shop, itemId)?.image;
  if (cat === 'line') return findLineDef(catalogs.shop, itemId)?.image;
  if (cat === 'leader') return findLeaderDef(catalogs.shop, itemId)?.image;
  if (cat === 'hook') return findHookOrToolDef(catalogs.shop, itemId)?.image;
  if (cat === 'float') return findFloatDef(catalogs.shop, itemId)?.image;
  if (cat === 'feeder_weight') return findFeederWeightDef(catalogs.shop, itemId)?.image;
  if (cat === 'bite_alarm') return findBiteAlarmDef(catalogs.shop, itemId)?.image;
  if (cat === 'feeder_gum') return findFeederGumDef(catalogs.shop, itemId)?.image;
  if (cat === 'bait') return findBaitDef(catalogs.shop, itemId)?.image;
  return undefined;
}

export function buildTackleListEntries(
  state: GameState,
  catalogs: GameCatalogs,
  slot: RigSlot,
  category: TackleBoxCategory,
  rigType: RigType = 'float',
): TackleListEntry[] {
  const field = categoryToSlotField(category);
  const backpack = state.inventory.filter(
    (i) => i.category === category && i.storedIn === 'backpack' && i.quantity > 0,
  );

  if (category === 'bait') {
    const nowHours = getSimHours(state.player);
    const qtyById = new Map<string, number>();
    for (const item of backpack) {
      if (isItemExpired(item, nowHours)) continue;
      const def = findBaitDef(catalogs.shop, item.itemId);
      if (rigType === 'spin' && def?.category !== 'lure') continue;
      if (rigType !== 'spin' && def?.category === 'lure') continue;
      qtyById.set(item.itemId, (qtyById.get(item.itemId) ?? 0) + item.quantity);
    }
    return Array.from(qtyById.entries()).map(([itemId, qty]) => {
      const def = findBaitDef(catalogs.shop, itemId);
      const shelfHours = getSoonestBaitShelfLifeHours(state, itemId, catalogs.shop);
      const shelfLabel = shelfHours !== null ? formatShelfLifeRu(shelfHours) : undefined;
      const baseSpec = formatItemSpec('bait', itemId, 1, catalogs);
      return {
        key: itemId,
        category,
        itemId,
        name: getItemName(catalogs.shop, 'bait', itemId),
        qty,
        durabilityPct: 100,
        specLine: shelfLabel ? `${baseSpec} · ⏳ Годен: ${shelfLabel}` : baseSpec,
        shelfLifeLabel: shelfLabel,
        baitCategory: def?.category,
        image: def?.image,
        equippedHere: slot.baitItemId === itemId,
        otherSlotNum: null,
      };
    });
  }

  return backpack.map((item: InventoryItem) => {
    const otherSlotNum =
      category !== 'hook'
        ? findOtherSlotHolding(state, field as Exclude<EquipSlotField, 'baitItemId' | 'hookInstanceId'>, item.instanceId, slot.slotIndex)
        : null;
    return {
      key: item.instanceId,
      category,
      itemId: item.itemId,
      name: getItemName(catalogs.shop, category, item.itemId),
      qty: item.quantity,
      durabilityPct: Math.round(item.durability * 100),
      specLine: formatItemSpec(category, item.itemId, item.durability, catalogs),
      image: findTackleImage(category, item.itemId, catalogs),
      equippedHere: slot[field] === item.instanceId,
      otherSlotNum,
    };
  });
}

export function countBaitTotal(state: GameState, baitItemId: string): number {
  const nowHours = getSimHours(state.player);
  return state.inventory
    .filter(
      (i) =>
        i.category === 'bait' &&
        i.storedIn === 'backpack' &&
        i.itemId === baitItemId &&
        !isItemExpired(i, nowHours),
    )
    .reduce((sum, i) => sum + i.quantity, 0);
}
