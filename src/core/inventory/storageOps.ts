/**
 * Backpack & cabin chest item stack operations.
 */
import { makeId } from '../rng';
import type { GameState, InventoryItem, ItemCategory } from '../types';

export function addInventoryItem(
  state: GameState,
  category: ItemCategory,
  itemId: string,
  quantity: number,
  storedIn: 'backpack' | 'cabin_chest' = 'backpack',
): InventoryItem {
  const stackable =
    category === 'bait' || category === 'groundbait' || category === 'food' || category === 'hook';
  if (stackable) {
    const existing = state.inventory.find(
      (i) =>
        i.itemId === itemId &&
        i.category === category &&
        i.storedIn === storedIn &&
        i.durability > 0.99,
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
  let total = 0;
  for (const item of state.inventory) {
    if (item.category === 'bait' && item.itemId === baitItemId && item.storedIn === 'backpack') {
      total += item.quantity;
    }
  }
  return total;
}

export function consumeOneBait(state: GameState, baitItemId: string): boolean {
  const stack = state.inventory.find(
    (i) =>
      i.category === 'bait' &&
      i.itemId === baitItemId &&
      i.storedIn === 'backpack' &&
      i.quantity > 0,
  );
  if (!stack) return false;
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
