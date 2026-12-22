/**
 * Core fishing simulation: concurrent 3-slot casting, 3-phase bite state machine
 * (nibble -> strike -> fighting), dual load meters (rodLoadRatio & lineLoadRatio),
 * Weakest Link Rule (RR 1.6), snagging/retrieval, pike bite-off, and groundbait throwing.
 * Pure TypeScript — zero DOM, zero Math.random, zero Date.now.
 */
import {
  revealFogCircle,
  revealFogLine,
  sampleBathymetry,
} from './bathymetry';
import { getNeedsDebuffs } from './camping';
import {
  computeSnagProbability,
  evaluateSpotSpeciesRates,
  getNightBlend,
} from './ecology';
import {
  getTrackedBaitFearMultiplier,
  lengthFromWeightKg,
  recordFishOutcome,
} from './ecosystem';
import {
  computeRigStrengths,
  consumeOneBait,
  countBaitQty,
  findBaitDef,
  findHookOrToolDef,
  findReelDef,
  getBestEchoSounder,
  getInventoryItem,
  hasPermanentItem,
} from './inventory';
import { clamp, rngRange, rngWeightedPick, type RngFn } from './rng';
import type {
  BakedBathymetry,
  BiteSignature,
  GameCatalogs,
  GameEvent,
  GameState,
  HookedFish,
  KeepnetFish,
  RodRuntimeState,
  SpeciesDef,
  WaterbodyEcosystem,
} from './types';
import { advanceWeather } from './weather';

export const FISHING_TIME_SCALE_MIN_PER_SEC = 1.0; // 1 real sec = 1 game min

function pushFeed(state: GameState, msg: string): void {
  state.eventFeed.unshift(msg);
  if (state.eventFeed.length > 40) state.eventFeed.length = 40;
}

export function getCurrentSimHours(state: GameState): number {
  return (state.player.simDay - 1) * 24 + state.player.simHour;
}

export function getActiveWaterbodyId(state: GameState, catalogs: GameCatalogs): string | null {
  const node = catalogs.region.nodes.find((n) => n.id === state.player.currentNodeId);
  return node?.waterbodyId ?? null;
}

export function castRig(
  state: GameState,
  slotIndex: 0 | 1 | 2,
  targetX: number,
  targetY: number,
  baked: BakedBathymetry,
  catalogs: GameCatalogs,
  rng: RngFn,
): GameEvent[] {
  const events: GameEvent[] = [];
  const slot = state.rigSlots[slotIndex];
  const rs = state.rodStates[slotIndex];
  const eco = state.ecosystems[baked.waterbodyId];
  if (!eco) return events;

  const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
  if (!strengths) {
    events.push({ kind: 'log', message: 'Снасть не собрана! Проверьте удилище и леску в [I].', slotIndex });
    return events;
  }

  if (!slot.baitItemId) {
    events.push({ kind: 'log', message: 'На крючке нет наживки! Выберите наживку в [I].', slotIndex });
    return events;
  }

  const baitDef = findBaitDef(catalogs.shop, slot.baitItemId);
  if (!baitDef) {
    events.push({ kind: 'log', message: 'Неизвестная наживка.', slotIndex });
    return events;
  }

  // Lures are reusable; organic baits consume 1 unit per cast
  if (baitDef.isOrganic) {
    if (countBaitQty(state, baitDef.id) <= 0) {
      events.push({ kind: 'log', message: `Закончилась наживка «${baitDef.name}»!`, slotIndex });
      return events;
    }
    consumeOneBait(state, baitDef.id);
  }

  // Clamp cast coordinate to rod range and water area
  const nx = clamp(targetX, 0.04, 0.96);
  const ny = clamp(targetY, 0.08, 0.88);
  const distFromShoreNorm = Math.hypot((nx - 0.5) * 0.8, 0.98 - ny);
  const maxNormRange = clamp(strengths.castRangeMeters / 58, 0.25, 0.95);
  let castX = nx;
  let castY = ny;
  if (distFromShoreNorm > maxNormRange) {
    const scale = maxNormRange / distFromShoreNorm;
    castX = clamp(0.5 + (nx - 0.5) * scale, 0.04, 0.96);
    castY = clamp(0.98 - (0.98 - ny) * scale, 0.08, 0.88);
  }

  // Mild cast jitter when tired/hungry
  const debuffs = getNeedsDebuffs(state.player.hunger, state.player.energy);
  if (debuffs.active) {
    castX = clamp(castX + rngRange(rng, -0.04, 0.04), 0.04, 0.96);
    castY = clamp(castY + rngRange(rng, -0.03, 0.03), 0.08, 0.88);
  }

  const sample = sampleBathymetry(baked, castX, castY);
  const echo = getBestEchoSounder(state, catalogs.shop);
  const revealR = echo ? echo.revealRadiusNorm : 0.025;
  revealFogCircle(eco.fogMask, castX, castY, revealR);

  const lineOutMeters = Math.max(3, Math.round(Math.hypot((castX - 0.5) * 42, (0.98 - castY) * 46) * 10) / 10);
  const effectiveHookDepth =
    strengths.rigType === 'feeder'
      ? sample.depthMeters
      : Math.min(sample.depthMeters, slot.floatDepthMeters);

  rs.phase = 'waiting';
  rs.castX = castX;
  rs.castY = castY;
  rs.waterDepthAtCast = sample.depthMeters;
  rs.effectiveHookDepth = effectiveHookDepth;
  rs.lineOutMeters = lineOutMeters;
  rs.rodLoadRatio = 0;
  rs.lineLoadRatio = 0;
  rs.bite = null;
  rs.hooked = null;
  rs.snag = null;
  rs.elapsedWaitingSec = 0;
  rs.spinRetrieveProgress = 0;
  rs.lastOutcome = null;

  // Slight energy spend per cast
  state.player.energy = clamp(state.player.energy - 0.35, 0, 100);

  events.push({
    kind: 'cast',
    message: `[Слот ${slotIndex + 1}] Заброс ${lineOutMeters.toFixed(1)} м · гл. ${sample.depthMeters.toFixed(2)} м · ${sample.tactileLog}`,
    slotIndex,
  });
  events.push({ kind: 'plop', message: '', slotIndex });

  if (strengths.rigType === 'float' && slot.floatDepthMeters > sample.depthMeters + 0.1) {
    const tip = `[Слот ${slotIndex + 1}] Поплавок лёг на воду — спуск (${slot.floatDepthMeters.toFixed(1)} м) больше глубины (${sample.depthMeters.toFixed(2)} м)!`;
    events.push({ kind: 'log', message: tip, slotIndex });
    pushFeed(state, tip);
  } else {
    pushFeed(state, events[0]?.message ?? '');
  }

  return events;
}

export function retrieveToIdle(state: GameState, slotIndex: 0 | 1 | 2): void {
  const rs = state.rodStates[slotIndex];
  rs.phase = 'idle';
  rs.rodLoadRatio = 0;
  rs.lineLoadRatio = 0;
  rs.bite = null;
  rs.hooked = null;
  rs.snag = null;
  rs.elapsedWaitingSec = 0;
}

function updateBiteAnimation(rs: RodRuntimeState, dtSec: number): void {
  const b = rs.bite;
  if (!b) return;
  b.phaseElapsedSec += dtSec;
  const p = clamp(b.phaseElapsedSec / Math.max(0.1, b.phaseDurationSec), 0, 1);

  if (rs.phase === 'nibble') {
    const wave = Math.sin(p * Math.PI * 5);
    b.floatOffsetY = wave * 3.5;
    b.floatTilt = wave * 0.16;
    return;
  }

  if (rs.phase === 'strike') {
    if (b.signature === 'sharp_sink') {
      b.floatOffsetY = 12 + Math.sin(p * Math.PI * 4) * 3;
      b.floatTilt = 0.08;
    } else if (b.signature === 'lift_lay') {
      b.floatOffsetY = -8 - p * 3;
      b.floatTilt = 1.25; // Bobber lays flat on water surface!
    } else {
      // dip_and_pull
      b.floatOffsetY = 7 + p * 6;
      b.floatTilt = 0.48;
    }
  }
}

function pickCandidateFishForSpecies(
  eco: WaterbodyEcosystem,
  species: SpeciesDef,
  baitCategory: HookedFish['baitCategory'],
  spotX: number,
  spotY: number,
  inSnagShelter: boolean,
  shelterTrophyBonus: number,
  rng: RngFn,
): {
  trackedId: string | null;
  weightKg: number;
  lengthCm: number;
  nickname: string;
  aggression: number;
} | null {
  const candidates: {
    item: {
      trackedId: string | null;
      weightKg: number;
      lengthCm: number;
      nickname: string;
      aggression: number;
    };
    weight: number;
  }[] = [];

  // Tracked individuals within roaming distance
  for (const tf of eco.trackedFish) {
    if (!tf.alive || tf.speciesId !== species.id) continue;
    const dist = Math.hypot(spotX - tf.homeX, spotY - tf.homeY);
    if (dist > tf.roamRadiusNorm * 1.9) continue;
    const fearMult = getTrackedBaitFearMultiplier(tf, baitCategory);
    const w = fearMult * (1.2 - tf.caution * 0.45) * 2.2;
    if (w > 0.02) {
      candidates.push({
        item: {
          trackedId: tf.id,
          weightKg: tf.weightKg,
          lengthCm: tf.lengthCm,
          nickname: tf.nickname,
          aggression: tf.aggression,
        },
        weight: w,
      });
    }
  }

  // Cohort fish
  for (const c of eco.cohorts) {
    if (c.speciesId !== species.id || c.count <= 0) continue;
    const jitter = rngRange(rng, 0.72, 1.38);
    const shelterBoost = inSnagShelter ? 1 + shelterTrophyBonus : 1;
    const weightKg = clamp(
      Math.round(c.avgWeightKg * jitter * shelterBoost * 100) / 100,
      species.minWeightKg,
      species.maxWeightKg,
    );
    candidates.push({
      item: {
        trackedId: null,
        weightKg,
        lengthCm: lengthFromWeightKg(species, weightKg),
        nickname: '',
        aggression: rngRange(rng, 0.28, 0.75),
      },
      weight: Math.min(8, 1 + Math.log10(c.count + 1) * 1.8),
    });
  }

  return rngWeightedPick(rng, candidates);
}

/**
 * Pure fighting physics step (exported directly so unit test T-01 can stress-test
 * Weakest Link Rule cleanly with exact loads).
 */
export interface FightStepResult {
  readonly outcome: 'ongoing' | 'caught' | 'line_break' | 'rod_break' | 'escaped' | 'bite_off' | 'snagged';
  readonly rodLoadRatio: number;
  readonly lineLoadRatio: number;
}

export function stepFightPhysics(params: {
  hooked: HookedFish;
  rodMaxLoadKg: number;
  reelDragMaxKg: number;
  effectiveLineBreakKg: number;
  dragLevel: number;
  retrieveSpeedMps: number;
  hasAntiBiteOff: boolean;
  reeling: boolean;
  pulling: boolean;
  dtSec: number;
  rng: RngFn;
}): FightStepResult {
  const {
    hooked,
    rodMaxLoadKg,
    reelDragMaxKg,
    effectiveLineBreakKg,
    dragLevel,
    retrieveSpeedMps,
    hasAntiBiteOff,
    reeling,
    pulling,
    dtSec,
    rng,
  } = params;

  // Pike bite-off risk if no steel leader
  if (hooked.speciesId === 'pike' && !hasAntiBiteOff && dtSec > 0) {
    if (rng() < 0.038 * dtSec) {
      return { outcome: 'bite_off', rodLoadRatio: 0, lineLoadRatio: 0 };
    }
  }

  // Fish dash cycle
  hooked.dashTimerSec -= dtSec;
  if (hooked.dashTimerSec <= 0) {
    const tiredRatio = clamp(hooked.stamina / Math.max(1, hooked.maxStamina), 0.12, 1);
    hooked.dashStrength = rngRange(rng, 0.45, 1.15 + hooked.aggression * 0.45) * (0.35 + 0.65 * tiredRatio);
    hooked.dashTimerSec = rngRange(rng, 0.9, 2.6);
  }

  const dragSettingKg = reelDragMaxKg * (dragLevel / 10);
  const fishPullKg = hooked.fightPower * hooked.dashStrength;
  const userTensionKg = (reeling ? 1.45 : 0) + (pulling ? 1.65 : 0);

  // If reeling hard against high drag, tension spikes above drag slip threshold
  const rawTensionKg = fishPullKg * 0.95 + userTensionKg * (0.6 + dragLevel * 0.09);
  // Drag slips to protect line unless drag setting is clamped high or user jams pulling
  const slipCap = pulling ? Math.max(dragSettingKg * 1.45, rawTensionKg) : dragSettingKg * 1.18 + userTensionKg * 0.28;
  const lineTensionKg = Math.min(rawTensionKg, Math.max(fishPullKg * 0.85, slipCap));
  // Physically the rod only feels tension up to the breaking load of the line!
  const effectiveDeliveredKg = Math.min(lineTensionKg, effectiveLineBreakKg);
  const rodTensionKg = effectiveDeliveredKg * 0.94 + (pulling ? Math.min(0.45, effectiveLineBreakKg * 0.05) : 0);

  const lineLoadRatio = lineTensionKg / Math.max(0.05, effectiveLineBreakKg);
  const rodLoadRatio = rodTensionKg / Math.max(0.05, rodMaxLoadKg);

  // Weakest Link Rule (RR 1.6): check whichever hits >= 1.0 first!
  if (lineLoadRatio >= 1.0 || rodLoadRatio >= 1.0) {
    if (effectiveLineBreakKg <= rodMaxLoadKg || lineLoadRatio >= rodLoadRatio) {
      return {
        outcome: 'line_break',
        rodLoadRatio: clamp(rodLoadRatio, 0, 1),
        lineLoadRatio: 1,
      };
    }
    return {
      outcome: 'rod_break',
      rodLoadRatio: 1,
      lineLoadRatio: clamp(lineLoadRatio, 0, 1),
    };
  }

  // Fish stamina drains faster under balanced tension
  const drain = (0.35 + lineTensionKg * 0.48 + (pulling ? 0.5 : 0)) * dtSec;
  hooked.stamina = Math.max(0, hooked.stamina - drain);

  // Net distance change
  const pullSpeed =
    (reeling ? retrieveSpeedMps * (0.55 + dragLevel * 0.06) : 0) +
    (pulling ? 1.15 : 0);
  const fishRunSpeed =
    lineTensionKg > dragSettingKg ? (fishPullKg / Math.max(0.3, dragSettingKg)) * 1.35 : fishPullKg * 0.25;
  const netGain = (pullSpeed - fishRunSpeed * 0.72) * dtSec;
  hooked.distanceMeters = clamp(hooked.distanceMeters - netGain, 0, 75);

  if (hooked.distanceMeters <= 1.2) {
    return {
      outcome: 'caught',
      rodLoadRatio: clamp(rodLoadRatio, 0, 1),
      lineLoadRatio: clamp(lineLoadRatio, 0, 1),
    };
  }

  // Escape chance only on prolonged slack or excessive distance
  if (!reeling && !pulling && hooked.dashStrength > 0.7 && rng() < 0.03 * dtSec) {
    return {
      outcome: 'escaped',
      rodLoadRatio: clamp(rodLoadRatio, 0, 1),
      lineLoadRatio: clamp(lineLoadRatio, 0, 1),
    };
  }

  return {
    outcome: 'ongoing',
    rodLoadRatio: clamp(rodLoadRatio, 0, 1),
    lineLoadRatio: clamp(lineLoadRatio, 0, 1),
  };
}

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

  if (rs.phase === 'waiting' || rs.phase === 'idle') {
    if (rs.phase === 'waiting') {
      // Check snag on empty sharp hookset
      const sample = sampleBathymetry(baked, rs.castX, rs.castY);
      const hookItem = getInventoryItem(state, slot.hookInstanceId);
      const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
      const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
      if (sample.nearSnag && strengths) {
        const pSnag = computeSnagProbability(
          sample.nearSnag,
          sample.depthMeters,
          rs.effectiveHookDepth,
          strengths.rigType,
          hookDef,
          sample.snagDistanceNorm,
        );
        if (rng() < pSnag) {
          rs.phase = 'snagged';
          rs.snag = {
            snagId: sample.nearSnag.id,
            twitchAttempts: 0,
            maxTwitchAttempts: 3,
          };
          const msg = `[Слот ${slotIndex + 1}] ЗАЦЕП за корягу! Жмите «Отстрел» [Space] или «Отцеп»!`;
          events.push({ kind: 'snagged', message: msg, slotIndex });
          pushFeed(state, msg);
          return events;
        }
      }
      retrieveToIdle(state, slotIndex);
      events.push({ kind: 'log', message: `[Слот ${slotIndex + 1}] Пустая подсечка — снасть вымотана.`, slotIndex });
    }
    return events;
  }

  if (rs.phase !== 'strike' && rs.phase !== 'nibble') return events;
  const bite = rs.bite;
  if (!bite) return events;

  const sp = catalogs.speciesMap[bite.speciesId];
  const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
  if (!sp || !baitDef) {
    retrieveToIdle(state, slotIndex);
    return events;
  }

  const hookItem = getInventoryItem(state, slot.hookInstanceId);
  const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
  const debuffs = getNeedsDebuffs(state.player.hunger, state.player.energy);

  let hookChance = rs.phase === 'strike' ? 0.9 : 0.42;
  if (hookDef?.weedless) hookChance -= hookDef.hookupPenalty ?? 0.15;
  if (debuffs.active) hookChance -= 0.12;

  if (rng() > clamp(hookChance, 0.15, 0.96)) {
    // Missed hookset -> fish escapes & gets cautious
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
    pushFeed(state, msg);
    return events;
  }

  // Successful hookup! Check embedded gear from tracked fish
  const tracked = bite.candidateTrackedId
    ? eco.trackedFish.find((f) => f.id === bite.candidateTrackedId) ?? null
    : null;

  const maxStamina = Math.max(4, bite.candidateWeightKg * 6.5 * sp.staminaFactor + 3);
  const fightPower = Math.max(0.35, Math.pow(bite.candidateWeightKg, 0.72) * 1.15 * sp.fightPowerFactor);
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
    fightPower,
    stamina: maxStamina,
    maxStamina,
    dashTimerSec: 0.6,
    dashStrength: 0.9,
    aggression: bite.candidateAggression,
    distanceMeters: dist,
    initialDistanceMeters: dist,
    headingX: rs.castX,
    headingY: rs.castY,
    embeddedGearFound: tracked ? [...tracked.embeddedGear] : [],
  };

  const msg = `[Слот ${slotIndex + 1}] ЕСТЬ! Подсечка — тяните [G / ЛКМ]!`;
  events.push({ kind: 'hooked', message: msg, slotIndex });
  pushFeed(state, msg);
  return events;
}

export function attemptSnagAction(
  state: GameState,
  slotIndex: 0 | 1 | 2,
  action: 'twitch' | 'retriever' | 'break',
  baked: BakedBathymetry,
  catalogs: GameCatalogs,
  rng: RngFn,
): GameEvent[] {
  const events: GameEvent[] = [];
  const rs = state.rodStates[slotIndex];
  const slot = state.rigSlots[slotIndex];
  if (rs.phase !== 'snagged' || !rs.snag) return events;

  if (action === 'twitch') {
    rs.snag.twitchAttempts += 1;
    const chance = 0.42;
    if (rng() < chance) {
      rs.phase = 'waiting';
      rs.snag = null;
      const msg = `[Слот ${slotIndex + 1}] Отстрел сработал — крючок освобождён!`;
      events.push({ kind: 'snag_freed', message: msg, slotIndex });
      pushFeed(state, msg);
      return events;
    }
    if (rs.snag.twitchAttempts >= rs.snag.maxTwitchAttempts) {
      return attemptSnagAction(state, slotIndex, 'break', baked, catalogs, rng);
    }
    const msg = `[Слот ${slotIndex + 1}] Зацеп держится (попытка ${rs.snag.twitchAttempts}/${rs.snag.maxTwitchAttempts}).`;
    events.push({ kind: 'snagged', message: msg, slotIndex });
    pushFeed(state, msg);
    return events;
  }

  if (action === 'retriever') {
    if (!hasPermanentItem(state, 'tool_lure_retriever')) {
      events.push({ kind: 'log', message: 'Отцеп не куплен! Загляните в магазин «У Михалыча».', slotIndex });
      return events;
    }
    const chance = 0.85; // Base +55% bonus over hand twitch
    if (rng() < chance) {
      retrieveToIdle(state, slotIndex);
      const msg = `[Слот ${slotIndex + 1}] Отцеп спас снасть и приманку!`;
      events.push({ kind: 'snag_freed', message: msg, slotIndex });
      pushFeed(state, msg);
      return events;
    }
    return attemptSnagAction(state, slotIndex, 'break', baked, catalogs, rng);
  }

  // Force break: Weakest Link Rule (leader + hook sacrificed, rod saved!)
  const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
  let lost = 'крючок';
  if (strengths?.weakestLink === 'leader' && slot.leaderInstanceId) {
    state.inventory = state.inventory.filter((i) => i.instanceId !== slot.leaderInstanceId);
    slot.leaderInstanceId = null;
    lost = 'поводок и крючок';
  } else if (strengths?.weakestLink === 'line' && slot.lineInstanceId) {
    const lineItem = getInventoryItem(state, slot.lineInstanceId);
    if (lineItem) lineItem.durability = clamp(lineItem.durability - 0.18, 0.1, 1);
    lost = 'часть лески и крючок';
  }
  const hookItem = getInventoryItem(state, slot.hookInstanceId);
  if (hookItem) {
    hookItem.quantity -= 1;
    if (hookItem.quantity <= 0) {
      state.inventory = state.inventory.filter((i) => i.instanceId !== hookItem.instanceId);
      slot.hookInstanceId = null;
    }
  }
  retrieveToIdle(state, slotIndex);
  const msg = `[Слот ${slotIndex + 1}] Обрыв на зацепе: потеряны ${lost}. Удилище цело.`;
  events.push({ kind: 'line_break', message: msg, slotIndex });
  pushFeed(state, msg);
  return events;
}

export function dragRetrieveStep(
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
  if (!eco || rs.phase !== 'waiting') return events;

  const prevX = rs.castX;
  const prevY = rs.castY;
  const nextX = prevX + (0.5 - prevX) * 0.14;
  const nextY = prevY + (0.94 - prevY) * 0.14;
  const echo = getBestEchoSounder(state, catalogs.shop);
  revealFogLine(eco.fogMask, prevX, prevY, nextX, nextY, echo ? echo.revealRadiusNorm : 0.024);

  const sample = sampleBathymetry(baked, nextX, nextY);
  const hookItem = getInventoryItem(state, slot.hookInstanceId);
  const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
  const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);

  if (sample.nearSnag && strengths) {
    const pSnag = computeSnagProbability(
      sample.nearSnag,
      sample.depthMeters,
      strengths.rigType === 'float' ? rs.effectiveHookDepth : sample.depthMeters,
      strengths.rigType,
      hookDef,
      sample.snagDistanceNorm,
    );
    if (rng() < pSnag * 0.65) {
      rs.castX = nextX;
      rs.castY = nextY;
      rs.phase = 'snagged';
      rs.snag = {
        snagId: sample.nearSnag.id,
        twitchAttempts: 0,
        maxTwitchAttempts: 3,
      };
      const msg = `[Слот ${slotIndex + 1}] При подтяжке ЗАЦЕП за корягу!`;
      events.push({ kind: 'snagged', message: msg, slotIndex });
      pushFeed(state, msg);
      return events;
    }
  }

  rs.castX = nextX;
  rs.castY = nextY;
  rs.waterDepthAtCast = sample.depthMeters;
  if (strengths?.rigType !== 'float') {
    rs.effectiveHookDepth = sample.depthMeters;
  }
  rs.lineOutMeters = Math.max(0, Math.round(Math.hypot((nextX - 0.5) * 42, (0.98 - nextY) * 46) * 10) / 10);

  if (nextY >= 0.89 || rs.lineOutMeters < 2.2) {
    retrieveToIdle(state, slotIndex);
    events.push({ kind: 'log', message: `[Слот ${slotIndex + 1}] Снасть вымотана на берег.`, slotIndex });
    pushFeed(state, events[0]?.message ?? '');
  } else {
    const msg = `[Слот ${slotIndex + 1}] Подтяжка (${sample.depthMeters.toFixed(2)} м): ${sample.tactileLog}`;
    events.push({ kind: 'log', message: msg, slotIndex });
    pushFeed(state, msg);
  }
  return events;
}

export function throwGroundbait(
  state: GameState,
  groundbaitItemId: string,
  targetX: number,
  targetY: number,
  waterbodyId: string,
  catalogs: GameCatalogs,
): { ok: true; message: string } | { ok: false; reason: string } {
  const eco = state.ecosystems[waterbodyId];
  if (!eco) return { ok: false, reason: 'NO_WATERBODY' };
  const def = catalogs.shop.groundbaits.find((g) => g.id === groundbaitItemId);
  if (!def) return { ok: false, reason: 'ITEM_NOT_FOUND' };

  const inv = state.inventory.find(
    (i) => i.category === 'groundbait' && i.itemId === groundbaitItemId && i.storedIn === 'backpack' && i.quantity > 0,
  );
  if (!inv) return { ok: false, reason: 'OUT_OF_STOCK' };

  inv.quantity -= 1;
  if (inv.quantity <= 0) {
    state.inventory = state.inventory.filter((i) => i.instanceId !== inv.instanceId);
  }

  eco.chumPatches.push({
    id: `chum_${eco.nextEntitySeq++}`,
    waterbodyId,
    groundbaitId: def.id,
    x: clamp(targetX, 0.05, 0.95),
    y: clamp(targetY, 0.1, 0.88),
    radiusNorm: def.radiusNorm,
    createdAtHours: getCurrentSimHours(state),
    durationGameHours: def.durationGameHours,
    baseBonus: def.baseBonus,
    targetSpecies: def.targetSpecies,
  });

  const msg = `Заброшен прикорм «${def.name}»! Пятно работает ~${def.durationGameHours} ч.`;
  pushFeed(state, msg);
  return { ok: true, message: msg };
}

/**
 * Main simulation tick: advances clock, weather, chum expiry, and ALL 3 rod slots concurrently.
 */
export function stepFishingTick(
  state: GameState,
  controls: { reeling: boolean; pulling: boolean },
  dtSec: number,
  baked: BakedBathymetry | null,
  catalogs: GameCatalogs,
  rng: RngFn,
  options?: { externalWeather?: boolean },
): GameEvent[] {
  const events: GameEvent[] = [];
  if (dtSec <= 0) return events;

  // Advance game clock (1 real sec = 1 game min)
  const dtGameHours = (dtSec * FISHING_TIME_SCALE_MIN_PER_SEC) / 60;
  state.player.simHour += dtGameHours;
  if (state.player.simHour >= 24) {
    state.player.simHour -= 24;
    state.player.simDay += 1;
  }

  // Gentle needs drain while fishing
  const fightingActive = state.rodStates[state.activeSlotIndex].phase === 'fighting';
  state.player.hunger = clamp(state.player.hunger - dtGameHours * 2.1, 0, 100);
  state.player.energy = clamp(
    state.player.energy - dtGameHours * (fightingActive ? 7.5 : 1.4),
    0,
    100,
  );

  // Weather step (skip if hosted inside lemon-boards with live externalWeather)
  if (!options?.externalWeather) {
    state.weather = advanceWeather(state.weather, dtGameHours, state.player.simHour, rng);
  }

  const currentSimHours = getCurrentSimHours(state);

  if (!baked) return events;
  const eco = state.ecosystems[baked.waterbodyId];
  if (!eco) return events;

  // Prune expired chum patches
  eco.chumPatches = eco.chumPatches.filter(
    (p) => currentSimHours - p.createdAtHours < p.durationGameHours,
  );

  // Update ALL 3 slots concurrently
  for (const idx of [0, 1, 2] as const) {
    const rs = state.rodStates[idx];
    const slot = state.rigSlots[idx];
    if (rs.phase === 'idle' || rs.phase === 'snagged') continue;

    if (rs.phase === 'waiting') {
      rs.elapsedWaitingSec += dtSec;
      const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
      const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
      if (!strengths || !baitDef) continue;

      const sample = sampleBathymetry(baked, rs.castX, rs.castY);
      const hookDepth =
        strengths.rigType === 'feeder'
          ? sample.depthMeters
          : Math.min(sample.depthMeters, slot.floatDepthMeters);
      rs.effectiveHookDepth = hookDepth;

      const { rates } = evaluateSpotSpeciesRates({
        eco,
        speciesCatalog: catalogs.species,
        speciesMap: catalogs.speciesMap,
        sample,
        hookDepthMeters: hookDepth,
        bait: baitDef,
        lineDiameterMm: strengths.lineDiameterMm,
        simHour: state.player.simHour,
        currentSimHours,
        currentStrength: baked.currentStrength,
        weather: state.weather,
      });

      let totalRatePerMin = 0;
      for (const r of rates) totalRatePerMin += r.ratePerMin;

      // Convert game-minute rate to per-real-second probability (scaled for fun RR 1.6 pacing)
      const pBite = 1 - Math.exp(-(totalRatePerMin * 0.42 * dtSec) / 10);
      if (totalRatePerMin > 0.001 && rng() < pBite) {
        const pickedId = rngWeightedPick(
          rng,
          rates.map((r) => ({ item: r.speciesId, weight: r.ratePerMin })),
        );
        const sp = pickedId ? catalogs.speciesMap[pickedId] : null;
        if (!sp) continue;

        const candidate = pickCandidateFishForSpecies(
          eco,
          sp,
          baitDef.category,
          rs.castX,
          rs.castY,
          sample.inShelter,
          sample.nearSnag?.trophyWeightBonus ?? 0,
          rng,
        );
        if (!candidate) continue;

        const signature: BiteSignature = sp.biteSignature;
        rs.phase = 'nibble';
        rs.bite = {
          speciesId: sp.id,
          signature,
          phaseElapsedSec: 0,
          phaseDurationSec: rngRange(rng, 1.3, 2.8),
          floatOffsetY: 0,
          floatTilt: 0,
          candidateTrackedId: candidate.trackedId,
          candidateWeightKg: candidate.weightKg,
          candidateLengthCm: candidate.lengthCm,
          candidateNickname: candidate.nickname,
          candidateAggression: candidate.aggression,
        };
        events.push({
          kind: 'nibble',
          message: `[Слот ${idx + 1}] Осторожное прикосновение...`,
          slotIndex: idx,
        });
      }
      continue;
    }

    if (rs.phase === 'nibble') {
      updateBiteAnimation(rs, dtSec);
      const b = rs.bite;
      if (b && b.phaseElapsedSec >= b.phaseDurationSec) {
        rs.phase = 'strike';
        b.phaseElapsedSec = 0;
        b.phaseDurationSec = rngRange(rng, 3.2, 5.2);
        const msg = `[Слот ${idx + 1}] ПОКЛЁВКА! Жмите [Space] или подсекайте!`;
        events.push({ kind: 'bite_strike', message: msg, slotIndex: idx });
        pushFeed(state, msg);
      }
      continue;
    }

    if (rs.phase === 'strike') {
      updateBiteAnimation(rs, dtSec);
      const b = rs.bite;
      if (b && b.phaseElapsedSec >= b.phaseDurationSec) {
        rs.phase = 'waiting';
        rs.bite = null;
        events.push({
          kind: 'log',
          message: `[Слот ${idx + 1}] Рыба бросила наживку.`,
          slotIndex: idx,
        });
      }
      continue;
    }

    if (rs.phase === 'fighting' && rs.hooked) {
      // Only active slot receives player's reel/pull controls
      const isCtrlActive = idx === state.activeSlotIndex;
      const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
      const reelItem = getInventoryItem(state, slot.reelInstanceId);
      const reelDef = reelItem ? findReelDef(catalogs.shop, reelItem.itemId) : null;
      if (!strengths) {
        retrieveToIdle(state, idx);
        continue;
      }

      const result = stepFightPhysics({
        hooked: rs.hooked,
        rodMaxLoadKg: strengths.rodMaxLoadKg,
        reelDragMaxKg: strengths.reelDragMaxKg,
        effectiveLineBreakKg: strengths.effectiveLineBreakKg,
        dragLevel: slot.dragLevel,
        retrieveSpeedMps: reelDef?.retrieveSpeedMps ?? 1.0,
        hasAntiBiteOff: strengths.hasAntiBiteOff,
        reeling: isCtrlActive && controls.reeling,
        pulling: isCtrlActive && controls.pulling,
        dtSec,
        rng,
      });

      rs.rodLoadRatio = result.rodLoadRatio;
      rs.lineLoadRatio = result.lineLoadRatio;
      rs.lineOutMeters = rs.hooked.distanceMeters;

      // Wear gear slightly under tension
      const rodItem = getInventoryItem(state, slot.rodInstanceId);
      if (rodItem && result.rodLoadRatio > 0.4) {
        rodItem.durability = clamp(rodItem.durability - result.rodLoadRatio * 0.0025 * dtSec, 0.05, 1);
      }
      const lineItem = getInventoryItem(state, slot.lineInstanceId);
      if (lineItem && result.lineLoadRatio > 0.4) {
        lineItem.durability = clamp(lineItem.durability - result.lineLoadRatio * 0.003 * dtSec, 0.05, 1);
      }

      const sp = catalogs.speciesMap[rs.hooked.speciesId];
      if (result.outcome !== 'ongoing' && sp) {
        const hooked = rs.hooked;
        if (result.outcome === 'caught') {
          const fish: KeepnetFish = {
            id: state.player.nextFishSeq++,
            speciesId: sp.id,
            weightKg: hooked.weightKg,
            lengthCm: hooked.lengthCm,
            caughtDay: state.player.simDay,
            caughtWaterbodyId: baked.waterbodyId,
            isTrophy: hooked.isTrophy,
            usedAsLiveBait: false,
            smoked: false,
            trackedFishId: hooked.trackedFishId ?? undefined,
            nickname: hooked.nickname || undefined,
          };
          state.keepnet.push(fish);
          state.player.totalCaughtCount += 1;
          if (fish.weightKg > state.player.personalBestWeightKg) {
            state.player.personalBestWeightKg = fish.weightKg;
            state.player.personalBestSpeciesId = sp.id;
          }

          recordFishOutcome({
            eco,
            species: sp,
            outcome: 'caught',
            baitCategory: hooked.baitCategory,
            weightKg: hooked.weightKg,
            x: rs.castX,
            y: rs.castY,
            trackedFishId: hooked.trackedFishId,
            nickname: hooked.nickname,
            lostGearName: null,
            rng,
          });

          state.encounterLog.unshift({
            id: state.encounterLog.length + 1,
            waterbodyId: baked.waterbodyId,
            fishId: hooked.trackedFishId,
            speciesId: sp.id,
            simDay: state.player.simDay,
            weightKg: hooked.weightKg,
            outcome: 'caught',
            baitId: hooked.baitItemId,
            spotX: rs.castX,
            spotY: rs.castY,
            notes: fish.isTrophy ? 'Трофей!' : '',
          });

          const trophyPrefix = fish.isTrophy ? 'ТРОФЕЙ! ' : '';
          const msg = `${trophyPrefix}Поймана: ${sp.name} — ${fish.weightKg.toFixed(2)} кг (${fish.lengthCm.toFixed(1)} см)${fish.nickname ? ` · «${fish.nickname}»` : ''}`;
          events.push({
            kind: fish.isTrophy ? 'trophy' : 'caught',
            message: msg,
            slotIndex: idx,
            fish,
          });
          pushFeed(state, msg);

          if (hooked.embeddedGearFound.length > 0) {
            const gMsg = `В пасти рыбы найдены ваши старые снасти: ${hooked.embeddedGearFound.join(', ')}!`;
            events.push({
              kind: 'gear_recovered',
              message: gMsg,
              slotIndex: idx,
              recoveredGear: hooked.embeddedGearFound,
            });
            pushFeed(state, gMsg);
          }

          // Track night activity log subtly
          if (getNightBlend(state.player.simHour) > 0.5 && sp.id === 'zander') {
            pushFeed(state, 'Ночной выход судака в самом разгаре!');
          }
        } else if (result.outcome === 'bite_off') {
          const hookItem = getInventoryItem(state, slot.hookInstanceId);
          const lostGear = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId)?.name ?? 'крючок' : 'крючок';
          if (slot.leaderInstanceId) {
            state.inventory = state.inventory.filter((i) => i.instanceId !== slot.leaderInstanceId);
            slot.leaderInstanceId = null;
          }
          recordFishOutcome({
            eco,
            species: sp,
            outcome: 'line_break',
            baitCategory: hooked.baitCategory,
            weightKg: hooked.weightKg,
            x: rs.castX,
            y: rs.castY,
            trackedFishId: hooked.trackedFishId,
            nickname: hooked.nickname,
            lostGearName: lostGear,
            rng,
          });
          const msg = `[Слот ${idx + 1}] Щука перекусила леску! Ставьте стальной поводок.`;
          events.push({ kind: 'bite_off', message: msg, slotIndex: idx });
          pushFeed(state, msg);
        } else if (result.outcome === 'line_break') {
          const lostGear = strengths.weakestLink === 'leader' ? 'поводок' : 'крючок';
          if (strengths.weakestLink === 'leader' && slot.leaderInstanceId) {
            state.inventory = state.inventory.filter((i) => i.instanceId !== slot.leaderInstanceId);
            slot.leaderInstanceId = null;
          } else if (slot.hookInstanceId) {
            const hi = getInventoryItem(state, slot.hookInstanceId);
            if (hi) {
              hi.quantity -= 1;
              if (hi.quantity <= 0) {
                state.inventory = state.inventory.filter((i) => i.instanceId !== hi.instanceId);
                slot.hookInstanceId = null;
              }
            }
          }
          recordFishOutcome({
            eco,
            species: sp,
            outcome: 'line_break',
            baitCategory: hooked.baitCategory,
            weightKg: hooked.weightKg,
            x: rs.castX,
            y: rs.castY,
            trackedFishId: hooked.trackedFishId,
            nickname: hooked.nickname,
            lostGearName: lostGear,
            rng,
          });
          const msg = `[Слот ${idx + 1}] Обрыв (${strengths.weakestLink === 'leader' ? 'поводок' : 'леска'})! Удилище спасено.`;
          events.push({ kind: 'line_break', message: msg, slotIndex: idx });
          pushFeed(state, msg);
        } else if (result.outcome === 'rod_break') {
          const ri = getInventoryItem(state, slot.rodInstanceId);
          if (ri) {
            ri.durability = 0;
            state.inventory = state.inventory.filter((i) => i.instanceId !== ri.instanceId);
          }
          slot.rodInstanceId = null;
          recordFishOutcome({
            eco,
            species: sp,
            outcome: 'rod_break',
            baitCategory: hooked.baitCategory,
            weightKg: hooked.weightKg,
            x: rs.castX,
            y: rs.castY,
            trackedFishId: hooked.trackedFishId,
            nickname: hooked.nickname,
            lostGearName: 'крючок',
            rng,
          });
          const msg = `[Слот ${idx + 1}] ХРУСТ! Сломалось удилище — не ставьте леску прочнее бланка!`;
          events.push({ kind: 'rod_break', message: msg, slotIndex: idx });
          pushFeed(state, msg);
        } else {
          // escaped
          recordFishOutcome({
            eco,
            species: sp,
            outcome: 'escaped',
            baitCategory: hooked.baitCategory,
            weightKg: hooked.weightKg,
            x: rs.castX,
            y: rs.castY,
            trackedFishId: hooked.trackedFishId,
            nickname: hooked.nickname,
            lostGearName: null,
            rng,
          });
          const msg = `[Слот ${idx + 1}] Сход! ${sp.name} запомнил наживку и стал осторожнее.`;
          events.push({ kind: 'escaped', message: msg, slotIndex: idx });
          pushFeed(state, msg);
        }
        rs.lastOutcome = result.outcome;
        retrieveToIdle(state, idx);
      }
    }
  }

  return events;
}
