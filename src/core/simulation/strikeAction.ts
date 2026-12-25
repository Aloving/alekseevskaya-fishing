/**
 * Strike / hookset logic: handles snag check on empty hookset, hookup probability with
 * weedless & needs debuffs, missed hookset memory update, and entering fight state.
 */
import { sampleBathymetry } from '../bathymetry';
import { getNeedsDebuffs } from '../camping';
import { computeSnagProbability } from '../ecology';
import { recordFishOutcome } from '../ecosystem';
import {
  computeRigStrengths,
  findBaitDef,
  findHookOrToolDef,
  getInventoryItem,
} from '../inventory';
import { clamp, type RngFn } from '../rng';
import type { BakedBathymetry, GameCatalogs, GameEvent, GameState } from '../types';
import { pushEventFeed, retrieveToIdle } from './casting';
import { attemptSnagAction } from './snagActions';

export function strikeRig(
  state: GameState,
  slotIndex: 0 | 1 | 2,
  baked: BakedBathymetry,
  catalogs: GameCatalogs,
  rng: RngFn,
): GameEvent[] {
  const events: GameEvent[] = [];
  const rs = state.rodStates[slotIndex];
  const slot = state.rigSlots[slotIndex];
  const eco = state.ecosystems[baked.waterbodyId];
  if (!eco) return events;

  if (rs.phase === 'snagged') {
    return attemptSnagAction(state, slotIndex, 'twitch', baked, catalogs, rng);
  }

  if (rs.phase === 'waiting') {
    const sample = sampleBathymetry(baked, rs.castX, rs.castY);
    const hookItem = getInventoryItem(state, slot.hookInstanceId);
    const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
    if (sample.nearSnag && strengths) {
      let pSnag = computeSnagProbability(
        sample.nearSnag,
        sample.depthMeters,
        rs.effectiveHookDepth,
        strengths.rigType,
        hookDef,
        sample.snagDistanceNorm,
      );
      if (strengths.rigType === 'feeder' && strengths.feederMount === 'paternoster') pSnag *= 0.8;
      if (strengths.rigType === 'spin' && baitDef?.snagFactor !== undefined) pSnag *= baitDef.snagFactor;
      if (rng() < pSnag) {
        rs.phase = 'snagged';
        rs.snag = { snagId: sample.nearSnag.id, twitchAttempts: 0, maxTwitchAttempts: 3 };
        const msg = `[Слот ${slotIndex + 1}] ЗАЦЕП за корягу! Жмите «Отстрел» [Space] или «Отцеп»!`;
        events.push({ kind: 'snagged', message: msg, slotIndex });
        pushEventFeed(state, msg);
        return events;
      }
    }
    retrieveToIdle(state, slotIndex);
    events.push({ kind: 'log', message: `[Слот ${slotIndex + 1}] Пустая подсечка — снасть вымотана.`, slotIndex });
    return events;
  }

  if ((rs.phase !== 'strike' && rs.phase !== 'nibble') || !rs.bite) return events;
  const bite = rs.bite;
  const sp = catalogs.speciesMap[bite.speciesId];
  const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
  if (!sp || !baitDef) {
    retrieveToIdle(state, slotIndex);
    return events;
  }

  const hookItem = getInventoryItem(state, slot.hookInstanceId);
  const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
  const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
  const debuffs = getNeedsDebuffs(state.player.hunger, state.player.energy, state.player.thirst);
  let hookChance = rs.phase === 'strike' ? 0.88 : 0.42;
  if (hookDef?.weedless) hookChance -= hookDef.hookupPenalty ?? 0.15;
  if (hookDef?.hookupBonus) hookChance += hookDef.hookupBonus;
  if (strengths) {
    hookChance += (strengths.sensitivity - 1) * 0.12;
    if (strengths.rigType === 'feeder' && strengths.feederMount === 'inline') hookChance += 0.05;
    if (strengths.rigType === 'feeder' && strengths.feederMount === 'method') hookChance += 0.1;
  }
  if (debuffs.active) hookChance -= 0.12;

  if (rng() > clamp(hookChance, 0.15, 0.96)) {
    recordFishOutcome({
      eco,
      species: sp,
      outcome: 'escaped',
      baitCategory: baitDef.category,
      weightKg: bite.candidateWeightKg,
      x: rs.castX,
      y: rs.castY,
      trackedFishId: bite.candidateTrackedId,
      nickname: bite.candidateNickname,
      lostGearName: null,
      rng,
    });
    retrieveToIdle(state, slotIndex);
    const msg = `[Слот ${slotIndex + 1}] По губам! Рыба сошла...`;
    events.push({ kind: 'escaped', message: msg, slotIndex });
    pushEventFeed(state, msg);
    return events;
  }

  const tracked = bite.candidateTrackedId
    ? eco.trackedFish.find((f) => f.id === bite.candidateTrackedId) ?? null
    : null;
  const maxStamina = Math.max(3.5, bite.candidateWeightKg * 5.2 * sp.staminaFactor + 2.5);
  const dist = Math.max(6, rs.lineOutMeters);

  rs.phase = 'fighting';
  rs.bite = null;
  rs.hooked = {
    speciesId: sp.id,
    weightKg: bite.candidateWeightKg,
    lengthCm: bite.candidateLengthCm,
    isTrophy: bite.candidateWeightKg >= sp.trophyWeightKg,
    trackedFishId: bite.candidateTrackedId,
    nickname: bite.candidateNickname,
    baitCategory: baitDef.category,
    baitItemId: baitDef.id,
    fightPower: Math.max(0.18, Math.pow(bite.candidateWeightKg, 0.76) * 0.92 * sp.fightPowerFactor),
    stamina: maxStamina,
    maxStamina,
    dashTimerSec: 0.85,
    dashStrength: 0.65,
    aggression: bite.candidateAggression,
    overloadSec: 0,
    distanceMeters: dist,
    initialDistanceMeters: dist,
    headingX: rs.castX,
    headingY: rs.castY,
    embeddedGearFound: tracked ? [...tracked.embeddedGear] : [],
  };

  const msg = `[Слот ${slotIndex + 1}] ЕСТЬ! Удерживайте [G] или ЛКМ чтобы тянуть!`;
  events.push({ kind: 'hooked', message: msg, slotIndex });
  pushEventFeed(state, msg);
  return events;
}
