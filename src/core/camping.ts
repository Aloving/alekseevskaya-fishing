/**
 * Player needs (hunger/energy), soft debuffs (<20%), eating, cooking ukha/fried fish,
 * camping tent sleep vs cabin bed sleep, cabin upgrades, and fish smoking.
 * Pure TypeScript — zero DOM, zero Math.random, zero Date.now.
 */
import { advanceEcosystemDays } from './ecosystem';
import { hasPermanentItem, pruneExpiredInventory } from './inventory';
import { clamp, type RngFn } from './rng';
import type { GameCatalogs, GameState, ShopCatalog } from './types';
import { advanceWeather } from './weather';

export interface NeedsDebuffs {
  readonly active: boolean;
  readonly castAccuracyPenalty: number;
  readonly hookupPenalty: number;
  readonly moodLine: string | null;
}

export function getNeedsDebuffs(hunger: number, energy: number, thirst = 100): NeedsDebuffs {
  const hungry = hunger < 20;
  const thirsty = thirst < 20;
  const tired = energy < 20;
  if (!hungry && !thirsty && !tired) {
    return { active: false, castAccuracyPenalty: 0, hookupPenalty: 0, moodLine: null };
  }
  const moodLine =
    hungry && thirsty
      ? 'Вы голодны и хочется пить — перекусите и попейте воды!'
      : thirsty
        ? 'Пересохло в горле — выпейте воды или чая из рюкзака!'
        : hungry && tired
          ? 'Вы измотаны и голодны — пора перекусить и поспать!'
          : hungry
            ? 'Живот урчит — снижена точность заброса и реакция.'
            : 'Усталость даёт о себе знать — руки тяжелеют.';
  return {
    active: true,
    castAccuracyPenalty: (hungry ? 0.025 : 0) + (thirsty ? 0.025 : 0) + (tired ? 0.02 : 0),
    hookupPenalty: (hungry ? 0.06 : 0) + (thirsty ? 0.06 : 0) + (tired ? 0.08 : 0),
    moodLine,
  };
}

export function eatFood(
  state: GameState,
  itemId: string,
  shop: ShopCatalog,
): { ok: true; message: string } | { ok: false; reason: string } {
  const def = shop.campingAndFood.find((f) => f.id === itemId);
  if (!def || def.permanentTool) return { ok: false, reason: 'NOT_FOOD' };

  const inv = state.inventory.find(
    (i) => i.category === 'food' && i.itemId === itemId && i.storedIn === 'backpack' && i.quantity > 0,
  );
  if (!inv) return { ok: false, reason: 'OUT_OF_STOCK' };

  inv.quantity -= 1;
  if (inv.quantity <= 0) {
    state.inventory = state.inventory.filter((i) => i.instanceId !== inv.instanceId);
  }

  state.player.hunger = clamp(state.player.hunger + (def.hungerRestore ?? 0), 0, 100);
  state.player.thirst = clamp(state.player.thirst + (def.thirstRestore ?? 0), 0, 100);
  state.player.energy = clamp(state.player.energy + (def.energyRestore ?? 0), 0, 100);
  const parts: string[] = [];
  if (def.hungerRestore) parts.push(`+${def.hungerRestore}% еды`);
  if (def.thirstRestore) parts.push(`+${def.thirstRestore}% воды`);
  if (def.energyRestore) parts.push(`+${def.energyRestore}% бодрости`);
  return {
    ok: true,
    message: `${def.name}: ${parts.join(', ')}.`,
  };
}

export function cookFish(
  state: GameState,
  mode: 'camp' | 'cabin',
  shop: ShopCatalog,
): { ok: true; message: string } | { ok: false; reason: string } {
  if (mode === 'camp' && !hasPermanentItem(state, 'camp_kettle')) {
    return { ok: false, reason: 'KETTLE_REQUIRED' };
  }
  if (mode === 'cabin' && !state.cabinUpgrades['cabin_stove']) {
    return { ok: false, reason: 'STOVE_REQUIRED' };
  }

  const ukhaDef = shop.campingAndFood.find((f) => f.id === 'food_campfire_ukha');
  const requiredKg = ukhaDef?.requiresFishKg ?? 0.4;

  // Use smallest fish first to satisfy requiredKg
  const sorted = [...state.keepnet].sort((a, b) => a.weightKg - b.weightKg);
  const usedIds: number[] = [];
  let sumKg = 0;
  for (const fish of sorted) {
    if (sumKg >= requiredKg) break;
    usedIds.push(fish.id);
    sumKg += fish.weightKg;
  }

  if (sumKg < requiredKg) {
    return { ok: false, reason: 'NOT_ENOUGH_FISH' };
  }

  state.keepnet = state.keepnet.filter((f) => !usedIds.includes(f.id));
  if (mode === 'cabin') {
    state.player.hunger = 100;
    state.player.energy = clamp(state.player.energy + 35, 0, 100);
    return { ok: true, message: 'Вкуснейшая уха и жареная рыба на печи! Сытость 100%, +35% бодрости.' };
  }

  state.player.hunger = clamp(state.player.hunger + (ukhaDef?.hungerRestore ?? 80), 0, 100);
  state.player.energy = clamp(state.player.energy + (ukhaDef?.energyRestore ?? 25), 0, 100);
  return { ok: true, message: 'Ароматная уха на костре готова! +80% сытости, +25% бодрости.' };
}

export function computeHoursUntil(currentHour: number, targetHour: number): number {
  const cur = ((currentHour % 24) + 24) % 24;
  const tgt = ((targetHour % 24) + 24) % 24;
  let diff = tgt - cur;
  if (diff <= 0.25) diff += 24;
  return Math.round(diff * 10) / 10;
}

/**
 * Sleep & time skip (T-09):
 * - Cabin bed always restores up to 100% energy
 * - Camp tent caps energy at 75% (reduced in rain/storm using rainProtection)
 */
export function sleep(
  state: GameState,
  hours: number,
  mode: 'tent' | 'cabin',
  catalogs: GameCatalogs,
  rng: RngFn,
): { ok: true; energyAfter: number; message: string } | { ok: false; reason: string } {
  const safeHours = clamp(hours, 1, 14);
  if (mode === 'tent' && !hasPermanentItem(state, 'camp_tent_basic')) {
    return { ok: false, reason: 'TENT_REQUIRED' };
  }

  const tentDef = catalogs.shop.campingAndFood.find((f) => f.id === 'camp_tent_basic');
  const maxTentEnergy = tentDef?.maxSleepEnergy ?? 75;
  const rainProt = tentDef?.rainProtection ?? 0.65;

  const isBadWeather = state.weather.condition === 'rain' || state.weather.condition === 'storm';
  const weatherCapFactor = mode === 'tent' && isBadWeather ? rainProt + 0.22 : 1;
  const effectiveCap = mode === 'cabin' ? 100 : Math.min(maxTentEnergy, Math.round(maxTentEnergy * weatherCapFactor));
  const recoveryPerHour = mode === 'cabin' ? 18 : 13;

  state.player.energy = Math.max(
    state.player.energy,
    clamp(state.player.energy + recoveryPerHour * safeHours, 0, effectiveCap),
  );
  // Ensure cabin sleep of >=6h reliably hits 100% (T-09)
  if (mode === 'cabin' && safeHours >= 6) {
    state.player.energy = 100;
  } else if (mode === 'tent' && state.player.energy > maxTentEnergy) {
    state.player.energy = maxTentEnergy;
  }

  state.player.hunger = clamp(state.player.hunger - safeHours * 2.4, 5, 100);
  state.player.thirst = clamp(state.player.thirst - safeHours * 2.8, 5, 100);

  // Advance clock & day
  const totalHours = state.player.simHour + safeHours;
  const dayDelta = Math.floor(totalHours / 24);
  state.player.simHour = totalHours - dayDelta * 24;
  state.player.simDay += dayDelta;

  // Advance weather & ecosystems
  state.weather = advanceWeather(state.weather, safeHours, state.player.simHour, rng);
  const dtDays = safeHours / 24;
  for (const eco of Object.values(state.ecosystems)) {
    advanceEcosystemDays(eco, dtDays, catalogs.speciesMap);
  }
  const spoiled = pruneExpiredInventory(state, catalogs.shop);

  // Clear rod casts on sleep
  for (const rs of state.rodStates) {
    if (rs.phase !== 'idle') {
      rs.phase = 'idle';
      rs.bite = null;
      rs.hooked = null;
      rs.snag = null;
      rs.rodLoadRatio = 0;
      rs.lineLoadRatio = 0;
    }
  }

  const placeLabel = mode === 'cabin' ? 'в тёплой кровати домика' : 'в палатке на берегу';
  const spoiledNote = spoiled.length > 0 ? ` ${spoiled.map((e) => e.message).join(' ')}` : '';
  return {
    ok: true,
    energyAfter: Math.round(state.player.energy),
    message: `Вы спали ${safeHours.toFixed(1)} ч ${placeLabel}. Бодрость: ${Math.round(state.player.energy)}%.${spoiledNote}`,
  };
}

export function buyCabinUpgrade(
  state: GameState,
  upgradeId: string,
  shop: ShopCatalog,
): { ok: true; name: string } | { ok: false; reason: string } {
  const def = shop.cabinUpgrades.find((u) => u.id === upgradeId);
  if (!def) return { ok: false, reason: 'UPGRADE_NOT_FOUND' };
  if (state.cabinUpgrades[upgradeId]) return { ok: false, reason: 'ALREADY_OWNED' };
  if (state.player.money < def.price) return { ok: false, reason: 'NOT_ENOUGH_MONEY' };
  state.player.money -= def.price;
  state.cabinUpgrades[upgradeId] = true;
  return { ok: true, name: def.name };
}

export function smokeKeepnetFish(
  state: GameState,
  fishId: number,
): { ok: true } | { ok: false; reason: string } {
  if (!state.cabinUpgrades['cabin_smoker']) {
    return { ok: false, reason: 'SMOKER_REQUIRED' };
  }
  const fish = state.keepnet.find((f) => f.id === fishId);
  if (!fish) return { ok: false, reason: 'FISH_NOT_FOUND' };
  if (fish.smoked) return { ok: false, reason: 'ALREADY_SMOKED' };
  fish.smoked = true;
  return { ok: true };
}
