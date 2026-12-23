/**
 * Live bait size eligibility (small specimens only) and deterministic in-game shelf life / expiration.
 * Pure TypeScript — zero DOM, zero Math.random, zero Date.now.
 */
import type {
  GameEvent,
  GameState,
  InventoryItem,
  KeepnetFish,
  PlayerProfile,
  ShopCatalog,
  SpeciesDef,
} from '../types';
import { findBaitDef } from './catalogLookup';

export const DEFAULT_LIVE_BAIT_MAX_WEIGHT_KG = 0.1;

export type LiveBaitEligibility =
  | {
      readonly ok: true;
      readonly maxWeightKg: number;
      readonly baitId: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'NOT_LIVE_BAIT_SPECIES' | 'FISH_TOO_LARGE_FOR_LIVE_BAIT';
      readonly maxWeightKg: number | null;
    };

export function getSimHours(player: Pick<PlayerProfile, 'simDay' | 'simHour'>): number {
  return (player.simDay - 1) * 24 + player.simHour;
}

export function resolveLiveBaitItemId(speciesId: string): string {
  return speciesId === 'bleak' || speciesId === 'rudd' ? 'bleak_live' : 'gudgeon_live';
}

export function getLiveBaitMaxWeightKg(species: SpeciesDef | undefined): number | null {
  if (!species || !species.canBeLiveBait) return null;
  return species.liveBaitMaxWeightKg ?? DEFAULT_LIVE_BAIT_MAX_WEIGHT_KG;
}

export function checkLiveBaitEligibility(
  fish: Pick<KeepnetFish, 'weightKg' | 'smoked'>,
  species: SpeciesDef | undefined,
): LiveBaitEligibility {
  if (!species || !species.canBeLiveBait || fish.smoked) {
    return { ok: false, reason: 'NOT_LIVE_BAIT_SPECIES', maxWeightKg: null };
  }
  const maxWeightKg = species.liveBaitMaxWeightKg ?? DEFAULT_LIVE_BAIT_MAX_WEIGHT_KG;
  if (fish.weightKg > maxWeightKg + 1e-6) {
    return { ok: false, reason: 'FISH_TOO_LARGE_FOR_LIVE_BAIT', maxWeightKg };
  }
  return { ok: true, maxWeightKg, baitId: resolveLiveBaitItemId(species.id) };
}

export function computeBaitExpiresAtHours(
  state: Pick<GameState, 'player'>,
  shop: ShopCatalog,
  itemId: string,
): number | undefined {
  const def = findBaitDef(shop, itemId);
  if (!def || !def.shelfLifeGameHours || def.shelfLifeGameHours <= 0) return undefined;
  return Math.round((getSimHours(state.player) + def.shelfLifeGameHours) * 100) / 100;
}

export function isItemExpired(
  item: Pick<InventoryItem, 'expiresAtHours'>,
  currentSimHours: number,
): boolean {
  return item.expiresAtHours !== undefined && currentSimHours >= item.expiresAtHours;
}

export function getRemainingShelfLifeHours(
  item: Pick<InventoryItem, 'expiresAtHours'>,
  currentSimHours: number,
): number | null {
  if (item.expiresAtHours === undefined) return null;
  return Math.max(0, item.expiresAtHours - currentSimHours);
}

export function getSoonestBaitShelfLifeHours(
  state: Pick<GameState, 'player' | 'inventory'>,
  baitItemId: string,
  shop?: ShopCatalog,
): number | null {
  const nowHours = getSimHours(state.player);
  let minLeft: number | null = null;
  let hasLegacyStack = false;
  for (const item of state.inventory) {
    if (item.category !== 'bait' || item.itemId !== baitItemId || item.storedIn !== 'backpack' || item.quantity <= 0) {
      continue;
    }
    if (isItemExpired(item, nowHours)) continue;
    if (item.expiresAtHours === undefined) {
      hasLegacyStack = true;
      continue;
    }
    const left = Math.max(0, item.expiresAtHours - nowHours);
    minLeft = minLeft === null ? left : Math.min(minLeft, left);
  }
  if (minLeft !== null) return minLeft;
  if (hasLegacyStack && shop) {
    const def = findBaitDef(shop, baitItemId);
    if (def?.shelfLifeGameHours && def.shelfLifeGameHours > 0) return def.shelfLifeGameHours;
  }
  return null;
}

export function formatShelfLifeRu(hoursLeft: number): string {
  if (hoursLeft <= 0) return 'истёк';
  if (hoursLeft < 1) return `${Math.max(1, Math.round(hoursLeft * 60))} мин`;
  if (hoursLeft < 6) return `${(Math.round(hoursLeft * 10) / 10).toFixed(1)} ч`;
  return `${Math.round(hoursLeft)} ч`;
}

export function pruneExpiredInventory(state: GameState, shop: ShopCatalog): GameEvent[] {
  const nowHours = getSimHours(state.player);
  const expiredQtyById = new Map<string, number>();
  const kept: InventoryItem[] = [];

  for (const item of state.inventory) {
    if (item.category === 'bait' && item.expiresAtHours === undefined) {
      const def = findBaitDef(shop, item.itemId);
      if (def?.shelfLifeGameHours && def.shelfLifeGameHours > 0) {
        item.expiresAtHours = Math.round((nowHours + def.shelfLifeGameHours) * 100) / 100;
      }
    }
    if (isItemExpired(item, nowHours)) {
      expiredQtyById.set(item.itemId, (expiredQtyById.get(item.itemId) ?? 0) + item.quantity);
      continue;
    }
    kept.push(item);
  }

  if (expiredQtyById.size === 0) return [];

  state.inventory = kept;
  const events: GameEvent[] = [];
  for (const [itemId, qty] of expiredQtyById.entries()) {
    const name = findBaitDef(shop, itemId)?.name ?? itemId;
    const message = `Испортился живец «${name}» (×${qty}) — вышел срок годности.`;
    state.eventFeed.unshift(message);
    if (state.eventFeed.length > 40) state.eventFeed.length = 40;
    events.push({ kind: 'log', message });
  }
  return events;
}
