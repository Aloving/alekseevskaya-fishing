/**
 * Pure GameState mutation helpers shared by GameStateBuilder, tests, and the dev-only Lab panel.
 * Deterministic: no Math.random / Date.now / DOM.
 */
import { lengthFromWeightKg } from '../core/ecosystem';
import {
  addInventoryItem,
  computeBaitExpiresAtHours,
  equipToSlot,
  type EquipSlotField,
  setSlotRigMode,
} from '../core/inventory';
import { clamp } from '../core/rng';
import { retrieveToIdle } from '../core/simulation';
import type {
  GameCatalogs,
  GameState,
  InventoryItem,
  ItemCategory,
  KeepnetFish,
  RigType,
} from '../core/types';
import { findWorldNode } from '../core/worldMap';
import { findCatalogItem, listCatalogItems } from './catalogIndex';

export interface LabRigSpec {
  readonly rigMode: RigType;
  readonly rod: string;
  readonly reel: string;
  readonly line: string;
  readonly leader?: string;
  readonly hook?: string;
  readonly float?: string;
  readonly feederWeight?: string;
  readonly biteAlarm?: string;
  readonly feederGum?: string;
  readonly bait?: string;
}

export interface MakeKeepnetFishParams {
  readonly speciesId: string;
  readonly weightKg: number;
  readonly waterbodyId?: string;
  readonly smoked?: boolean;
  readonly usedAsLiveBait?: boolean;
}

export function setMoney(state: GameState, amount: number): void {
  state.player.money = Math.max(0, Math.round(amount));
}

export function setSimTime(state: GameState, day: number, hour: number): void {
  state.player.simDay = Math.max(1, Math.floor(day));
  state.player.simHour = ((hour % 24) + 24) % 24;
}

export function setNeeds(
  state: GameState,
  needs: { readonly hunger?: number; readonly energy?: number; readonly thirst?: number },
): void {
  if (needs.hunger !== undefined) state.player.hunger = clamp(needs.hunger, 0, 100);
  if (needs.energy !== undefined) state.player.energy = clamp(needs.energy, 0, 100);
  if (needs.thirst !== undefined) state.player.thirst = clamp(needs.thirst, 0, 100);
}

export function clearInventory(state: GameState): void {
  state.inventory = [];
  for (const slot of state.rigSlots) {
    slot.rodInstanceId = null;
    slot.reelInstanceId = null;
    slot.lineInstanceId = null;
    slot.leaderInstanceId = null;
    slot.hookInstanceId = null;
    slot.floatInstanceId = null;
    slot.feederWeightInstanceId = null;
    slot.biteAlarmInstanceId = null;
    slot.feederGumInstanceId = null;
    slot.baitItemId = null;
  }
}

export function clearKeepnet(state: GameState): void {
  state.keepnet = [];
}

export function grantItem(
  state: GameState,
  catalogs: GameCatalogs,
  category: ItemCategory,
  itemId: string,
  qty = 1,
  opts?: { readonly storedIn?: 'backpack' | 'cabin_chest'; readonly durability?: number },
): { readonly ok: true; readonly item: InventoryItem } | { readonly ok: false; readonly reason: 'UNKNOWN_ITEM' } {
  if (!findCatalogItem(catalogs, category, itemId)) {
    return { ok: false, reason: 'UNKNOWN_ITEM' };
  }
  const safeQty = Math.max(1, Math.round(qty));
  const storedIn = opts?.storedIn ?? 'backpack';
  const expiresAtHours =
    category === 'bait' ? computeBaitExpiresAtHours(state, catalogs.shop, itemId) : undefined;
  const item = addInventoryItem(state, category, itemId, safeQty, storedIn, expiresAtHours);
  if (opts?.durability !== undefined) {
    item.durability = clamp(opts.durability, 0.01, 1);
  }
  return { ok: true, item };
}

export function grantSuperInventory(
  state: GameState,
  catalogs: GameCatalogs,
  opts?: { readonly gearQty?: number; readonly stackQty?: number },
): void {
  const gearQty = opts?.gearQty ?? 1;
  const stackQty = opts?.stackQty ?? 999;
  for (const ref of listCatalogItems(catalogs)) {
    const targetQty = ref.stackable ? stackQty : gearQty;
    const existingQty = state.inventory
      .filter((i) => i.category === ref.category && i.itemId === ref.itemId && i.storedIn === 'backpack')
      .reduce((sum, i) => sum + i.quantity, 0);
    if (existingQty >= targetQty) continue;
    const missing = targetQty - existingQty;
    if (ref.stackable) {
      grantItem(state, catalogs, ref.category, ref.itemId, missing, { storedIn: 'backpack' });
    } else {
      for (let n = 0; n < missing; n++) {
        grantItem(state, catalogs, ref.category, ref.itemId, 1, { storedIn: 'backpack' });
      }
    }
  }
}

function findOrGrantPart(
  state: GameState,
  catalogs: GameCatalogs,
  slotIndex: 0 | 1 | 2,
  field: EquipSlotField,
  category: ItemCategory,
  itemId: string,
): { readonly ok: true; readonly instanceId: string } | { readonly ok: false; readonly error: string } {
  const usedElsewhere = new Set<string>();
  const uniquePerSlot = field !== 'baitItemId' && field !== 'hookInstanceId';
  if (uniquePerSlot) {
    for (const s of state.rigSlots) {
      if (s.slotIndex === slotIndex) continue;
      const v = s[field];
      if (v) usedElsewhere.add(v);
    }
  }
  const reusable = state.inventory.find(
    (i) =>
      i.category === category &&
      i.itemId === itemId &&
      i.storedIn === 'backpack' &&
      i.quantity > 0 &&
      i.durability > 0.05 &&
      !usedElsewhere.has(i.instanceId),
  );
  if (reusable) return { ok: true, instanceId: reusable.instanceId };
  const granted = grantItem(state, catalogs, category, itemId, 1, { storedIn: 'backpack' });
  if (!granted.ok) return { ok: false, error: `Unknown ${category}: ${itemId}` };
  return { ok: true, instanceId: granted.item.instanceId };
}

export function equipRig(
  state: GameState,
  catalogs: GameCatalogs,
  slotIndex: 0 | 1 | 2,
  spec: LabRigSpec,
): { readonly ok: boolean; readonly errors: string[] } {
  const errors: string[] = [];
  const parts: readonly [EquipSlotField, ItemCategory, string | undefined][] = [
    ['rodInstanceId', 'rod', spec.rod],
    ['reelInstanceId', 'reel', spec.reel],
    ['lineInstanceId', 'line', spec.line],
    ['leaderInstanceId', 'leader', spec.leader],
    ['hookInstanceId', 'hook', spec.hook],
    ['floatInstanceId', 'float', spec.float],
    ['feederWeightInstanceId', 'feeder_weight', spec.feederWeight],
    ['biteAlarmInstanceId', 'bite_alarm', spec.biteAlarm],
    ['feederGumInstanceId', 'feeder_gum', spec.feederGum],
  ];

  // Clear optional parts not specified so switching modes doesn't leave stale float/feeder parts
  const slot = state.rigSlots[slotIndex];
  slot.leaderInstanceId = null;
  slot.hookInstanceId = null;
  slot.floatInstanceId = null;
  slot.feederWeightInstanceId = null;
  slot.biteAlarmInstanceId = null;
  slot.feederGumInstanceId = null;

  for (const [field, category, itemId] of parts) {
    if (!itemId) continue;
    const res = findOrGrantPart(state, catalogs, slotIndex, field, category, itemId);
    if (!res.ok) errors.push(res.error);
    else equipToSlot(state, slotIndex, field, res.instanceId);
  }

  setSlotRigMode(state, slotIndex, spec.rigMode);

  if (spec.bait) {
    const existingQty = state.inventory
      .filter((i) => i.category === 'bait' && i.itemId === spec.bait && i.storedIn === 'backpack')
      .reduce((sum, i) => sum + i.quantity, 0);
    if (existingQty < 1) {
      const granted = grantItem(state, catalogs, 'bait', spec.bait, 20, { storedIn: 'backpack' });
      if (!granted.ok) errors.push(`Unknown bait: ${spec.bait}`);
      else equipToSlot(state, slotIndex, 'baitItemId', spec.bait);
    } else {
      equipToSlot(state, slotIndex, 'baitItemId', spec.bait);
    }
  } else {
    equipToSlot(state, slotIndex, 'baitItemId', null);
  }

  return { ok: errors.length === 0, errors };
}

export function makeKeepnetFish(
  state: GameState,
  catalogs: GameCatalogs,
  params: MakeKeepnetFishParams,
): { readonly ok: true; readonly fish: KeepnetFish } | { readonly ok: false; readonly reason: 'UNKNOWN_SPECIES' } {
  const sp = catalogs.speciesMap[params.speciesId];
  if (!sp) return { ok: false, reason: 'UNKNOWN_SPECIES' };
  const defaultWb = Object.keys(state.waterbodyConfigs)[0] ?? 'chiganak';
  const weightKg = Math.max(0.01, Math.round(params.weightKg * 1000) / 1000);
  const fish: KeepnetFish = {
    id: state.player.nextFishSeq++,
    speciesId: params.speciesId,
    weightKg,
    lengthCm: lengthFromWeightKg(sp, weightKg),
    caughtDay: state.player.simDay,
    caughtWaterbodyId: params.waterbodyId ?? defaultWb,
    isTrophy: weightKg >= sp.trophyWeightKg,
    usedAsLiveBait: Boolean(params.usedAsLiveBait),
    smoked: Boolean(params.smoked),
  };
  state.keepnet.push(fish);
  return { ok: true, fish };
}

export function setCabinUpgrades(
  state: GameState,
  catalogs: GameCatalogs,
  spec: 'all' | readonly string[],
): void {
  if (spec === 'all') {
    for (const u of catalogs.shop.cabinUpgrades) state.cabinUpgrades[u.id] = true;
    return;
  }
  const set = new Set(spec);
  for (const u of catalogs.shop.cabinUpgrades) {
    state.cabinUpgrades[u.id] = Boolean(u.ownedByDefault) || set.has(u.id);
  }
}

export function resetDailyKit(state: GameState): void {
  state.player.lastDailyKitDay = 0;
}

export function teleport(
  state: GameState,
  catalogs: GameCatalogs,
  nodeId: string,
): { readonly ok: true } | { readonly ok: false; readonly reason: 'NODE_NOT_FOUND' } {
  const node = findWorldNode(catalogs.region, nodeId);
  if (!node) return { ok: false, reason: 'NODE_NOT_FOUND' };
  for (const idx of [0, 1, 2] as const) {
    retrieveToIdle(state, idx);
  }
  state.player.currentNodeId = nodeId;
  return { ok: true };
}
