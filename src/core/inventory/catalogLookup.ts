/**
 * Read-only shop catalog lookups and best echo sounder discovery.
 */
import type {
  BaitDef,
  BiteAlarmDef,
  FeederGumDef,
  FeederWeightDef,
  FloatDef,
  GameState,
  HookOrToolDef,
  ItemCategory,
  LeaderDef,
  LineDef,
  ReelDef,
  RodDef,
  ShopCatalog,
} from '../types';

interface ShopLookupIndex {
  readonly rods: ReadonlyMap<string, RodDef>;
  readonly reels: ReadonlyMap<string, ReelDef>;
  readonly lines: ReadonlyMap<string, LineDef>;
  readonly leaders: ReadonlyMap<string, LeaderDef>;
  readonly hooksAndTools: ReadonlyMap<string, HookOrToolDef>;
  readonly baits: ReadonlyMap<string, BaitDef>;
  readonly floats: ReadonlyMap<string, FloatDef>;
  readonly feederWeights: ReadonlyMap<string, FeederWeightDef>;
  readonly biteAlarms: ReadonlyMap<string, BiteAlarmDef>;
  readonly feederGums: ReadonlyMap<string, FeederGumDef>;
  readonly groundbaits: ReadonlyMap<string, { readonly id: string; readonly name: string }>;
  readonly campingAndFood: ReadonlyMap<string, { readonly id: string; readonly name: string }>;
}

const shopIndexCache = new WeakMap<ShopCatalog, ShopLookupIndex>();

function indexById<T extends { readonly id: string }>(items: readonly T[] | undefined): Map<string, T> {
  const m = new Map<string, T>();
  if (!items) return m;
  for (const item of items) m.set(item.id, item);
  return m;
}

function getShopIndex(shop: ShopCatalog): ShopLookupIndex {
  let idx = shopIndexCache.get(shop);
  if (idx) return idx;
  const rods = indexById(shop.rods);
  rods.set(shop.dailyStarterKit.grantRodIfNoneWorking.id, shop.dailyStarterKit.grantRodIfNoneWorking);
  if (shop.dailyStarterKit.kits) {
    for (const kit of shop.dailyStarterKit.kits) {
      rods.set(kit.grantRodIfNoneWorking.id, kit.grantRodIfNoneWorking);
    }
  }
  idx = {
    rods,
    reels: indexById(shop.reels),
    lines: indexById(shop.lines),
    leaders: indexById(shop.leaders),
    hooksAndTools: indexById(shop.hooksAndTools),
    baits: indexById(shop.baits),
    floats: indexById(shop.floats),
    feederWeights: indexById(shop.feederWeights),
    biteAlarms: indexById(shop.biteAlarms),
    feederGums: indexById(shop.feederGums),
    groundbaits: indexById(shop.groundbaits),
    campingAndFood: indexById(shop.campingAndFood),
  };
  shopIndexCache.set(shop, idx);
  return idx;
}

export function findRodDef(shop: ShopCatalog, id: string): RodDef | null {
  return getShopIndex(shop).rods.get(id) ?? null;
}

export function findReelDef(shop: ShopCatalog, id: string): ReelDef | null {
  return getShopIndex(shop).reels.get(id) ?? null;
}

export function findLineDef(shop: ShopCatalog, id: string): LineDef | null {
  return getShopIndex(shop).lines.get(id) ?? null;
}

export function findLeaderDef(shop: ShopCatalog, id: string): LeaderDef | null {
  return getShopIndex(shop).leaders.get(id) ?? null;
}

export function findHookOrToolDef(shop: ShopCatalog, id: string): HookOrToolDef | null {
  return getShopIndex(shop).hooksAndTools.get(id) ?? null;
}

export function findBaitDef(shop: ShopCatalog, id: string): BaitDef | null {
  return getShopIndex(shop).baits.get(id) ?? null;
}

export function findFloatDef(shop: ShopCatalog, id: string): FloatDef | null {
  return getShopIndex(shop).floats.get(id) ?? null;
}

export function findFeederWeightDef(shop: ShopCatalog, id: string): FeederWeightDef | null {
  return getShopIndex(shop).feederWeights.get(id) ?? null;
}

export function findBiteAlarmDef(shop: ShopCatalog, id: string): BiteAlarmDef | null {
  return getShopIndex(shop).biteAlarms.get(id) ?? null;
}

export function findFeederGumDef(shop: ShopCatalog, id: string): FeederGumDef | null {
  return getShopIndex(shop).feederGums.get(id) ?? null;
}

export function getItemName(shop: ShopCatalog, category: ItemCategory, itemId: string): string {
  const idx = getShopIndex(shop);
  switch (category) {
    case 'rod':
      return idx.rods.get(itemId)?.name ?? itemId;
    case 'reel':
      return idx.reels.get(itemId)?.name ?? itemId;
    case 'line':
      return idx.lines.get(itemId)?.name ?? itemId;
    case 'leader':
      return idx.leaders.get(itemId)?.name ?? itemId;
    case 'hook':
    case 'tool':
      return idx.hooksAndTools.get(itemId)?.name ?? itemId;
    case 'float':
      return idx.floats.get(itemId)?.name ?? itemId;
    case 'feeder_weight':
      return idx.feederWeights.get(itemId)?.name ?? itemId;
    case 'bite_alarm':
      return idx.biteAlarms.get(itemId)?.name ?? itemId;
    case 'feeder_gum':
      return idx.feederGums.get(itemId)?.name ?? itemId;
    case 'bait':
      return idx.baits.get(itemId)?.name ?? itemId;
    case 'groundbait':
      return idx.groundbaits.get(itemId)?.name ?? itemId;
    case 'food':
    case 'camp':
      return idx.campingAndFood.get(itemId)?.name ?? itemId;
  }
}

export function getBestEchoSounder(
  state: GameState,
  shop: ShopCatalog,
): { revealRadiusNorm: number; showsSnags: boolean; name: string } | null {
  let best: { revealRadiusNorm: number; showsSnags: boolean; name: string } | null = null;
  for (const item of state.inventory) {
    if (item.category !== 'tool' || item.quantity <= 0) continue;
    const def = findHookOrToolDef(shop, item.itemId);
    if (!def || def.revealRadiusNorm === undefined) continue;
    if (!best || def.revealRadiusNorm > best.revealRadiusNorm) {
      best = {
        revealRadiusNorm: def.revealRadiusNorm,
        showsSnags: Boolean(def.showsSnags),
        name: def.name,
      };
    }
  }
  return best;
}
