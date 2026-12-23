/**
 * 3-slot RR 1.6 rig builder, Weakest Link effective strength computation, and GameState factory.
 */
import { initWaterbodyEcosystem } from '../ecosystem';
import { clamp, createRng } from '../rng';
import type {
  GameCatalogs,
  GameState,
  InventoryItem,
  RigEffectiveStrengths,
  RigSlot,
  RodRuntimeState,
  ShopCatalog,
  WaterbodyConfig,
} from '../types';
import { createInitialWeather } from '../weather';
import { findLeaderDef, findLineDef, findReelDef, findRodDef } from './catalogLookup';
import { addInventoryItem } from './storageOps';

export function createIdleRodState(slotIndex: 0 | 1 | 2): RodRuntimeState {
  return {
    slotIndex,
    phase: 'idle',
    castX: 0.5,
    castY: 0.55,
    waterDepthAtCast: 1.5,
    effectiveHookDepth: 1.2,
    lineOutMeters: 0,
    rodLoadRatio: 0,
    lineLoadRatio: 0,
    bite: null,
    hooked: null,
    snag: null,
    elapsedWaitingSec: 0,
    spinRetrieveProgress: 0,
    lastOutcome: null,
  };
}

export function computeRigStrengths(
  slot: RigSlot,
  inventory: readonly InventoryItem[],
  shop: ShopCatalog,
): RigEffectiveStrengths | null {
  const rodItem = inventory.find((i) => i.instanceId === slot.rodInstanceId);
  const lineItem = inventory.find((i) => i.instanceId === slot.lineInstanceId);
  if (!rodItem || !lineItem || rodItem.durability <= 0 || lineItem.quantity <= 0) {
    return null;
  }

  const rodDef = findRodDef(shop, rodItem.itemId);
  const lineDef = findLineDef(shop, lineItem.itemId);
  if (!rodDef || !lineDef) return null;

  const reelItem = inventory.find((i) => i.instanceId === slot.reelInstanceId);
  const reelDef = reelItem ? findReelDef(shop, reelItem.itemId) : null;
  const leaderItem = inventory.find((i) => i.instanceId === slot.leaderInstanceId);
  const leaderDef = leaderItem ? findLeaderDef(shop, leaderItem.itemId) : null;

  const rodMaxLoadKg = Math.max(0.1, rodDef.maxLoadKg * rodItem.durability);
  const reelDragMaxKg = reelDef ? Math.max(0.2, reelDef.dragPowerKg * (reelItem?.durability ?? 1)) : 2.0;
  const lineBreakLoadKg = Math.max(0.1, lineDef.breakLoadKg * lineItem.durability);
  const leaderBreakLoadKg =
    leaderDef && leaderItem && leaderItem.quantity > 0
      ? Math.max(0.1, leaderDef.breakLoadKg * leaderItem.durability)
      : null;

  let effectiveLineBreakKg = lineBreakLoadKg;
  let lineDiameterMm = lineDef.diameterMm;
  let weakestLink: 'leader' | 'line' | 'rod' = 'line';

  if (leaderBreakLoadKg !== null && leaderDef) {
    lineDiameterMm = leaderDef.diameterMm;
    if (leaderBreakLoadKg <= lineBreakLoadKg) {
      effectiveLineBreakKg = leaderBreakLoadKg;
      weakestLink = 'leader';
    }
  }
  if (rodMaxLoadKg < effectiveLineBreakKg) {
    weakestLink = 'rod';
  }

  return {
    rodMaxLoadKg,
    reelDragMaxKg,
    lineBreakLoadKg,
    leaderBreakLoadKg,
    lineDiameterMm,
    effectiveLineBreakKg,
    hasAntiBiteOff: Boolean(leaderDef?.antiBiteOff),
    weakestLink,
    castRangeMeters: rodDef.castRangeMeters,
    rigType: rodDef.type,
  };
}

export function equipToSlot(
  state: GameState,
  slotIndex: 0 | 1 | 2,
  field: 'rodInstanceId' | 'reelInstanceId' | 'lineInstanceId' | 'leaderInstanceId' | 'hookInstanceId' | 'baitItemId',
  value: string | null,
): void {
  const slot = state.rigSlots[slotIndex];
  if (value !== null && field !== 'baitItemId' && field !== 'hookInstanceId') {
    for (const other of state.rigSlots) {
      if (other.slotIndex !== slotIndex && other[field] === value) {
        other[field] = null;
      }
    }
  }
  slot[field] = value;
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

export function createInitialGameState(
  catalogs: GameCatalogs,
  waterbodies: readonly WaterbodyConfig[],
  seed = 20261223,
  initialNodeId = 'spot_buzuluk_bridge',
): GameState {
  const rng = createRng(seed);
  const waterbodyConfigs: Record<string, WaterbodyConfig> = {};
  const ecosystems: GameState['ecosystems'] = {};

  for (const wb of waterbodies) {
    waterbodyConfigs[wb.id] = wb;
    ecosystems[wb.id] = initWaterbodyEcosystem(wb, catalogs.species, catalogs.speciesMap, rng);
  }

  const cabinUpgrades: Record<string, boolean> = {};
  for (const upg of catalogs.shop.cabinUpgrades) {
    cabinUpgrades[upg.id] = Boolean(upg.ownedByDefault);
  }

  const state: GameState = {
    version: 1,
    seed,
    player: {
      name: 'Рыбак',
      money: 350,
      hunger: 96,
      thirst: 96,
      energy: 98,
      currentNodeId: initialNodeId,
      simDay: 1,
      simHour: 5.5,
      lastDailyKitDay: 0,
      nextItemSeq: 1,
      nextFishSeq: 1,
      nextPinSeq: 1,
      totalCaughtCount: 0,
      personalBestWeightKg: 0,
      personalBestSpeciesId: null,
    },
    cabinUpgrades,
    inventory: [],
    preparedGroundbaits: [],
    selectedGroundbaitId: null,
    rigSlots: [
      { slotIndex: 0, rodInstanceId: null, reelInstanceId: null, lineInstanceId: null, leaderInstanceId: null, hookInstanceId: null, baitItemId: 'maggot', floatDepthMeters: 1.2, dragLevel: 4 },
      { slotIndex: 1, rodInstanceId: null, reelInstanceId: null, lineInstanceId: null, leaderInstanceId: null, hookInstanceId: null, baitItemId: 'bread', floatDepthMeters: 1.5, dragLevel: 4 },
      { slotIndex: 2, rodInstanceId: null, reelInstanceId: null, lineInstanceId: null, leaderInstanceId: null, hookInstanceId: null, baitItemId: null, floatDepthMeters: 1.5, dragLevel: 4 },
    ],
    rodStates: [createIdleRodState(0), createIdleRodState(1), createIdleRodState(2)],
    activeSlotIndex: 0,
    keepnet: [],
    weather: createInitialWeather(rng),
    waterbodyConfigs,
    ecosystems,
    userPins: [],
    encounterLog: [],
    eventFeed: [
      'Добро пожаловать в станицу Алексеевскую! Кликните по воде ближе к берегу, чтобы забросить поплавок. При поклёвке — [Space], тянуть — [G] или ЛКМ.',
    ],
  };

  const starterRod = addInventoryItem(state, 'rod', 'rod_bamboo_old', 1);
  const starterReel = addInventoryItem(state, 'reel', 'reel_nevskaya', 1);
  const starterLine = addInventoryItem(state, 'line', 'line_klinskaya_018', 1);
  const starterHook = addInventoryItem(state, 'hook', 'hook_simple_10', 8);
  addInventoryItem(state, 'hook', 'hook_universal_6', 5);
  addInventoryItem(state, 'bait', 'maggot', 35);
  addInventoryItem(state, 'bait', 'worm', 30);
  addInventoryItem(state, 'bait', 'bread', 30);
  addInventoryItem(state, 'bait', 'pearl_barley', 20);
  addInventoryItem(state, 'groundbait', 'gb_breadcrumbs', 2);
  addInventoryItem(state, 'food', 'food_bread_tea', 2);
  addInventoryItem(state, 'food', 'drink_spring_water', 2);

  state.rigSlots[0] = {
    slotIndex: 0,
    rodInstanceId: starterRod.instanceId,
    reelInstanceId: starterReel.instanceId,
    lineInstanceId: starterLine.instanceId,
    leaderInstanceId: null,
    hookInstanceId: starterHook.instanceId,
    baitItemId: 'maggot',
    floatDepthMeters: 1.2,
    dragLevel: 4,
  };

  return state;
}
