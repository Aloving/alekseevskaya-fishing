/**
 * Server-authoritative economy engine: loads canonical shop & fish catalogs from data/*.json,
 * computes all purchase/upgrade/sell/smoke/daily-kit/catch operations on the backend,
 * and reconciles untrusted client sync payloads so browser tampering cannot mint money or items.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  cloneBountyProgress,
  computeNonlinearFishPrice,
  doesServerFishMatchOpenBounty,
  getServerGameWeekIndex,
  getServerWeekKey,
  getServerWeeklyBounties,
} from './bountyLogic';
import type {
  EconomyOpResult,
  RegisterCatchInput,
  ServerEconomyState,
  ServerInventoryItem,
  ServerItemCategory,
  ServerKeepnetFish,
} from './economyTypes';

export const STARTING_MONEY = 350;
export const MAX_MONEY = 100_000_000;
export const MAX_KEEPNET_SIZE = 200;
export const DEFAULT_LIVE_BAIT_MAX_WEIGHT_KG = 0.1;

interface ServerShopItemBase {
  readonly id: string;
  readonly name: string;
  readonly price: number;
}

interface ServerBaitDef extends ServerShopItemBase {
  readonly packQty: number;
  readonly shelfLifeGameHours?: number;
}

interface ServerFoodCampDef extends ServerShopItemBase {
  readonly permanentTool?: boolean;
}

interface ServerCabinUpgradeDef extends ServerShopItemBase {
  readonly ownedByDefault?: boolean;
}

interface ServerRodDef extends ServerShopItemBase {
  readonly type?: 'float' | 'feeder' | 'spin';
}

interface ServerDailyStarterKitItemEntry {
  readonly category: ServerItemCategory;
  readonly id: string;
  readonly qty: number;
}

interface ServerDailyStarterKitPreset {
  readonly id: string;
  readonly name: string;
  readonly grantRodIfNoneWorking: {
    readonly id: string;
    readonly name: string;
    readonly type?: 'float' | 'feeder' | 'spin';
  };
  readonly guaranteedItems: readonly ServerDailyStarterKitItemEntry[];
}

interface ServerDailyStarterKit {
  readonly defaultKitId?: string;
  readonly grantRodIfNoneWorking: {
    readonly id: string;
    readonly name: string;
    readonly type?: 'float' | 'feeder' | 'spin';
  };
  readonly guaranteedItems: readonly ServerDailyStarterKitItemEntry[];
  readonly kits?: readonly ServerDailyStarterKitPreset[];
}

export interface ServerShopCatalog {
  readonly dailyStarterKit: ServerDailyStarterKit;
  readonly rods: readonly ServerRodDef[];
  readonly reels: readonly ServerShopItemBase[];
  readonly lines: readonly ServerShopItemBase[];
  readonly leaders: readonly ServerShopItemBase[];
  readonly hooksAndTools: readonly ServerShopItemBase[];
  readonly floats?: readonly ServerShopItemBase[];
  readonly feederWeights?: readonly ServerShopItemBase[];
  readonly biteAlarms?: readonly ServerShopItemBase[];
  readonly feederGums?: readonly ServerShopItemBase[];
  readonly baits: readonly ServerBaitDef[];
  readonly groundbaits: readonly ServerShopItemBase[];
  readonly campingAndFood: readonly ServerFoodCampDef[];
  readonly cabinUpgrades: readonly ServerCabinUpgradeDef[];
}

export interface ServerEconomySpeciesDef {
  readonly id: string;
  readonly name: string;
  readonly canBeLiveBait: boolean;
  readonly liveBaitMaxWeightKg?: number;
  readonly minWeightKg: number;
  readonly maxWeightKg: number;
  readonly trophyWeightKg: number;
  readonly pricePerKg: number;
  readonly growth: {
    readonly weightA: number;
    readonly weightB: number;
  };
}

export interface ServerEconomyCatalogs {
  readonly shop: ServerShopCatalog;
  readonly speciesMap: Readonly<Record<string, ServerEconomySpeciesDef>>;
  readonly waterbodyIds: ReadonlySet<string>;
}

const VALID_CATEGORIES = new Set<ServerItemCategory>([
  'rod',
  'reel',
  'line',
  'leader',
  'hook',
  'tool',
  'float',
  'feeder_weight',
  'bite_alarm',
  'feeder_gum',
  'bait',
  'groundbait',
  'food',
  'camp',
]);

let cachedCatalogs: ServerEconomyCatalogs | null = null;

function resolveDataPath(cwd: string, ...parts: string[]): string {
  const direct = join(cwd, 'data', ...parts);
  if (existsSync(direct)) return direct;
  return join(cwd, '..', 'data', ...parts);
}

export function loadServerEconomyCatalogs(cwd = process.cwd()): ServerEconomyCatalogs {
  if (cachedCatalogs) return cachedCatalogs;
  const shopRaw = JSON.parse(
    readFileSync(resolveDataPath(cwd, 'shop', 'shop_and_camping.json'), 'utf8'),
  ) as ServerShopCatalog;
  const spRaw = JSON.parse(
    readFileSync(resolveDataPath(cwd, 'fish', 'species_14_catalog.json'), 'utf8'),
  ) as { species: ServerEconomySpeciesDef[] };
  const wbRaw = JSON.parse(
    readFileSync(resolveDataPath(cwd, 'maps', 'alekseevskaya_region.json'), 'utf8'),
  ) as { waterbodies: Array<{ id: string }> };

  const speciesMap: Record<string, ServerEconomySpeciesDef> = {};
  for (const sp of spRaw.species) {
    speciesMap[sp.id] = sp;
  }
  const waterbodyIds = new Set(wbRaw.waterbodies.map((w) => w.id));
  cachedCatalogs = { shop: shopRaw, speciesMap, waterbodyIds };
  return cachedCatalogs;
}

export function isValidItemCategory(raw: unknown): raw is ServerItemCategory {
  return typeof raw === 'string' && VALID_CATEGORIES.has(raw as ServerItemCategory);
}

export function cloneServerEconomy(eco: ServerEconomyState): ServerEconomyState {
  return {
    money: eco.money,
    lastDailyKitDay: eco.lastDailyKitDay,
    nextItemSeq: eco.nextItemSeq,
    nextFishSeq: eco.nextFishSeq,
    cabinUpgrades: { ...eco.cabinUpgrades },
    inventory: eco.inventory.map((i) => ({ ...i })),
    keepnet: eco.keepnet.map((f) => ({ ...f })),
    bountyProgress: cloneBountyProgress(eco.bountyProgress),
  };
}

function normalizeSimHours(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 5.5;
  return Math.max(0, Math.min(2_400_000, raw));
}

function computeServerBaitExpiresAt(
  shop: ServerShopCatalog,
  itemId: string,
  currentSimHours: number | undefined,
): number | undefined {
  const def = shop.baits.find((b) => b.id === itemId);
  if (!def || !def.shelfLifeGameHours || def.shelfLifeGameHours <= 0) return undefined;
  return Math.round((normalizeSimHours(currentSimHours) + def.shelfLifeGameHours) * 100) / 100;
}

function addServerItem(
  eco: ServerEconomyState,
  category: ServerItemCategory,
  itemId: string,
  quantity: number,
  storedIn: 'backpack' | 'cabin_chest' = 'backpack',
  expiresAtHours?: number,
): ServerInventoryItem {
  const stackable =
    category === 'bait' || category === 'groundbait' || category === 'food' || category === 'hook';
  if (stackable) {
    const existing = eco.inventory.find(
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
  const created: ServerInventoryItem = {
    instanceId: `${category}_${eco.nextItemSeq++}`,
    itemId,
    category,
    quantity,
    durability: 1.0,
    storedIn,
    ...(expiresAtHours !== undefined ? { expiresAtHours } : {}),
  };
  eco.inventory.push(created);
  return created;
}

function hasServerPermanentItem(eco: ServerEconomyState, itemId: string): boolean {
  return eco.inventory.some((i) => i.itemId === itemId && i.quantity > 0);
}

/**
 * Mirrors createInitialGameState starter pack in src/core/inventory/rigBuilder.ts
 * so brand-new server sessions match the client's starter gear and starting balance (350 ₽).
 */
export function createInitialServerEconomy(
  catalogs = loadServerEconomyCatalogs(),
): ServerEconomyState {
  const cabinUpgrades: Record<string, boolean> = {};
  for (const upg of catalogs.shop.cabinUpgrades) {
    cabinUpgrades[upg.id] = Boolean(upg.ownedByDefault);
  }
  const eco: ServerEconomyState = {
    money: STARTING_MONEY,
    lastDailyKitDay: 0,
    nextItemSeq: 1,
    nextFishSeq: 1,
    cabinUpgrades,
    inventory: [],
    keepnet: [],
    bountyProgress: {},
  };
  addServerItem(eco, 'rod', 'rod_bamboo_old', 1);
  addServerItem(eco, 'reel', 'reel_nevskaya', 1);
  addServerItem(eco, 'line', 'line_klinskaya_018', 1);
  addServerItem(eco, 'float', 'float_quill', 1);
  addServerItem(eco, 'hook', 'hook_simple_10', 8);
  addServerItem(eco, 'hook', 'hook_universal_6', 5);
  addServerItem(eco, 'bait', 'maggot', 35);
  addServerItem(eco, 'bait', 'worm', 30);
  addServerItem(eco, 'bait', 'bread', 30);
  addServerItem(eco, 'bait', 'pearl_barley', 20);
  addServerItem(eco, 'groundbait', 'gb_breadcrumbs', 2);
  addServerItem(eco, 'food', 'food_bread_tea', 2);
  addServerItem(eco, 'food', 'drink_spring_water', 2);
  return eco;
}

/**
 * Safely hydrates ServerEconomyState from a DB row (or migrates legacy pre-003 rows).
 */
export function hydrateServerEconomy(
  rawEconomyJson: unknown,
  fallbackMoney?: number,
  catalogs = loadServerEconomyCatalogs(),
): ServerEconomyState {
  if (rawEconomyJson && typeof rawEconomyJson === 'object' && !Array.isArray(rawEconomyJson)) {
    const o = rawEconomyJson as Record<string, unknown>;
    if (typeof o['money'] === 'number' && Array.isArray(o['inventory']) && Array.isArray(o['keepnet'])) {
      const upgrades: Record<string, boolean> = {};
      for (const upg of catalogs.shop.cabinUpgrades) {
        upgrades[upg.id] = Boolean(upg.ownedByDefault);
      }
      if (o['cabinUpgrades'] && typeof o['cabinUpgrades'] === 'object') {
        for (const [k, v] of Object.entries(o['cabinUpgrades'] as Record<string, unknown>)) {
          if (v === true && catalogs.shop.cabinUpgrades.some((u) => u.id === k)) {
            upgrades[k] = true;
          }
        }
      }
      const inventory: ServerInventoryItem[] = [];
      for (const rawItem of o['inventory'] as unknown[]) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const it = rawItem as Record<string, unknown>;
        if (
          typeof it['instanceId'] === 'string' &&
          typeof it['itemId'] === 'string' &&
          isValidItemCategory(it['category']) &&
          typeof it['quantity'] === 'number' &&
          Number.isFinite(it['quantity']) &&
          it['quantity'] > 0
        ) {
          inventory.push({
            instanceId: it['instanceId'],
            itemId: it['itemId'],
            category: it['category'],
            quantity: Math.floor(it['quantity']),
            durability:
              typeof it['durability'] === 'number' && Number.isFinite(it['durability'])
                ? Math.max(0, Math.min(1, it['durability']))
                : 1,
            storedIn: it['storedIn'] === 'cabin_chest' && upgrades['cabin_chest'] ? 'cabin_chest' : 'backpack',
            ...(typeof it['expiresAtHours'] === 'number' && Number.isFinite(it['expiresAtHours'])
              ? { expiresAtHours: Math.round(it['expiresAtHours'] * 100) / 100 }
              : {}),
          });
        }
      }
      const keepnet: ServerKeepnetFish[] = [];
      for (const rawFish of o['keepnet'] as unknown[]) {
        if (!rawFish || typeof rawFish !== 'object') continue;
        const f = rawFish as Record<string, unknown>;
        if (
          typeof f['id'] === 'number' &&
          typeof f['speciesId'] === 'string' &&
          catalogs.speciesMap[f['speciesId']] &&
          typeof f['weightKg'] === 'number' &&
          Number.isFinite(f['weightKg']) &&
          f['weightKg'] > 0
        ) {
          const sp = catalogs.speciesMap[f['speciesId']]!;
          const clampedW = Math.max(sp.minWeightKg, Math.min(sp.maxWeightKg, f['weightKg']));
          keepnet.push({
            id: Math.floor(f['id']),
            speciesId: sp.id,
            weightKg: Math.round(clampedW * 1000) / 1000,
            lengthCm:
              typeof f['lengthCm'] === 'number' && Number.isFinite(f['lengthCm']) ? f['lengthCm'] : 20,
            caughtDay:
              typeof f['caughtDay'] === 'number' && Number.isFinite(f['caughtDay']) ? Math.max(1, Math.floor(f['caughtDay'])) : 1,
            caughtWaterbodyId:
              typeof f['caughtWaterbodyId'] === 'string' ? f['caughtWaterbodyId'] : 'chiganak',
            isTrophy: clampedW >= sp.trophyWeightKg,
            usedAsLiveBait: false,
            smoked: Boolean(f['smoked']) && Boolean(upgrades['cabin_smoker']),
            trackedFishId: typeof f['trackedFishId'] === 'string' ? f['trackedFishId'] : undefined,
            nickname: typeof f['nickname'] === 'string' ? f['nickname'] : undefined,
          });
        }
      }
      const maxItemSeq = inventory.reduce((mx, it) => {
        const m = /_(\d+)$/.exec(it.instanceId);
        return m ? Math.max(mx, Number(m[1]) + 1) : mx;
      }, 1);
      const maxFishSeq = keepnet.reduce((mx, f) => Math.max(mx, f.id + 1), 1);
      let nextItemSeq = Math.max(
        maxItemSeq,
        typeof o['nextItemSeq'] === 'number' && Number.isFinite(o['nextItemSeq']) ? Math.floor(o['nextItemSeq']) : 1,
      );
      // Backward compatibility for legacy saves created before modular floats existed
      if (!inventory.some((i) => i.category === 'float' && i.quantity > 0)) {
        inventory.push({
          instanceId: `float_${nextItemSeq++}`,
          itemId: 'float_quill',
          category: 'float',
          quantity: 1,
          durability: 1,
          storedIn: 'backpack',
        });
      }
      return {
        money: Math.max(0, Math.min(MAX_MONEY, Math.round(o['money']))),
        lastDailyKitDay:
          typeof o['lastDailyKitDay'] === 'number' && Number.isFinite(o['lastDailyKitDay'])
            ? Math.max(0, Math.floor(o['lastDailyKitDay']))
            : 0,
        nextItemSeq,
        nextFishSeq: Math.max(
          maxFishSeq,
          typeof o['nextFishSeq'] === 'number' && Number.isFinite(o['nextFishSeq']) ? Math.floor(o['nextFishSeq']) : 1,
        ),
        cabinUpgrades: upgrades,
        inventory,
        keepnet,
        bountyProgress: cloneBountyProgress(o['bountyProgress'] as Record<string, Record<string, number>> | undefined),
      };
    }
  }
  const fresh = createInitialServerEconomy(catalogs);
  if (typeof fallbackMoney === 'number' && Number.isFinite(fallbackMoney) && fallbackMoney >= 0) {
    fresh.money = Math.max(0, Math.min(MAX_MONEY, Math.round(fallbackMoney)));
  }
  return fresh;
}

interface ResolvedShopProduct {
  readonly price: number;
  readonly qty: number;
  readonly name: string;
  readonly alreadyOwned?: boolean;
}

function resolveServerShopProduct(
  eco: ServerEconomyState,
  shop: ServerShopCatalog,
  category: ServerItemCategory,
  itemId: string,
): ResolvedShopProduct | null {
  switch (category) {
    case 'rod': {
      const d = shop.rods.find((r) => r.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'reel': {
      const d = shop.reels.find((r) => r.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'line': {
      const d = shop.lines.find((l) => l.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'leader': {
      const d = shop.leaders.find((l) => l.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'hook':
    case 'tool': {
      const d = shop.hooksAndTools.find((h) => h.id === itemId);
      if (!d || d.price <= 0) return null;
      // Ensure category matches hook vs tool id prefix
      if (category === 'hook' && !d.id.startsWith('hook_')) return null;
      if (category === 'tool' && !d.id.startsWith('tool_')) return null;
      return { price: d.price, qty: 1, name: d.name };
    }
    case 'float': {
      const d = shop.floats?.find((f) => f.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'feeder_weight': {
      const d = shop.feederWeights?.find((w) => w.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'bite_alarm': {
      const d = shop.biteAlarms?.find((a) => a.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'feeder_gum': {
      const d = shop.feederGums?.find((g) => g.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'bait': {
      const d = shop.baits.find((b) => b.id === itemId);
      return d && d.price > 0
        ? { price: d.price, qty: Math.max(1, d.packQty), name: `${d.name} ×${d.packQty}` }
        : null;
    }
    case 'groundbait': {
      const d = shop.groundbaits.find((g) => g.id === itemId);
      return d && d.price > 0 ? { price: d.price, qty: 1, name: d.name } : null;
    }
    case 'food':
    case 'camp': {
      const d = shop.campingAndFood.find((f) => f.id === itemId);
      if (!d || d.price <= 0) return null;
      if (category === 'camp' && !d.permanentTool) return null;
      if (category === 'food' && d.permanentTool) return null;
      return {
        price: d.price,
        qty: 1,
        name: d.name,
        alreadyOwned: Boolean(d.permanentTool) && hasServerPermanentItem(eco, itemId),
      };
    }
  }
}

export function applyServerBuyShopItem(
  eco: ServerEconomyState,
  category: ServerItemCategory,
  itemId: string,
  catalogs = loadServerEconomyCatalogs(),
  currentSimHours?: number,
): EconomyOpResult<{ readonly spent: number; readonly name: string; readonly item: ServerInventoryItem }> {
  const prod = resolveServerShopProduct(eco, catalogs.shop, category, itemId);
  if (!prod) return { ok: false, error: 'ITEM_NOT_FOUND', economy: cloneServerEconomy(eco) };
  if (prod.alreadyOwned) return { ok: false, error: 'ALREADY_OWNED', economy: cloneServerEconomy(eco) };
  if (eco.money < prod.price) return { ok: false, error: 'NOT_ENOUGH_MONEY', economy: cloneServerEconomy(eco) };

  eco.money = Math.max(0, eco.money - prod.price);
  const expiresAtHours = category === 'bait' ? computeServerBaitExpiresAt(catalogs.shop, itemId, currentSimHours) : undefined;
  const item = addServerItem(eco, category, itemId, prod.qty, 'backpack', expiresAtHours);
  return { ok: true, spent: prod.price, name: prod.name, item: { ...item }, economy: cloneServerEconomy(eco) };
}

export function applyServerBuyCabinUpgrade(
  eco: ServerEconomyState,
  upgradeId: string,
  catalogs = loadServerEconomyCatalogs(),
): EconomyOpResult<{ readonly spent: number; readonly name: string }> {
  const def = catalogs.shop.cabinUpgrades.find((u) => u.id === upgradeId);
  if (!def) return { ok: false, error: 'UPGRADE_NOT_FOUND', economy: cloneServerEconomy(eco) };
  if (eco.cabinUpgrades[upgradeId]) return { ok: false, error: 'ALREADY_OWNED', economy: cloneServerEconomy(eco) };
  if (def.price <= 0) return { ok: false, error: 'UPGRADE_NOT_PURCHASABLE', economy: cloneServerEconomy(eco) };
  if (eco.money < def.price) return { ok: false, error: 'NOT_ENOUGH_MONEY', economy: cloneServerEconomy(eco) };

  eco.money = Math.max(0, eco.money - def.price);
  eco.cabinUpgrades[upgradeId] = true;
  return { ok: true, spent: def.price, name: def.name, economy: cloneServerEconomy(eco) };
}

export function computeServerFishPrice(
  fish: ServerKeepnetFish,
  catalogs = loadServerEconomyCatalogs(),
): number {
  const sp = catalogs.speciesMap[fish.speciesId];
  return computeNonlinearFishPrice({
    weightKg: fish.weightKg,
    pricePerKg: sp?.pricePerKg ?? 100,
    trophyWeightKg: sp?.trophyWeightKg ?? 1.0,
    maxWeightKg: sp?.maxWeightKg ?? 2.0,
    smoked: fish.smoked,
  });
}

export function applyServerRegisterCatch(
  eco: ServerEconomyState,
  input: RegisterCatchInput,
  catalogs = loadServerEconomyCatalogs(),
): EconomyOpResult<{ readonly fish: ServerKeepnetFish }> {
  const sp = catalogs.speciesMap[input.speciesId];
  if (!sp) return { ok: false, error: 'UNKNOWN_SPECIES', economy: cloneServerEconomy(eco) };
  if (!Number.isFinite(input.weightKg) || input.weightKg <= 0) {
    return { ok: false, error: 'INVALID_WEIGHT', economy: cloneServerEconomy(eco) };
  }
  // Reject wildly impossible forged weights (> 105% of catalog max)
  if (input.weightKg > sp.maxWeightKg * 1.05) {
    return { ok: false, error: 'WEIGHT_OUT_OF_RANGE', economy: cloneServerEconomy(eco) };
  }
  if (eco.keepnet.length >= MAX_KEEPNET_SIZE) {
    return { ok: false, error: 'KEEPNET_FULL', economy: cloneServerEconomy(eco) };
  }

  const clampedW = Math.round(Math.max(sp.minWeightKg, Math.min(sp.maxWeightKg, input.weightKg)) * 1000) / 1000;
  const computedLen =
    Math.round(Math.pow(Math.max(5, clampedW * 1000) / sp.growth.weightA, 1 / sp.growth.weightB) * 10) / 10;
  const safeLen =
    typeof input.lengthCm === 'number' && Number.isFinite(input.lengthCm) && input.lengthCm > 0
      ? Math.round(Math.min(computedLen * 1.35, Math.max(computedLen * 0.65, input.lengthCm)) * 10) / 10
      : computedLen;

  let fishId: number;
  if (
    typeof input.fishId === 'number' &&
    Number.isInteger(input.fishId) &&
    input.fishId > 0 &&
    !eco.keepnet.some((f) => f.id === input.fishId)
  ) {
    fishId = input.fishId;
    if (fishId >= eco.nextFishSeq) eco.nextFishSeq = fishId + 1;
  } else {
    fishId = eco.nextFishSeq++;
  }

  const wbId = catalogs.waterbodyIds.has(input.caughtWaterbodyId)
    ? input.caughtWaterbodyId
    : 'chiganak';

  const fish: ServerKeepnetFish = {
    id: fishId,
    speciesId: sp.id,
    weightKg: clampedW,
    lengthCm: safeLen,
    caughtDay:
      typeof input.caughtDay === 'number' && Number.isFinite(input.caughtDay)
        ? Math.max(1, Math.floor(input.caughtDay))
        : 1,
    caughtWaterbodyId: wbId,
    isTrophy: clampedW >= sp.trophyWeightKg,
    usedAsLiveBait: false,
    smoked: false,
    trackedFishId: typeof input.trackedFishId === 'string' && input.trackedFishId ? input.trackedFishId.slice(0, 64) : undefined,
    nickname: typeof input.nickname === 'string' && input.nickname ? input.nickname.slice(0, 48) : undefined,
  };
  eco.keepnet.push(fish);
  return { ok: true, fish: { ...fish }, economy: cloneServerEconomy(eco) };
}

export function applyServerSmokeFish(
  eco: ServerEconomyState,
  fishId: number,
): EconomyOpResult {
  if (!eco.cabinUpgrades['cabin_smoker']) {
    return { ok: false, error: 'SMOKER_REQUIRED', economy: cloneServerEconomy(eco) };
  }
  const fish = eco.keepnet.find((f) => f.id === fishId);
  if (!fish) return { ok: false, error: 'FISH_NOT_FOUND', economy: cloneServerEconomy(eco) };
  if (fish.smoked) return { ok: false, error: 'ALREADY_SMOKED', economy: cloneServerEconomy(eco) };
  fish.smoked = true;
  return { ok: true, economy: cloneServerEconomy(eco) };
}

export function applyServerSellFish(
  eco: ServerEconomyState,
  fishId: number,
  catalogs = loadServerEconomyCatalogs(),
): EconomyOpResult<{ readonly earned: number }> {
  const idx = eco.keepnet.findIndex((f) => f.id === fishId);
  const fish = idx >= 0 ? eco.keepnet[idx] : undefined;
  if (!fish) return { ok: false, error: 'FISH_NOT_FOUND', economy: cloneServerEconomy(eco) };

  const earned = computeServerFishPrice(fish, catalogs);
  eco.keepnet.splice(idx, 1);
  eco.money = Math.min(MAX_MONEY, eco.money + earned);
  return { ok: true, earned, economy: cloneServerEconomy(eco) };
}

export function applyServerSellAllFish(
  eco: ServerEconomyState,
  catalogs = loadServerEconomyCatalogs(),
  skipBountyForSimDay?: number,
): EconomyOpResult<{ readonly count: number; readonly earned: number; readonly skippedBountyCount: number }> {
  let count = 0;
  let earned = 0;
  let skippedBountyCount = 0;
  const remaining: ServerKeepnetFish[] = [];
  for (const fish of eco.keepnet) {
    if (
      typeof skipBountyForSimDay === 'number' &&
      Number.isFinite(skipBountyForSimDay) &&
      doesServerFishMatchOpenBounty(fish, skipBountyForSimDay, eco.bountyProgress)
    ) {
      remaining.push(fish);
      skippedBountyCount += 1;
      continue;
    }
    earned += computeServerFishPrice(fish, catalogs);
    count += 1;
  }
  eco.keepnet = remaining;
  eco.money = Math.min(MAX_MONEY, eco.money + earned);
  return { ok: true, count, earned, skippedBountyCount, economy: cloneServerEconomy(eco) };
}

export function applyServerFulfillBounty(
  eco: ServerEconomyState,
  fishId: number,
  orderId: string,
  simDay: number,
): EconomyOpResult<{ readonly earned: number; readonly bonus: number; readonly completed: boolean; readonly delivered: number; readonly maxCount: number }> {
  const idx = eco.keepnet.findIndex((f) => f.id === fishId);
  const fish = idx >= 0 ? eco.keepnet[idx] : undefined;
  if (!fish) return { ok: false, error: 'FISH_NOT_FOUND', economy: cloneServerEconomy(eco) };
  if (fish.smoked) return { ok: false, error: 'BOUNTY_FRESH_ONLY', economy: cloneServerEconomy(eco) };

  const safeDay = Number.isFinite(simDay) ? Math.max(1, Math.min(100_000, Math.floor(simDay))) : 1;
  const weekIndex = getServerGameWeekIndex(safeDay);
  const order = getServerWeeklyBounties(safeDay).find((o) => o.id === orderId);
  if (!order) return { ok: false, error: 'BOUNTY_NOT_FOUND', economy: cloneServerEconomy(eco) };
  if (fish.speciesId !== order.speciesId || fish.weightKg + 1e-6 < order.minWeightKg) {
    return { ok: false, error: 'BOUNTY_FISH_MISMATCH', economy: cloneServerEconomy(eco) };
  }

  if (!eco.bountyProgress) eco.bountyProgress = {};
  const wkKey = getServerWeekKey(weekIndex);
  if (!eco.bountyProgress[wkKey]) eco.bountyProgress[wkKey] = {};
  const delivered = eco.bountyProgress[wkKey]![order.id] ?? 0;
  if (delivered >= order.maxCount) {
    return { ok: false, error: 'BOUNTY_LIMIT_REACHED', economy: cloneServerEconomy(eco) };
  }

  const nextDelivered = delivered + 1;
  eco.bountyProgress[wkKey]![order.id] = nextDelivered;
  eco.keepnet.splice(idx, 1);

  const completed = nextDelivered >= order.maxCount;
  const bonus = completed ? order.completionBonus : 0;
  const earned = order.rewardPerFish + bonus;
  eco.money = Math.min(MAX_MONEY, eco.money + earned);

  return {
    ok: true,
    earned,
    bonus,
    completed,
    delivered: nextDelivered,
    maxCount: order.maxCount,
    economy: cloneServerEconomy(eco),
  };
}

export function applyServerConvertToLiveBait(
  eco: ServerEconomyState,
  fishId: number,
  catalogs = loadServerEconomyCatalogs(),
  currentSimHours?: number,
): EconomyOpResult<{ readonly baitId: string; readonly baitName: string }> {
  const idx = eco.keepnet.findIndex((f) => f.id === fishId);
  const fish = idx >= 0 ? eco.keepnet[idx] : undefined;
  if (!fish) return { ok: false, error: 'FISH_NOT_FOUND', economy: cloneServerEconomy(eco) };
  const sp = catalogs.speciesMap[fish.speciesId];
  if (!sp || !sp.canBeLiveBait || fish.smoked) {
    return { ok: false, error: 'NOT_LIVE_BAIT_SPECIES', economy: cloneServerEconomy(eco) };
  }
  const maxLiveBaitKg = sp.liveBaitMaxWeightKg ?? DEFAULT_LIVE_BAIT_MAX_WEIGHT_KG;
  if (fish.weightKg > maxLiveBaitKg + 1e-6) {
    return { ok: false, error: 'FISH_TOO_LARGE_FOR_LIVE_BAIT', economy: cloneServerEconomy(eco) };
  }
  eco.keepnet.splice(idx, 1);
  const baitId = sp.id === 'bleak' || sp.id === 'rudd' ? 'bleak_live' : 'gudgeon_live';
  const expiresAtHours = computeServerBaitExpiresAt(catalogs.shop, baitId, currentSimHours);
  addServerItem(eco, 'bait', baitId, 1, 'backpack', expiresAtHours);
  const baitDef = catalogs.shop.baits.find((b) => b.id === baitId);
  return { ok: true, baitId, baitName: baitDef?.name ?? baitId, economy: cloneServerEconomy(eco) };
}

export function applyServerReleaseFish(
  eco: ServerEconomyState,
  fishId: number,
): EconomyOpResult<{ readonly released: boolean }> {
  const idx = eco.keepnet.findIndex((f) => f.id === fishId);
  if (idx < 0) return { ok: true, released: false, economy: cloneServerEconomy(eco) };
  eco.keepnet.splice(idx, 1);
  return { ok: true, released: true, economy: cloneServerEconomy(eco) };
}

function resolveServerStarterKitPreset(
  shop: ServerShopCatalog,
  kitId?: string,
): ServerDailyStarterKitPreset | null {
  const presets: readonly ServerDailyStarterKitPreset[] =
    shop.dailyStarterKit.kits && shop.dailyStarterKit.kits.length > 0
      ? shop.dailyStarterKit.kits
      : [
          {
            id: 'float',
            name: 'Набор поплавочника',
            grantRodIfNoneWorking: shop.dailyStarterKit.grantRodIfNoneWorking,
            guaranteedItems: shop.dailyStarterKit.guaranteedItems,
          },
        ];
  const resolvedId = kitId ?? shop.dailyStarterKit.defaultKitId ?? presets[0]?.id ?? 'float';
  return presets.find((k) => k.id === resolvedId) ?? null;
}

function findServerRodType(
  shop: ServerShopCatalog,
  itemId: string,
): 'float' | 'feeder' | 'spin' | undefined {
  if (shop.dailyStarterKit.kits) {
    for (const kit of shop.dailyStarterKit.kits) {
      if (kit.grantRodIfNoneWorking.id === itemId) return kit.grantRodIfNoneWorking.type;
    }
  }
  if (shop.dailyStarterKit.grantRodIfNoneWorking.id === itemId) {
    return shop.dailyStarterKit.grantRodIfNoneWorking.type;
  }
  return shop.rods.find((r) => r.id === itemId)?.type;
}

function getServerItemName(
  shop: ServerShopCatalog,
  category: ServerItemCategory,
  itemId: string,
): string {
  switch (category) {
    case 'rod':
      return shop.rods.find((r) => r.id === itemId)?.name ?? itemId;
    case 'reel':
      return shop.reels.find((r) => r.id === itemId)?.name ?? itemId;
    case 'line':
      return shop.lines.find((l) => l.id === itemId)?.name ?? itemId;
    case 'leader':
      return shop.leaders.find((l) => l.id === itemId)?.name ?? itemId;
    case 'hook':
    case 'tool':
      return shop.hooksAndTools.find((h) => h.id === itemId)?.name ?? itemId;
    case 'float':
      return shop.floats?.find((f) => f.id === itemId)?.name ?? itemId;
    case 'feeder_weight':
      return shop.feederWeights?.find((w) => w.id === itemId)?.name ?? itemId;
    case 'bite_alarm':
      return shop.biteAlarms?.find((a) => a.id === itemId)?.name ?? itemId;
    case 'feeder_gum':
      return shop.feederGums?.find((g) => g.id === itemId)?.name ?? itemId;
    case 'bait':
      return shop.baits.find((b) => b.id === itemId)?.name ?? itemId;
    case 'groundbait':
      return shop.groundbaits.find((g) => g.id === itemId)?.name ?? itemId;
    case 'food':
    case 'camp':
      return shop.campingAndFood.find((f) => f.id === itemId)?.name ?? itemId;
  }
}

export function applyServerClaimDailyKit(
  eco: ServerEconomyState,
  simDay: number,
  kitId?: string,
  catalogs = loadServerEconomyCatalogs(),
): EconomyOpResult<{
  readonly kitId: string;
  readonly grantedRod: boolean;
  readonly grantedRodItemId: string | null;
  readonly summary: string;
}> {
  const kit = resolveServerStarterKitPreset(catalogs.shop, kitId);
  if (!kit) {
    return { ok: false, error: 'INVALID_KIT', economy: cloneServerEconomy(eco) };
  }
  const safeDay = Number.isFinite(simDay) ? Math.max(1, Math.min(100_000, Math.floor(simDay))) : 1;
  if (eco.lastDailyKitDay >= safeDay) {
    return { ok: false, error: 'COOLDOWN_ACTIVE', economy: cloneServerEconomy(eco) };
  }
  eco.lastDailyKitDay = safeDay;
  let grantedRod = false;
  let grantedRodItemId: string | null = null;
  const targetType = kit.grantRodIfNoneWorking.type;
  const hasWorkingRod = eco.inventory.some((i) => {
    if (i.category !== 'rod' || i.quantity <= 0 || i.durability <= 0.05) return false;
    if (!targetType) return true;
    return findServerRodType(catalogs.shop, i.itemId) === targetType;
  });
  if (!hasWorkingRod) {
    addServerItem(eco, 'rod', kit.grantRodIfNoneWorking.id, 1, 'backpack');
    grantedRod = true;
    grantedRodItemId = kit.grantRodIfNoneWorking.id;
  }
  for (const entry of kit.guaranteedItems) {
    addServerItem(eco, entry.category, entry.id, entry.qty, 'backpack');
  }
  const parts = kit.guaranteedItems.map((entry) => {
    const label = getServerItemName(catalogs.shop, entry.category, entry.id);
    return entry.qty > 1 ? `${label} ×${entry.qty}` : label;
  });
  const summary = grantedRod
    ? `Выдан ${kit.name}: ${kit.grantRodIfNoneWorking.name} + ${parts.join(', ')}!`
    : `Выдан ${kit.name}: ${parts.join(', ')}!`;
  return {
    ok: true,
    kitId: kit.id,
    grantedRod,
    grantedRodItemId,
    summary,
    economy: cloneServerEconomy(eco),
  };
}

/**
 * Reconciles an untrusted client GameState sync against the server's authoritative economy.
 * - Money, cabinUpgrades, and lastDailyKitDay are NEVER trusted from the client.
 * - Inventory is strictly monotonic non-increasing (client may only consume, wear, or move to chest if unlocked).
 * - Keepnet is strictly monotonic non-increasing (client may only remove cooked/released fish, never add/modify).
 * - Returns both the updated authoritative ServerEconomyState and a sanitized stateJson safe to persist.
 */
export function reconcileClientSync(
  serverEco: ServerEconomyState,
  clientState: unknown,
): { readonly economy: ServerEconomyState; readonly sanitizedState: unknown } {
  const nextEco = cloneServerEconomy(serverEco);
  if (!clientState || typeof clientState !== 'object' || Array.isArray(clientState)) {
    return { economy: nextEco, sanitizedState: clientState };
  }

  const raw = clientState as Record<string, unknown>;
  const hasChest = Boolean(nextEco.cabinUpgrades['cabin_chest']);
  const rawPlayerObj =
    raw['player'] && typeof raw['player'] === 'object' && !Array.isArray(raw['player'])
      ? (raw['player'] as Record<string, unknown>)
      : null;
  const clientSimHours =
    rawPlayerObj &&
    typeof rawPlayerObj['simDay'] === 'number' &&
    Number.isFinite(rawPlayerObj['simDay']) &&
    typeof rawPlayerObj['simHour'] === 'number' &&
    Number.isFinite(rawPlayerObj['simHour'])
      ? Math.max(0, (rawPlayerObj['simDay'] - 1) * 24 + rawPlayerObj['simHour'])
      : null;

  const clientNextItemSeq =
    rawPlayerObj &&
    typeof rawPlayerObj['nextItemSeq'] === 'number' &&
    Number.isFinite(rawPlayerObj['nextItemSeq'])
      ? Math.floor(rawPlayerObj['nextItemSeq'])
      : null;
  const clientNextFishSeq =
    rawPlayerObj &&
    typeof rawPlayerObj['nextFishSeq'] === 'number' &&
    Number.isFinite(rawPlayerObj['nextFishSeq'])
      ? Math.floor(rawPlayerObj['nextFishSeq'])
      : null;

  // 1. Reconcile inventory: only keep items already owned on the server, never increase qty/durability/expiry.
  // Preserve newer server items (seq >= clientNextItemSeq) so stale /sync beacons cannot wipe purchases/kits.
  if (Array.isArray(raw['inventory'])) {
    const clientById = new Map<string, Record<string, unknown>>();
    for (const entry of raw['inventory'] as unknown[]) {
      if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>)['instanceId'] === 'string') {
        clientById.set((entry as Record<string, unknown>)['instanceId'] as string, entry as Record<string, unknown>);
      }
    }
    const reconciledInv: ServerInventoryItem[] = [];
    for (const sItem of nextEco.inventory) {
      if (sItem.expiresAtHours !== undefined && clientSimHours !== null && clientSimHours >= sItem.expiresAtHours) {
        continue;
      }
      const cItem = clientById.get(sItem.instanceId);
      if (!cItem) {
        const seqMatch = /_(\d+)$/.exec(sItem.instanceId);
        const itemSeq = seqMatch ? Number(seqMatch[1]) : null;
        if (clientNextItemSeq === null || (itemSeq !== null && itemSeq >= clientNextItemSeq)) {
          reconciledInv.push({ ...sItem });
        }
        continue;
      }
      const cQty = typeof cItem['quantity'] === 'number' && Number.isFinite(cItem['quantity'])
        ? Math.floor(cItem['quantity'])
        : sItem.quantity;
      const safeQty = Math.min(sItem.quantity, Math.max(0, cQty));
      if (safeQty <= 0) continue;

      const cDur = typeof cItem['durability'] === 'number' && Number.isFinite(cItem['durability'])
        ? cItem['durability']
        : sItem.durability;
      const safeDur = Math.min(sItem.durability, Math.max(0, cDur));
      const safeLoc = cItem['storedIn'] === 'cabin_chest' && hasChest ? 'cabin_chest' : 'backpack';

      reconciledInv.push({
        instanceId: sItem.instanceId,
        itemId: sItem.itemId,
        category: sItem.category,
        quantity: safeQty,
        durability: safeDur,
        storedIn: safeLoc,
        ...(sItem.expiresAtHours !== undefined ? { expiresAtHours: sItem.expiresAtHours } : {}),
      });
    }
    nextEco.inventory = reconciledInv;
  }

  // 2. Reconcile keepnet: preserve newer server catches (id >= clientNextFishSeq) so stale /sync or
  // beforeunload beacons can never delete freshly registered fish, while still allowing local cookFish removal.
  if (Array.isArray(raw['keepnet']) && clientNextFishSeq !== null) {
    const clientFishIds = new Set<number>();
    for (const entry of raw['keepnet'] as unknown[]) {
      if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>)['id'] === 'number') {
        clientFishIds.add((entry as Record<string, unknown>)['id'] as number);
      }
    }
    nextEco.keepnet = nextEco.keepnet.filter((f) => f.id >= clientNextFishSeq || clientFishIds.has(f.id));
  }

  // 3. Stamp authoritative economy back into stateJson & strip forged rigSlot references
  const validInstanceIds = new Set(nextEco.inventory.map((i) => i.instanceId));
  let sanitizedRigSlots = raw['rigSlots'];
  if (Array.isArray(raw['rigSlots'])) {
    sanitizedRigSlots = raw['rigSlots'].map((slot) => {
      if (!slot || typeof slot !== 'object') return slot;
      const s = { ...(slot as Record<string, unknown>) };
      for (const field of [
        'rodInstanceId',
        'reelInstanceId',
        'lineInstanceId',
        'leaderInstanceId',
        'hookInstanceId',
        'floatInstanceId',
        'feederWeightInstanceId',
        'biteAlarmInstanceId',
        'feederGumInstanceId',
      ]) {
        if (typeof s[field] === 'string' && !validInstanceIds.has(s[field] as string)) {
          s[field] = null;
        }
      }
      return s;
    });
  }

  const rawPlayer =
    raw['player'] && typeof raw['player'] === 'object' && !Array.isArray(raw['player'])
      ? { ...(raw['player'] as Record<string, unknown>) }
      : null;
  if (rawPlayer) {
    rawPlayer['money'] = nextEco.money;
    rawPlayer['lastDailyKitDay'] = nextEco.lastDailyKitDay;
    rawPlayer['nextItemSeq'] = nextEco.nextItemSeq;
    rawPlayer['nextFishSeq'] = nextEco.nextFishSeq;
  }

  const sanitizedState: Record<string, unknown> = {
    ...raw,
    ...(rawPlayer ? { player: rawPlayer } : {}),
    cabinUpgrades: { ...nextEco.cabinUpgrades },
    inventory: nextEco.inventory.map((i) => ({ ...i })),
    keepnet: nextEco.keepnet.map((f) => ({ ...f })),
    bountyProgress: cloneBountyProgress(nextEco.bountyProgress),
    ...(sanitizedRigSlots !== undefined ? { rigSlots: sanitizedRigSlots } : {}),
  };

  return { economy: nextEco, sanitizedState };
}

/**
 * Stamps authoritative economy onto an existing stored stateJson (used after economy mutations).
 */
export function stampEconomyOntoStateJson(stateJson: unknown, eco: ServerEconomyState): unknown {
  if (!stateJson || typeof stateJson !== 'object' || Array.isArray(stateJson)) {
    return stateJson;
  }
  const raw = stateJson as Record<string, unknown>;
  const rawPlayer =
    raw['player'] && typeof raw['player'] === 'object' && !Array.isArray(raw['player'])
      ? {
          ...(raw['player'] as Record<string, unknown>),
          money: eco.money,
          lastDailyKitDay: eco.lastDailyKitDay,
          nextItemSeq: eco.nextItemSeq,
          nextFishSeq: eco.nextFishSeq,
        }
      : undefined;

  return {
    ...raw,
    ...(rawPlayer ? { player: rawPlayer } : {}),
    cabinUpgrades: { ...eco.cabinUpgrades },
    inventory: eco.inventory.map((i) => ({ ...i })),
    keepnet: eco.keepnet.map((f) => ({ ...f })),
    bountyProgress: cloneBountyProgress(eco.bountyProgress),
  };
}
