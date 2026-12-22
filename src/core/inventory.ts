/**
 * Inventory, 3-slot RR 1.6 rig assembly, Weakest Link Rule, Shop transactions,
 * keepnet operations (sell / release / live bait), and Daily Starter Kit.
 * Pure TypeScript — zero DOM, zero Math.random, zero Date.now.
 */
import { initWaterbodyEcosystem, recordFishOutcome } from './ecosystem';
import { clamp, createRng, makeId } from './rng';
import type {
  BaitDef,
  GameCatalogs,
  GameState,
  HookOrToolDef,
  InventoryItem,
  ItemCategory,
  KeepnetFish,
  LeaderDef,
  LineDef,
  ReelDef,
  RigEffectiveStrengths,
  RigSlot,
  RodDef,
  RodRuntimeState,
  ShopCatalog,
  WaterbodyConfig,
} from './types';
import { createInitialWeather } from './weather';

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

export function addInventoryItem(
  state: GameState,
  category: ItemCategory,
  itemId: string,
  quantity: number,
  storedIn: 'backpack' | 'cabin_chest' = 'backpack',
): InventoryItem {
  // Stack consumables in the same storage location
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
    rigSlots: [
      {
        slotIndex: 0,
        rodInstanceId: null,
        reelInstanceId: null,
        lineInstanceId: null,
        leaderInstanceId: null,
        hookInstanceId: null,
        baitItemId: 'worm',
        floatDepthMeters: 1.5,
        dragLevel: 5,
      },
      {
        slotIndex: 1,
        rodInstanceId: null,
        reelInstanceId: null,
        lineInstanceId: null,
        leaderInstanceId: null,
        hookInstanceId: null,
        baitItemId: 'bread',
        floatDepthMeters: 1.8,
        dragLevel: 5,
      },
      {
        slotIndex: 2,
        rodInstanceId: null,
        reelInstanceId: null,
        lineInstanceId: null,
        leaderInstanceId: null,
        hookInstanceId: null,
        baitItemId: null,
        floatDepthMeters: 1.5,
        dragLevel: 5,
      },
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
      'Добро пожаловать в станицу Алексеевскую! Выберите точку на воде и кликните, чтобы забросить удочку.',
    ],
  };

  // Starter loadout (ready to fish immediately!)
  const starterRod = addInventoryItem(state, 'rod', 'rod_bamboo_old', 1);
  const starterReel = addInventoryItem(state, 'reel', 'reel_nevskaya', 1);
  const starterLine = addInventoryItem(state, 'line', 'line_klinskaya_018', 1);
  const starterHook = addInventoryItem(state, 'hook', 'hook_universal_6', 5);
  addInventoryItem(state, 'hook', 'hook_simple_10', 5);
  addInventoryItem(state, 'bait', 'worm', 30);
  addInventoryItem(state, 'bait', 'bread', 30);
  addInventoryItem(state, 'bait', 'maggot', 25);
  addInventoryItem(state, 'bait', 'pearl_barley', 20);
  addInventoryItem(state, 'groundbait', 'gb_breadcrumbs', 2);
  addInventoryItem(state, 'food', 'food_bread_tea', 2);

  state.rigSlots[0] = {
    slotIndex: 0,
    rodInstanceId: starterRod.instanceId,
    reelInstanceId: starterReel.instanceId,
    lineInstanceId: starterLine.instanceId,
    leaderInstanceId: null,
    hookInstanceId: starterHook.instanceId,
    baitItemId: 'worm',
    floatDepthMeters: 1.5,
    dragLevel: 5,
  };

  return state;
}

export function equipToSlot(
  state: GameState,
  slotIndex: 0 | 1 | 2,
  field: 'rodInstanceId' | 'reelInstanceId' | 'lineInstanceId' | 'leaderInstanceId' | 'hookInstanceId' | 'baitItemId',
  value: string | null,
): void {
  const slot = state.rigSlots[slotIndex];
  // Prevent same rod/reel/line/leader instance from being mounted on two slots simultaneously
  if (value !== null && field !== 'baitItemId' && field !== 'hookInstanceId') {
    for (const other of state.rigSlots) {
      if (other.slotIndex === slotIndex) continue;
      if (other[field] === value) {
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

export function buyShopItem(
  state: GameState,
  shop: ShopCatalog,
  category: ItemCategory,
  itemId: string,
): { ok: true; spent: number; name: string } | { ok: false; reason: string } {
  let price = 0;
  let qty = 1;
  let name = itemId;

  switch (category) {
    case 'rod': {
      const d = shop.rods.find((r) => r.id === itemId);
      if (!d) return { ok: false, reason: 'ITEM_NOT_FOUND' };
      price = d.price;
      name = d.name;
      break;
    }
    case 'reel': {
      const d = shop.reels.find((r) => r.id === itemId);
      if (!d) return { ok: false, reason: 'ITEM_NOT_FOUND' };
      price = d.price;
      name = d.name;
      break;
    }
    case 'line': {
      const d = shop.lines.find((l) => l.id === itemId);
      if (!d) return { ok: false, reason: 'ITEM_NOT_FOUND' };
      price = d.price;
      name = d.name;
      break;
    }
    case 'leader': {
      const d = shop.leaders.find((l) => l.id === itemId);
      if (!d) return { ok: false, reason: 'ITEM_NOT_FOUND' };
      price = d.price;
      name = d.name;
      break;
    }
    case 'hook':
    case 'tool': {
      const d = shop.hooksAndTools.find((h) => h.id === itemId);
      if (!d) return { ok: false, reason: 'ITEM_NOT_FOUND' };
      price = d.price;
      name = d.name;
      break;
    }
    case 'bait': {
      const d = shop.baits.find((b) => b.id === itemId);
      if (!d) return { ok: false, reason: 'ITEM_NOT_FOUND' };
      price = d.price;
      qty = d.packQty;
      name = `${d.name} ×${qty}`;
      break;
    }
    case 'groundbait': {
      const d = shop.groundbaits.find((g) => g.id === itemId);
      if (!d) return { ok: false, reason: 'ITEM_NOT_FOUND' };
      price = d.price;
      name = d.name;
      break;
    }
    case 'food':
    case 'camp': {
      const d = shop.campingAndFood.find((f) => f.id === itemId);
      if (!d || d.price <= 0) return { ok: false, reason: 'NOT_BUYABLE' };
      if (d.permanentTool && hasPermanentItem(state, itemId)) {
        return { ok: false, reason: 'ALREADY_OWNED' };
      }
      price = d.price;
      name = d.name;
      break;
    }
  }

  if (state.player.money < price) {
    return { ok: false, reason: 'NOT_ENOUGH_MONEY' };
  }

  state.player.money -= price;
  addInventoryItem(state, category, itemId, qty, 'backpack');
  return { ok: true, spent: price, name };
}

export function getFishSellPrice(
  fish: KeepnetFish,
  catalogs: GameCatalogs,
): number {
  const sp = catalogs.speciesMap[fish.speciesId];
  const pricePerKg = sp?.pricePerKg ?? 100;
  const trophyBonus = fish.isTrophy ? 1.45 : 1.0;
  const smokedBonus = fish.smoked ? 1.35 : 1.0;
  return Math.max(5, Math.round(fish.weightKg * pricePerKg * trophyBonus * smokedBonus));
}

export function sellKeepnetFish(
  state: GameState,
  fishId: number,
  catalogs: GameCatalogs,
): { ok: true; earned: number } | { ok: false; reason: string } {
  const idx = state.keepnet.findIndex((f) => f.id === fishId);
  if (idx < 0) return { ok: false, reason: 'FISH_NOT_FOUND' };
  const fish = state.keepnet[idx];
  if (!fish) return { ok: false, reason: 'FISH_NOT_FOUND' };
  const earned = getFishSellPrice(fish, catalogs);
  state.keepnet.splice(idx, 1);
  state.player.money += earned;
  return { ok: true, earned };
}

export function sellAllKeepnetFish(
  state: GameState,
  catalogs: GameCatalogs,
): { count: number; earned: number } {
  let count = 0;
  let earned = 0;
  for (const fish of state.keepnet) {
    earned += getFishSellPrice(fish, catalogs);
    count++;
  }
  state.keepnet = [];
  state.player.money += earned;
  return { count, earned };
}

export function releaseKeepnetFish(
  state: GameState,
  fishId: number,
  catalogs: GameCatalogs,
  rng: () => number,
): { ok: true; fish: KeepnetFish } | { ok: false; reason: string } {
  const idx = state.keepnet.findIndex((f) => f.id === fishId);
  if (idx < 0) return { ok: false, reason: 'FISH_NOT_FOUND' };
  const fish = state.keepnet[idx];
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
  if (idx < 0) return { ok: false, reason: 'FISH_NOT_FOUND' };
  const fish = state.keepnet[idx];
  if (!fish) return { ok: false, reason: 'FISH_NOT_FOUND' };
  const sp = catalogs.speciesMap[fish.speciesId];
  if (!sp || !sp.canBeLiveBait) {
    return { ok: false, reason: 'NOT_LIVE_BAIT_SPECIES' };
  }
  state.keepnet.splice(idx, 1);
  const baitId = sp.id === 'bleak' || sp.id === 'rudd' ? 'bleak_live' : 'gudgeon_live';
  addInventoryItem(state, 'bait', baitId, 1, 'backpack');
  return {
    ok: true,
    baitId,
    baitName: findBaitDef(catalogs.shop, baitId)?.name ?? baitId,
  };
}

/**
 * Daily Starter Kit (T-08): 1x per simDay. Eliminates soft-lock if all gear breaks.
 */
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
    const freeRod = addInventoryItem(
      state,
      'rod',
      shop.dailyStarterKit.grantRodIfNoneWorking.id,
      1,
      'backpack',
    );
    state.rigSlots[0].rodInstanceId = freeRod.instanceId;
    grantedRod = true;
  }

  for (const entry of shop.dailyStarterKit.guaranteedItems) {
    addInventoryItem(state, entry.category, entry.id, entry.qty, 'backpack');
  }

  const summary = grantedRod
    ? 'Выдана бесплатная удочка 3.5 м + леска, крючки, хлеб, черви, сухари и чай!'
    : 'Выдан ежедневный набор: леска Клинская 0.18, крючки №10 ×3, хлеб ×15, червь ×15, сухари и чай!';

  return { ok: true, grantedRod, summary };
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
