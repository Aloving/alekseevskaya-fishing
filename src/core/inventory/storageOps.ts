/**
 * Backpack & cabin chest item stack operations.
 */
import { makeId } from '../rng';
import type { GameState, InventoryItem, ItemCategory } from '../types';
import { getSimHours, isItemExpired } from './liveBaitOps';

export function addInventoryItem(
  state: GameState,
  category: ItemCategory,
  itemId: string,
  quantity: number,
  storedIn: 'backpack' | 'cabin_chest' = 'backpack',
  expiresAtHours?: number,
): InventoryItem {
  const stackable =
    category === 'bait' || category === 'groundbait' || category === 'food' || category === 'hook';
  if (stackable) {
    const existing = state.inventory.find(
      (i) =>
        i.itemId === itemId &&
        i.category === category &&
        i.storedIn === storedIn &&
        i.durability > 0.99 &&
        (expiresAtHours === undefined
          ? i.expiresAtHours === undefined
          : i.expiresAtHours !== undefined && Math.abs(i.expiresAtHours - expiresAtHours) <= 1.0),
    );
    if (existing) {
      existing.quantity += quantity;
      return existing;
    }
  }
  const created: InventoryItem = {
    instanceId: makeId(category, state.player.nextItemSeq++),
    itemId,
    category,
    quantity,
    durability: 1.0,
    storedIn,
    ...(expiresAtHours !== undefined ? { expiresAtHours } : {}),
  };
  state.inventory.push(created);
  return created;
}

export function getInventoryItem(
  state: GameState,
  instanceId: string | null,
): InventoryItem | null {
  if (!instanceId) return null;
  return state.inventory.find((i) => i.instanceId === instanceId) ?? null;
}

export function hasPermanentItem(state: GameState, itemId: string): boolean {
  return state.inventory.some((i) => i.itemId === itemId && i.quantity > 0);
}

export function countBaitQty(state: GameState, baitItemId: string): number {
  const nowHours = getSimHours(state.player);
  let total = 0;
  for (const item of state.inventory) {
    if (
      item.category === 'bait' &&
      item.itemId === baitItemId &&
      item.storedIn === 'backpack' &&
      !isItemExpired(item, nowHours)
    ) {
      total += item.quantity;
    }
  }
  return total;
}

export function consumeOneBait(state: GameState, baitItemId: string): boolean {
  const nowHours = getSimHours(state.player);
  const candidates = state.inventory.filter(
    (i) =>
      i.category === 'bait' &&
      i.itemId === baitItemId &&
      i.storedIn === 'backpack' &&
      i.quantity > 0 &&
      !isItemExpired(i, nowHours),
  );
  if (candidates.length === 0) return false;
  candidates.sort((a, b) => (a.expiresAtHours ?? Number.POSITIVE_INFINITY) - (b.expiresAtHours ?? Number.POSITIVE_INFINITY));
  const stack = candidates[0]!;
  stack.quantity -= 1;
  if (stack.quantity <= 0) {
    state.inventory = state.inventory.filter((i) => i.instanceId !== stack.instanceId);
  }
  return true;
}

export function transferInventoryLocation(
  state: GameState,
  instanceId: string,
  target: 'backpack' | 'cabin_chest',
): { ok: true } | { ok: false; reason: string } {
  if (target === 'cabin_chest' && !state.cabinUpgrades['cabin_chest']) {
    return { ok: false, reason: 'CHEST_NOT_UNLOCKED' };
  }
  const item = state.inventory.find((i) => i.instanceId === instanceId);
  if (!item) return { ok: false, reason: 'ITEM_NOT_FOUND' };
  if (target === 'cabin_chest') {
    const chestCount = state.inventory.filter((i) => i.storedIn === 'cabin_chest').length;
    if (chestCount >= 100) return { ok: false, reason: 'CHEST_FULL' };
  }
  item.storedIn = target;
  return { ok: true };
}
