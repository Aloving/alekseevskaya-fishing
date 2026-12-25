/**
 * Unified catalog index for Test Kit & Lab super-inventory.
 * Maps every shop section + starter-kit rods into deduplicated CatalogItemRef entries.
 */
import { getDailyStarterKitPresets } from '../core/inventory';
import type { GameCatalogs, ItemCategory, WorldNode } from '../core/types';

export interface CatalogItemRef {
  readonly category: ItemCategory;
  readonly itemId: string;
  readonly name: string;
  readonly price: number;
  readonly stackable: boolean;
}

export function isStackableCategory(category: ItemCategory): boolean {
  return category === 'bait' || category === 'groundbait' || category === 'food' || category === 'hook';
}

export function listCatalogItems(catalogs: GameCatalogs): CatalogItemRef[] {
  const s = catalogs.shop;
  const seen = new Set<string>();
  const out: CatalogItemRef[] = [];

  const push = (category: ItemCategory, itemId: string, name: string, price: number): void => {
    const key = `${category}:${itemId}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ category, itemId, name, price, stackable: isStackableCategory(category) });
  };

  for (const r of s.rods) push('rod', r.id, r.name, r.price);
  for (const kit of getDailyStarterKitPresets(s)) {
    const rod = kit.grantRodIfNoneWorking;
    push('rod', rod.id, rod.name, 0);
  }
  if (s.dailyStarterKit.grantRodIfNoneWorking) {
    const rod = s.dailyStarterKit.grantRodIfNoneWorking;
    push('rod', rod.id, rod.name, 0);
  }

  for (const r of s.reels) push('reel', r.id, r.name, r.price);
  for (const l of s.lines) push('line', l.id, l.name, l.price);
  for (const l of s.leaders) push('leader', l.id, l.name, l.price);
  for (const f of s.floats ?? []) push('float', f.id, f.name, f.price);
  for (const w of s.feederWeights ?? []) push('feeder_weight', w.id, w.name, w.price);
  for (const a of s.biteAlarms ?? []) push('bite_alarm', a.id, a.name, a.price);
  for (const g of s.feederGums ?? []) push('feeder_gum', g.id, g.name, g.price);
  for (const h of s.hooksAndTools) {
    push(h.id.startsWith('tool_') ? 'tool' : 'hook', h.id, h.name, h.price);
  }
  for (const b of s.baits) push('bait', b.id, b.name, b.price);
  for (const g of s.groundbaits) push('groundbait', g.id, g.name, g.price);
  for (const f of s.campingAndFood) {
    push(f.permanentTool ? 'camp' : 'food', f.id, f.name, f.price);
  }

  return out;
}

export function findCatalogItem(
  catalogs: GameCatalogs,
  category: ItemCategory,
  itemId: string,
): CatalogItemRef | null {
  return listCatalogItems(catalogs).find((i) => i.category === category && i.itemId === itemId) ?? null;
}

export function listFishingSpots(catalogs: GameCatalogs): WorldNode[] {
  return catalogs.region.nodes.filter((n) => n.type === 'fishing_spot' && Boolean(n.waterbodyId));
}
