/**
 * Pure deterministic event triggers shared by headless flow tests and the dev-only Lab panel:
 * instant hooked fish (for rod/drag fight testing), instant snag, instant sunken junk,
 * weekly bounty trophy seeding, and quick flavored groundbait mixing.
 */
import { getWeeklyBounties } from '../core/bounties';
import { lengthFromWeightKg } from '../core/ecosystem';
import { craftGroundbaitMix } from '../core/inventory';
import { createRng } from '../core/rng';
import { createHookedJunk } from '../core/simulation/junkLogic';
import type { GameCatalogs, GameState, SunkenJunkKind } from '../core/types';
import { grantItem, makeKeepnetFish } from './stateMutations';

export function triggerHookedFish(
  state: GameState,
  catalogs: GameCatalogs,
  slotIndex: 0 | 1 | 2,
  params: {
    readonly speciesId: string;
    readonly weightKg: number;
    readonly distanceMeters?: number;
    readonly nickname?: string;
    readonly aggression?: number;
  },
): { readonly ok: true; readonly label: string } | { readonly ok: false; readonly reason: string } {
  const sp = catalogs.speciesMap[params.speciesId];
  if (!sp) return { ok: false, reason: 'UNKNOWN_SPECIES' };

  const slot = state.rigSlots[slotIndex];
  const rs = state.rodStates[slotIndex];
  const weightKg = Math.max(0.02, Math.round(params.weightKg * 1000) / 1000);
  const lengthCm = lengthFromWeightKg(sp, weightKg);
  const dist = Math.max(6, params.distanceMeters ?? 16);
  const maxStamina = Math.max(3.5, weightKg * 5.2 * sp.staminaFactor + 2.5);

  if (rs.phase === 'idle') {
    rs.castX = 0.52;
    rs.castY = 0.45;
    rs.waterDepthAtCast = 2.8;
    rs.effectiveHookDepth = 2.2;
  }
  rs.lineOutMeters = dist;
  rs.phase = 'fighting';
  rs.bite = null;
  rs.snag = null;
  rs.rodLoadRatio = 0;
  rs.lineLoadRatio = 0;
  rs.hooked = {
    speciesId: sp.id,
    weightKg,
    lengthCm,
    isTrophy: weightKg >= sp.trophyWeightKg,
    trackedFishId: null,
    nickname: params.nickname ?? sp.name,
    baitCategory: 'worm',
    baitItemId: slot.baitItemId ?? 'worm',
    fightPower: Math.max(0.18, Math.pow(weightKg, 0.76) * 0.92 * sp.fightPowerFactor),
    stamina: maxStamina,
    maxStamina,
    dashTimerSec: 0.85,
    dashStrength: 0.72,
    aggression: params.aggression ?? 0.65,
    overloadSec: 0,
    distanceMeters: dist,
    initialDistanceMeters: dist,
    headingX: rs.castX,
    headingY: rs.castY,
    embeddedGearFound: [],
  };
  return { ok: true, label: `${sp.name} ${weightKg.toFixed(2)} кг` };
}

export function triggerSnagState(
  state: GameState,
  slotIndex: 0 | 1 | 2,
  source: 'snag' | 'shore' = 'snag',
  label?: string,
): { readonly ok: true; readonly label: string } {
  const rs = state.rodStates[slotIndex];
  if (rs.phase === 'idle') {
    rs.castX = 0.5;
    rs.castY = 0.45;
    rs.waterDepthAtCast = 2.5;
    rs.effectiveHookDepth = 2.5;
    rs.lineOutMeters = 15;
  }
  const resolvedLabel = label ?? (source === 'shore' ? 'Береговые корни' : 'Коряга на дне');
  rs.phase = 'snagged';
  rs.bite = null;
  rs.hooked = null;
  rs.rodLoadRatio = 0;
  rs.lineLoadRatio = 0;
  rs.snag = {
    snagId: source === 'shore' ? 'shore_roots' : 'lab_snag',
    source,
    label: resolvedLabel,
    twitchAttempts: 0,
    maxTwitchAttempts: 3,
  };
  return { ok: true, label: resolvedLabel };
}

export function triggerSunkenJunk(
  state: GameState,
  slotIndex: 0 | 1 | 2,
  kind: SunkenJunkKind = 'old_boot',
  seed = 404,
): { readonly ok: true; readonly kind: SunkenJunkKind } {
  const rs = state.rodStates[slotIndex];
  if (rs.phase === 'idle') {
    rs.castX = 0.5;
    rs.castY = 0.5;
    rs.waterDepthAtCast = 2.6;
    rs.effectiveHookDepth = 2.6;
    rs.lineOutMeters = 14;
  }
  rs.phase = 'fighting';
  rs.bite = null;
  rs.snag = null;
  rs.rodLoadRatio = 0;
  rs.lineLoadRatio = 0;
  rs.hooked = createHookedJunk({
    kind,
    distanceMeters: Math.max(6, rs.lineOutMeters),
    castX: rs.castX,
    castY: rs.castY,
    rng: createRng(seed),
  });
  return { ok: true, kind };
}

export function grantWeeklyBountyTrophies(
  state: GameState,
  catalogs: GameCatalogs,
  opts?: { readonly includeSmokedSample?: boolean },
): number {
  const orders = getWeeklyBounties(state.player.simDay);
  let added = 0;
  for (const order of orders) {
    const targetKg = Math.round(order.minWeightKg * 1.12 * 1000) / 1000;
    const res = makeKeepnetFish(state, catalogs, {
      speciesId: order.speciesId,
      weightKg: targetKg,
      smoked: false,
    });
    if (res.ok) added += 1;
  }
  if (opts?.includeSmokedSample && orders[0]) {
    const smokedKg = Math.round(orders[0].minWeightKg * 1.15 * 1000) / 1000;
    const res = makeKeepnetFish(state, catalogs, {
      speciesId: orders[0].speciesId,
      weightKg: smokedKg,
      smoked: true,
    });
    if (res.ok) added += 1;
  }
  return added;
}

export function craftLabGroundbait(
  state: GameState,
  catalogs: GameCatalogs,
  baseItemId: string,
  flavorId: string | null = null,
  additiveBaitId: string | null = null,
): { readonly ok: boolean; readonly message: string } {
  const hasBase = state.inventory.some(
    (i) => i.category === 'groundbait' && i.itemId === baseItemId && i.storedIn === 'backpack' && i.quantity > 0,
  );
  if (!hasBase) {
    const granted = grantItem(state, catalogs, 'groundbait', baseItemId, 2);
    if (!granted.ok) return { ok: false, message: `Неизвестная база прикормки: ${baseItemId}` };
  }
  if (additiveBaitId) {
    const qty = state.inventory
      .filter((i) => i.category === 'bait' && i.itemId === additiveBaitId && i.storedIn === 'backpack')
      .reduce((sum, i) => sum + i.quantity, 0);
    if (qty < 5) {
      grantItem(state, catalogs, 'bait', additiveBaitId, 10);
    }
  }
  const res = craftGroundbaitMix(state, { baseItemId, additiveBaitId, flavorId }, catalogs);
  return res.ok ? { ok: true, message: res.message } : { ok: false, message: res.reason };
}
