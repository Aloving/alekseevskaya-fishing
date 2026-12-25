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

export function findRodDef(shop: ShopCatalog, id: string): RodDef | null {
  if (shop.dailyStarterKit.kits) {
    for (const kit of shop.dailyStarterKit.kits) {
      if (kit.grantRodIfNoneWorking.id === id) return kit.grantRodIfNoneWorking;
    }
  }
  if (shop.dailyStarterKit.grantRodIfNoneWorking.id === id) {
    return shop.dailyStarterKit.grantRodIfNoneWorking;
  }
  return shop.rods.find((r) => r.id === id) ?? null;
}

export function findReelDef(shop: ShopCatalog, id: string): ReelDef | null {
  return shop.reels.find((r) => r.id === id) ?? null;
}

export function findLineDef(shop: ShopCatalog, id: string): LineDef | null {
  return shop.lines.find((l) => l.id === id) ?? null;
}

export function findLeaderDef(shop: ShopCatalog, id: string): LeaderDef | null {
  return shop.leaders.find((l) => l.id === id) ?? null;
}

export function findHookOrToolDef(shop: ShopCatalog, id: string): HookOrToolDef | null {
  return shop.hooksAndTools.find((h) => h.id === id) ?? null;
}

export function findBaitDef(shop: ShopCatalog, id: string): BaitDef | null {
  return shop.baits.find((b) => b.id === id) ?? null;
}

export function findFloatDef(shop: ShopCatalog, id: string): FloatDef | null {
  return shop.floats?.find((f) => f.id === id) ?? null;
}

export function findFeederWeightDef(shop: ShopCatalog, id: string): FeederWeightDef | null {
  return shop.feederWeights?.find((w) => w.id === id) ?? null;
}

export function findBiteAlarmDef(shop: ShopCatalog, id: string): BiteAlarmDef | null {
  return shop.biteAlarms?.find((a) => a.id === id) ?? null;
}

export function findFeederGumDef(shop: ShopCatalog, id: string): FeederGumDef | null {
  return shop.feederGums?.find((g) => g.id === id) ?? null;
}

export function getItemName(shop: ShopCatalog, category: ItemCategory, itemId: string): string {
  switch (category) {
    case 'rod':
      return findRodDef(shop, itemId)?.name ?? itemId;
    case 'reel':
      return findReelDef(shop, itemId)?.name ?? itemId;
    case 'line':
      return findLineDef(shop, itemId)?.name ?? itemId;
    case 'leader':
      return findLeaderDef(shop, itemId)?.name ?? itemId;
    case 'hook':
    case 'tool':
      return findHookOrToolDef(shop, itemId)?.name ?? itemId;
    case 'float':
      return findFloatDef(shop, itemId)?.name ?? itemId;
    case 'feeder_weight':
      return findFeederWeightDef(shop, itemId)?.name ?? itemId;
    case 'bite_alarm':
      return findBiteAlarmDef(shop, itemId)?.name ?? itemId;
    case 'feeder_gum':
      return findFeederGumDef(shop, itemId)?.name ?? itemId;
    case 'bait':
      return findBaitDef(shop, itemId)?.name ?? itemId;
    case 'groundbait':
      return shop.groundbaits.find((g) => g.id === itemId)?.name ?? itemId;
    case 'food':
    case 'camp':
      return shop.campingAndFood.find((f) => f.id === itemId)?.name ?? itemId;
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
