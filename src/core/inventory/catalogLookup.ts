/**
 * Read-only shop catalog lookups and best echo sounder discovery.
 */
import type {
  BaitDef,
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
