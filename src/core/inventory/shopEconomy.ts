/**
 * Shop buying, keepnet catch monetization / release / live bait conversion, and Daily Starter Kit.
 */
import { findMatchingBountyForFish } from '../bounties';
import { recordFishOutcome } from '../ecosystem';
import type { GameCatalogs, GameState, ItemCategory, KeepnetFish, ShopCatalog } from '../types';
import { findBaitDef } from './catalogLookup';
import { checkLiveBaitEligibility, computeBaitExpiresAtHours } from './liveBaitOps';
import { evaluateKeepnetFishPrice } from './pricing';
import { addInventoryItem, hasPermanentItem } from './storageOps';

interface ResolvedShopProduct {
  readonly price: number;
  readonly qty: number;
  readonly name: string;
  readonly alreadyOwned?: boolean;
}

function resolveShopProduct(
  state: GameState,
  shop: ShopCatalog,
  category: ItemCategory,
  itemId: string,
): ResolvedShopProduct | null {
  switch (category) {
    case 'rod': {
      const d = shop.rods.find((r) => r.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'reel': {
      const d = shop.reels.find((r) => r.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'line': {
      const d = shop.lines.find((l) => l.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'leader': {
      const d = shop.leaders.find((l) => l.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'hook':
    case 'tool': {
      const d = shop.hooksAndTools.find((h) => h.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'float': {
      const d = shop.floats?.find((f) => f.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'feeder_weight': {
      const d = shop.feederWeights?.find((w) => w.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'bite_alarm': {
      const d = shop.biteAlarms?.find((a) => a.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'feeder_gum': {
      const d = shop.feederGums?.find((g) => g.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'bait': {
      const d = shop.baits.find((b) => b.id === itemId);
      return d ? { price: d.price, qty: d.packQty, name: `${d.name} ×${d.packQty}` } : null;
    }
    case 'groundbait': {
      const d = shop.groundbaits.find((g) => g.id === itemId);
      return d ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'food':
    case 'camp': {
      const d = shop.campingAndFood.find((f) => f.id === itemId);
      if (!d || d.price <= 0) return null;
      return {
        price: d.price,
        qty: 1,
        name: d.name,
        alreadyOwned: Boolean(d.permanentTool) && hasPermanentItem(state, itemId),
      };
    }
  }
}

export function buyShopItem(
  state: GameState,
  shop: ShopCatalog,
  category: ItemCategory,
  itemId: string,
): { ok: true; spent: number; name: string } | { ok: false; reason: string } {
  const prod = resolveShopProduct(state, shop, category, itemId);
  if (!prod) return { ok: false, reason: 'ITEM_NOT_FOUND' };
  if (prod.alreadyOwned) return { ok: false, reason: 'ALREADY_OWNED' };
  if (state.player.money < prod.price) return { ok: false, reason: 'NOT_ENOUGH_MONEY' };

  state.player.money -= prod.price;
  const expiresAtHours = category === 'bait' ? computeBaitExpiresAtHours(state, shop, itemId) : undefined;
  addInventoryItem(state, category, itemId, prod.qty, 'backpack', expiresAtHours);
  return { ok: true, spent: prod.price, name: prod.name };
}

export function getFishSellPrice(fish: KeepnetFish, catalogs: GameCatalogs): number {
  return evaluateKeepnetFishPrice(fish, catalogs.speciesMap[fish.speciesId]).finalPrice;
}

export function sellKeepnetFish(
  state: GameState,
  fishId: number,
  catalogs: GameCatalogs,
): { ok: true; earned: number } | { ok: false; reason: string } {
  const idx = state.keepnet.findIndex((f) => f.id === fishId);
  const fish = idx >= 0 ? state.keepnet[idx] : undefined;
  if (!fish) return { ok: false, reason: 'FISH_NOT_FOUND' };
  const earned = getFishSellPrice(fish, catalogs);
  state.keepnet.splice(idx, 1);
  state.player.money += earned;
  return { ok: true, earned };
}

export function sellAllKeepnetFish(
  state: GameState,
  catalogs: GameCatalogs,
  opts?: { readonly skipBountyMatches?: boolean },
): { count: number; earned: number; skippedBountyCount: number } {
  let count = 0;
  let earned = 0;
  let skippedBountyCount = 0;
  const remaining: KeepnetFish[] = [];
  for (const fish of state.keepnet) {
    if (
      opts?.skipBountyMatches &&
      findMatchingBountyForFish(fish, state.player.simDay, state.bountyProgress)
    ) {
      remaining.push(fish);
      skippedBountyCount++;
      continue;
    }
    earned += getFishSellPrice(fish, catalogs);
    count++;
  }
  state.keepnet = remaining;
  state.player.money += earned;
  return { count, earned, skippedBountyCount };
}

export function releaseKeepnetFish(
  state: GameState,
  fishId: number,
  catalogs: GameCatalogs,
  rng: () => number,
): { ok: true; fish: KeepnetFish } | { ok: false; reason: string } {
  const idx = state.keepnet.findIndex((f) => f.id === fishId);
  const fish = idx >= 0 ? state.keepnet[idx] : undefined;
  if (!fish) return { ok: false, reason: 'FISH_NOT_FOUND' };
  const sp = catalogs.speciesMap[fish.speciesId];
  const eco = state.ecosystems[fish.caughtWaterbodyId];
  state.keepnet.splice(idx, 1);

  if (sp && eco) {
    recordFishOutcome({
      eco,
      species: sp,
      outcome: 'released',
      baitCategory: 'worm',
      weightKg: fish.weightKg,
      x: 0.5,
      y: 0.55,
      trackedFishId: fish.trackedFishId ?? null,
      nickname: fish.nickname ?? '',
      lostGearName: null,
      rng,
    });
  }
  return { ok: true, fish };
}

export function convertFishToLiveBait(
  state: GameState,
  fishId: number,
  catalogs: GameCatalogs,
): { ok: true; baitId: string; baitName: string } | { ok: false; reason: string } {
  const idx = state.keepnet.findIndex((f) => f.id === fishId);
  const fish = idx >= 0 ? state.keepnet[idx] : undefined;
  if (!fish) return { ok: false, reason: 'FISH_NOT_FOUND' };
  const sp = catalogs.speciesMap[fish.speciesId];
  const elig = checkLiveBaitEligibility(fish, sp);
  if (!elig.ok) return { ok: false, reason: elig.reason };

  state.keepnet.splice(idx, 1);
  const expiresAtHours = computeBaitExpiresAtHours(state, catalogs.shop, elig.baitId);
  addInventoryItem(state, 'bait', elig.baitId, 1, 'backpack', expiresAtHours);
  return { ok: true, baitId: elig.baitId, baitName: findBaitDef(catalogs.shop, elig.baitId)?.name ?? elig.baitId };
}

export function claimDailyStarterKit(
  state: GameState,
  shop: ShopCatalog,
): { ok: true; grantedRod: boolean; summary: string } | { ok: false; reason: 'COOLDOWN_ACTIVE' } {
  if (state.player.lastDailyKitDay >= state.player.simDay) {
    return { ok: false, reason: 'COOLDOWN_ACTIVE' };
  }

  state.player.lastDailyKitDay = state.player.simDay;
  let grantedRod = false;
  const hasWorkingRod = state.inventory.some(
    (i) => i.category === 'rod' && i.quantity > 0 && i.durability > 0.05,
  );
  if (!hasWorkingRod) {
    const freeRod = addInventoryItem(state, 'rod', shop.dailyStarterKit.grantRodIfNoneWorking.id, 1, 'backpack');
    state.rigSlots[0].rodInstanceId = freeRod.instanceId;
    grantedRod = true;
  }

  for (const entry of shop.dailyStarterKit.guaranteedItems) {
    addInventoryItem(state, entry.category, entry.id, entry.qty, 'backpack');
  }

  return {
    ok: true,
    grantedRod,
    summary: grantedRod
      ? 'Выдана бесплатная удочка 3.5 м + леска, крючки, хлеб, черви, сухари и чай!'
      : 'Выдан ежедневный набор: леска Клинская 0.18, крючки №10 ×3, хлеб ×15, червь ×15, сухари и чай!',
  };
}
