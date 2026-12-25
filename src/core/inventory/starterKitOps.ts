/**
 * Data-driven Daily Starter Kit selection (float angler vs feeder angler) with shared 1/day cooldown.
 */
import type {
  DailyStarterKitId,
  DailyStarterKitPresetDef,
  GameState,
  ShopCatalog,
} from '../types';
import { findRodDef, getItemName } from './catalogLookup';
import { addInventoryItem } from './storageOps';

export type DailyStarterKitClaimResult =
  | {
      readonly ok: true;
      readonly kitId: DailyStarterKitId;
      readonly grantedRod: boolean;
      readonly grantedRodItemId: string | null;
      readonly summary: string;
    }
  | { readonly ok: false; readonly reason: 'COOLDOWN_ACTIVE' | 'INVALID_KIT' };

export function getDailyStarterKitPresets(shop: ShopCatalog): readonly DailyStarterKitPresetDef[] {
  if (shop.dailyStarterKit.kits && shop.dailyStarterKit.kits.length > 0) {
    return shop.dailyStarterKit.kits;
  }
  return [
    {
      id: 'float',
      name: 'Набор поплавочника',
      shortLabel: 'Поплавочник',
      description: shop.dailyStarterKit.description,
      grantRodIfNoneWorking: shop.dailyStarterKit.grantRodIfNoneWorking,
      guaranteedItems: shop.dailyStarterKit.guaranteedItems,
    },
  ];
}

export function findDailyStarterKitPreset(
  shop: ShopCatalog,
  kitId?: DailyStarterKitId,
): DailyStarterKitPresetDef | null {
  const presets = getDailyStarterKitPresets(shop);
  const resolvedId = kitId ?? shop.dailyStarterKit.defaultKitId ?? presets[0]?.id ?? 'float';
  return presets.find((k) => k.id === resolvedId) ?? null;
}

export function hasWorkingRodForStarterKit(
  state: GameState,
  shop: ShopCatalog,
  kit: DailyStarterKitPresetDef,
): boolean {
  const targetType = kit.grantRodIfNoneWorking.type;
  return state.inventory.some((item) => {
    if (item.category !== 'rod' || item.quantity <= 0 || item.durability <= 0.05) return false;
    const def = findRodDef(shop, item.itemId);
    return def?.type === targetType;
  });
}

function buildKitSummary(
  shop: ShopCatalog,
  kit: DailyStarterKitPresetDef,
  grantedRod: boolean,
): string {
  const parts = kit.guaranteedItems.map((entry) => {
    const label = getItemName(shop, entry.category, entry.id);
    return entry.qty > 1 ? `${label} ×${entry.qty}` : label;
  });
  if (grantedRod) {
    return `Выдан ${kit.name}: ${kit.grantRodIfNoneWorking.name} + ${parts.join(', ')}!`;
  }
  return `Выдан ${kit.name}: ${parts.join(', ')}!`;
}

export function equipGrantedStarterRod(
  state: GameState,
  rodItemId: string,
  kitId: DailyStarterKitId,
): boolean {
  const targetSlot = state.rigSlots.find((slot) => {
    if (!slot.rodInstanceId) return true;
    const cur = state.inventory.find((i) => i.instanceId === slot.rodInstanceId);
    return !cur || cur.quantity <= 0 || cur.durability <= 0.05;
  });
  if (!targetSlot) return false;

  const equippedRodIds = new Set(
    state.rigSlots.map((s) => s.rodInstanceId).filter((id): id is string => Boolean(id)),
  );
  const freeRod = state.inventory.find(
    (i) =>
      i.category === 'rod' &&
      i.itemId === rodItemId &&
      i.quantity > 0 &&
      i.durability > 0.05 &&
      !equippedRodIds.has(i.instanceId),
  );
  if (!freeRod) return false;

  targetSlot.rodInstanceId = freeRod.instanceId;
  targetSlot.rigMode = kitId === 'feeder' ? 'feeder' : 'float';
  return true;
}

export function claimDailyStarterKit(
  state: GameState,
  shop: ShopCatalog,
  kitId?: DailyStarterKitId,
): DailyStarterKitClaimResult {
  const kit = findDailyStarterKitPreset(shop, kitId);
  if (!kit) return { ok: false, reason: 'INVALID_KIT' };

  if (state.player.lastDailyKitDay >= state.player.simDay) {
    return { ok: false, reason: 'COOLDOWN_ACTIVE' };
  }

  state.player.lastDailyKitDay = state.player.simDay;
  let grantedRod = false;
  let grantedRodItemId: string | null = null;

  if (!hasWorkingRodForStarterKit(state, shop, kit)) {
    addInventoryItem(state, 'rod', kit.grantRodIfNoneWorking.id, 1, 'backpack');
    grantedRod = true;
    grantedRodItemId = kit.grantRodIfNoneWorking.id;
    equipGrantedStarterRod(state, grantedRodItemId, kit.id);
  }

  for (const entry of kit.guaranteedItems) {
    addInventoryItem(state, entry.category, entry.id, entry.qty, 'backpack');
  }

  return {
    ok: true,
    kitId: kit.id,
    grantedRod,
    grantedRodItemId,
    summary: buildKitSummary(shop, kit, grantedRod),
  };
}
