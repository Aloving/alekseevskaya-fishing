/**
 * 3-slot RR 1.6 modular rig builder, Weakest Link & blank physics computation.
 */
import { clamp } from '../rng';
import type {
  FeederMountType,
  GameState,
  InventoryItem,
  RigEffectiveStrengths,
  RigSlot,
  RigType,
  ShopCatalog,
} from '../types';
import {
  findBiteAlarmDef,
  findFeederGumDef,
  findFeederWeightDef,
  findFloatDef,
  findLeaderDef,
  findLineDef,
  findReelDef,
  findRodDef,
} from './catalogLookup';

export { createIdleRodState, createInitialGameState } from './stateFactory';

export type EquipSlotField =
  | 'rodInstanceId'
  | 'reelInstanceId'
  | 'lineInstanceId'
  | 'leaderInstanceId'
  | 'hookInstanceId'
  | 'floatInstanceId'
  | 'feederWeightInstanceId'
  | 'biteAlarmInstanceId'
  | 'feederGumInstanceId'
  | 'baitItemId';

export function resolveEffectiveRigType(
  slot: RigSlot,
  rodType: RigType,
  supportedRigs: readonly RigType[],
): RigType {
  if (slot.rigMode && supportedRigs.includes(slot.rigMode)) return slot.rigMode;
  if (supportedRigs.includes('feeder') && slot.feederWeightInstanceId && !slot.floatInstanceId) {
    return 'feeder';
  }
  return supportedRigs[0] ?? rodType;
}

export function computeRigStrengths(
  slot: RigSlot,
  inventory: readonly InventoryItem[],
  shop: ShopCatalog,
): RigEffectiveStrengths | null {
  const rodItem = inventory.find((i) => i.instanceId === slot.rodInstanceId);
  const lineItem = inventory.find((i) => i.instanceId === slot.lineInstanceId);
  if (!rodItem || !lineItem || rodItem.durability <= 0 || lineItem.quantity <= 0) return null;

  const rodDef = findRodDef(shop, rodItem.itemId);
  const lineDef = findLineDef(shop, lineItem.itemId);
  if (!rodDef || !lineDef) return null;

  const reelItem = inventory.find((i) => i.instanceId === slot.reelInstanceId);
  const reelDef = reelItem ? findReelDef(shop, reelItem.itemId) : null;
  const leaderItem = inventory.find((i) => i.instanceId === slot.leaderInstanceId);
  const leaderDef = leaderItem ? findLeaderDef(shop, leaderItem.itemId) : null;
  const floatItem = inventory.find((i) => i.instanceId === slot.floatInstanceId && i.quantity > 0);
  const floatDef = floatItem ? findFloatDef(shop, floatItem.itemId) : null;
  const fwItem = inventory.find((i) => i.instanceId === slot.feederWeightInstanceId && i.quantity > 0);
  const feederWeightDef = fwItem ? findFeederWeightDef(shop, fwItem.itemId) : null;
  const alarmItem = inventory.find((i) => i.instanceId === slot.biteAlarmInstanceId && i.quantity > 0);
  const biteAlarmDef = alarmItem ? findBiteAlarmDef(shop, alarmItem.itemId) : null;
  const gumItem = inventory.find((i) => i.instanceId === slot.feederGumInstanceId && i.quantity > 0);
  const feederGumDef = gumItem ? findFeederGumDef(shop, gumItem.itemId) : null;

  const supportedRigs: readonly RigType[] = rodDef.supportedRigs?.length ? rodDef.supportedRigs : [rodDef.type];
  const rigType = resolveEffectiveRigType(slot, rodDef.type, supportedRigs);

  const rodMaxLoadKg = Math.max(0.1, rodDef.maxLoadKg * rodItem.durability);
  const reelDragMaxKg = reelDef ? Math.max(0.2, reelDef.dragPowerKg * (reelItem?.durability ?? 1)) : 2.0;
  const lineBreakLoadKg = Math.max(0.1, lineDef.breakLoadKg * lineItem.durability);
  const leaderBreakLoadKg =
    leaderDef && leaderItem && leaderItem.quantity > 0
      ? Math.max(0.1, leaderDef.breakLoadKg * leaderItem.durability)
      : null;

  let effectiveLineBreakKg = lineBreakLoadKg;
  let lineDiameterMm = lineDef.diameterMm;
  let lineVisibilityMult = lineDef.visibilityMult ?? 1.0;
  let weakestLink: 'leader' | 'line' | 'rod' = 'line';

  if (leaderBreakLoadKg !== null && leaderDef) {
    lineDiameterMm = leaderDef.diameterMm;
    lineVisibilityMult = leaderDef.visibilityMult ?? 1.0;
    if (leaderBreakLoadKg <= lineBreakLoadKg) {
      effectiveLineBreakKg = leaderBreakLoadKg;
      weakestLink = 'leader';
    }
  }
  if (rodMaxLoadKg < effectiveLineBreakKg) weakestLink = 'rod';

  let castRangeMeters = rodDef.castRangeMeters;
  if (rigType === 'float' && floatDef) {
    castRangeMeters *= 1 + floatDef.castRangeBonus;
  } else if (rigType === 'feeder') {
    if (rodDef.type !== 'feeder') castRangeMeters *= 0.92;
    if (feederWeightDef) castRangeMeters *= 1 + feederWeightDef.castRangeBonus;
  }

  const rawMount: FeederMountType = slot.feederMount ?? 'sliding';
  const feederMount: FeederMountType =
    rawMount === 'method' && !feederWeightDef?.allowsMethod ? 'sliding' : rawMount;

  const baseShock = rodDef.shockAbsorption ?? (rodDef.id.includes('bamboo') ? 0.05 : 0.24);
  const gumShock = rigType === 'feeder' && feederGumDef ? feederGumDef.shockAbsorptionBonus : 0;

  return {
    rodMaxLoadKg,
    reelDragMaxKg,
    lineBreakLoadKg,
    leaderBreakLoadKg,
    lineDiameterMm,
    effectiveLineBreakKg,
    hasAntiBiteOff: Boolean(leaderDef?.antiBiteOff),
    weakestLink,
    castRangeMeters: Math.round(castRangeMeters * 10) / 10,
    rigType,
    supportedRigs,
    rodAction: rodDef.action ?? (rodDef.id.includes('bamboo') ? 'stiff_bamboo' : 'medium'),
    shockAbsorption: clamp(baseShock + gumShock, 0.03, 0.65),
    sensitivity: rodDef.sensitivity ?? 1.0,
    castAccuracy: rodDef.castAccuracy ?? 0.94,
    wearResistance: rodDef.wearResistance ?? 1.0,
    dragSmoothness: reelDef?.dragSmoothness ?? 0.62,
    lineStretch: lineDef.stretch ?? (lineDef.material === 'braid' ? 0.01 : 0.14),
    lineVisibilityMult,
    floatDef: rigType === 'float' ? floatDef : null,
    feederWeightDef: rigType === 'feeder' ? feederWeightDef : null,
    biteAlarmDef: rigType === 'feeder' ? biteAlarmDef : null,
    feederGumDef: rigType === 'feeder' ? feederGumDef : null,
    feederMount,
    hasReel: Boolean(reelDef),
  };
}

export function equipToSlot(
  state: GameState,
  slotIndex: 0 | 1 | 2,
  field: EquipSlotField,
  value: string | null,
): void {
  const slot = state.rigSlots[slotIndex];
  const uniquePerSlot = field !== 'baitItemId' && field !== 'hookInstanceId';
  if (value !== null && uniquePerSlot) {
    for (const other of state.rigSlots) {
      if (other.slotIndex !== slotIndex && other[field] === value) {
        other[field] = null;
      }
    }
  }
  slot[field] = value;
  if (field === 'floatInstanceId' && value !== null) slot.rigMode = 'float';
  if (field === 'feederWeightInstanceId' && value !== null) slot.rigMode = 'feeder';
}

export function setSlotRigMode(state: GameState, slotIndex: 0 | 1 | 2, mode: RigType): void {
  state.rigSlots[slotIndex].rigMode = mode;
}

export function setSlotFeederMount(state: GameState, slotIndex: 0 | 1 | 2, mount: FeederMountType): void {
  state.rigSlots[slotIndex].feederMount = mount;
}

export function setSlotDepth(state: GameState, slotIndex: 0 | 1 | 2, meters: number): void {
  state.rigSlots[slotIndex].floatDepthMeters = clamp(Math.round(meters * 10) / 10, 0.2, 8.0);
}

export function setSlotDrag(state: GameState, slotIndex: 0 | 1 | 2, level: number): void {
  state.rigSlots[slotIndex].dragLevel = clamp(Math.round(level), 1, 10);
}

export function setSlotRetrieveSpeed(state: GameState, slotIndex: 0 | 1 | 2, level: number): void {
  state.rigSlots[slotIndex].retrieveSpeedLevel = clamp(Math.round(level), 1, 5);
}
