/**
 * Casting, modular rig validation, feeder auto-chum delivery, and idle retrieval.
 */
import { revealFogCircle, sampleBathymetry } from '../bathymetry';
import { getNeedsDebuffs } from '../camping';
import {
  computeRigStrengths,
  consumeOneBait,
  countBaitQty,
  findBaitDef,
  getBestEchoSounder,
  getSelectedGroundbait,
  pruneExpiredInventory,
} from '../inventory';
import { clamp, rngRange, type RngFn } from '../rng';
import { DEFAULT_PHOTO_DIMS, isScreenPointInWater } from '../shoreline';
import type { BakedBathymetry, GameCatalogs, GameEvent, GameState, WaterbodyConfig } from '../types';
import {
  CAST_MAX_X,
  CAST_MAX_Y,
  CAST_MIN_X,
  CAST_MIN_Y,
  evaluateCastTarget,
  waterNormToDistanceMeters,
} from './castGeometry';
import {
  getCurrentSimHours,
  pushEventFeed,
  throwGroundbait,
  throwSelectedGroundbait,
  type ThrowSelectedChumResult,
} from './chumCasting';

export { getCurrentSimHours, pushEventFeed, throwGroundbait, throwSelectedGroundbait, type ThrowSelectedChumResult };

export function getActiveWaterbodyId(state: GameState, catalogs: GameCatalogs): string | null {
  return catalogs.region.nodes.find((n) => n.id === state.player.currentNodeId)?.waterbodyId ?? null;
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

function isWaterNormCastable(nx: number, ny: number, wb: WaterbodyConfig | undefined): boolean {
  if (!wb) return true;
  const topRatio = wb.waterHorizonRatio ?? 0.34;
  return isScreenPointInWater(
    nx * 1000,
    (topRatio + ny * (1 - topRatio)) * 640,
    1000,
    640,
    wb,
    DEFAULT_PHOTO_DIMS,
    topRatio,
  );
}

function failCast(
  state: GameState,
  events: GameEvent[],
  slotIndex: 0 | 1 | 2,
  message: string,
): GameEvent[] {
  events.push({ kind: 'log', message, slotIndex });
  pushEventFeed(state, message);
  return events;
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
    return failCast(state, events, slotIndex, 'Снасть не собрана! Проверьте удилище и леску в [I].');
  }
  if (strengths.rigType === 'float' && !strengths.floatDef) {
    return failCast(state, events, slotIndex, 'Для поплавочной снасти привяжите поплавок в инвентаре [I]!');
  }
  if (strengths.rigType === 'feeder' && !strengths.feederWeightDef) {
    return failCast(state, events, slotIndex, 'Для донной снасти привяжите кормушку или грузило в [I]!');
  }
  if (strengths.rigType === 'spin' && !strengths.hasReel) {
    return failCast(state, events, slotIndex, 'Для спиннинга нужна катушка — установите её в [I]!');
  }
  const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
  if (!baitDef) {
    const missMsg = strengths.rigType === 'spin'
      ? 'На спиннинге нет приманки! Выберите блесну/воблер/силикон в [I].'
      : 'На крючке нет наживки! Выберите наживку в [I].';
    return failCast(state, events, slotIndex, missMsg);
  }
  if (strengths.rigType === 'spin' && baitDef.category !== 'lure') {
    return failCast(state, events, slotIndex, 'На спиннинг ставят искусственную приманку (силикон, блесна, воблер) в [I]!');
  }
  if (strengths.rigType !== 'spin' && baitDef.category === 'lure') {
    return failCast(state, events, slotIndex, 'Блесна подходит только для спиннинга — поставьте наживку в [I]!');
  }

  events.push(...pruneExpiredInventory(state, catalogs.shop));
  if (baitDef.isOrganic) {
    if (countBaitQty(state, baitDef.id) <= 0) {
      return failCast(state, events, slotIndex, `Закончилась наживка «${baitDef.name}»!`);
    }
    consumeOneBait(state, baitDef.id);
  }

  const rangeWithLure =
    strengths.rigType === 'spin' && baitDef.castRangeMult
      ? Math.round(strengths.castRangeMeters * baitDef.castRangeMult * 10) / 10
      : strengths.castRangeMeters;
  const effectiveWind =
    strengths.rigType === 'float' && strengths.floatDef
      ? state.weather.windSpeedMps * (1 - strengths.floatDef.windStability * 0.78)
      : state.weather.windSpeedMps;

  const evalCast = evaluateCastTarget({
    targetX,
    targetY,
    baseRangeMeters: rangeWithLure,
    rigType: strengths.rigType,
    windSpeedMps: effectiveWind,
    waterSpanMeters: baked.waterSpanMeters,
  });
  let castX = evalCast.landX;
  let castY = evalCast.landY;

  const scatter = (1 - strengths.castAccuracy) * 0.14;
  if (scatter > 0.002) {
    castX = clamp(castX + rngRange(rng, -scatter, scatter), CAST_MIN_X, CAST_MAX_X);
    castY = clamp(castY + rngRange(rng, -scatter * 0.7, scatter * 0.7), CAST_MIN_Y, CAST_MAX_Y);
  }
  if (getNeedsDebuffs(state.player.hunger, state.player.energy, state.player.thirst).active) {
    castX = clamp(castX + rngRange(rng, -0.04, 0.04), CAST_MIN_X, CAST_MAX_X);
    castY = clamp(castY + rngRange(rng, -0.03, 0.03), CAST_MIN_Y, CAST_MAX_Y);
  }

  const wbCfg = state.waterbodyConfigs[baked.waterbodyId];
  if (!isWaterNormCastable(castX, castY, wbCfg)) {
    if (isWaterNormCastable(evalCast.landX, evalCast.landY, wbCfg)) {
      castX = evalCast.landX;
      castY = evalCast.landY;
    } else if (!evalCast.outOfRange && isWaterNormCastable(targetX, targetY, wbCfg)) {
      castX = clamp(targetX, CAST_MIN_X, CAST_MAX_X);
      castY = clamp(targetY, CAST_MIN_Y, CAST_MAX_Y);
    }
  }

  const sample = sampleBathymetry(baked, castX, castY);
  const echo = getBestEchoSounder(state, catalogs.shop);
  revealFogCircle(eco.fogMask, castX, castY, echo ? echo.revealRadiusNorm : 0.025);

  const lineOutMeters = waterNormToDistanceMeters(castX, castY, baked.waterSpanMeters);
  const effectiveHookDepth =
    strengths.rigType === 'feeder'
      ? sample.depthMeters
      : strengths.rigType === 'spin'
        ? Math.min(sample.depthMeters, baitDef.runningDepthMeters ?? 2.0)
        : Math.min(sample.depthMeters, slot.floatDepthMeters);

  let feederChumNote = '';
  if (strengths.rigType === 'feeder' && strengths.feederWeightDef?.isCage) {
    const mix = getSelectedGroundbait(state);
    if (mix && mix.portions > 0) {
      mix.portions -= 1;
      const remaining = Math.max(0, mix.portions);
      if (remaining <= 0) {
        state.preparedGroundbaits = state.preparedGroundbaits.filter((m) => m.id !== mix.id);
        state.selectedGroundbaitId = null;
      }
      eco.chumPatches.push({
        id: `chum_${eco.nextEntitySeq++}`,
        waterbodyId: baked.waterbodyId,
        groundbaitId: mix.baseItemId,
        x: castX,
        y: castY,
        radiusNorm: mix.radiusNorm * 0.72,
        createdAtHours: getCurrentSimHours(state),
        durationGameHours: Math.max(0.8, mix.durationGameHours * 0.45),
        baseBonus: mix.baseBonus * strengths.feederWeightDef.chumBonusMult,
        targetSpecies: [...mix.targetSpecies],
        flavorId: mix.flavorId,
        additiveBaitId: mix.additiveBaitId,
      });
      feederChumNote = remaining > 0 ? ` · кормушка с прикормом (ост. ${remaining})` : ' · последний прикорм в кормушке';
    }
  }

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

  state.player.energy = clamp(state.player.energy - 0.35, 0, 100);

  const rigTag = strengths.rigType === 'feeder' ? 'Донка' : strengths.rigType === 'spin' ? 'Спиннинг' : 'Поплавок';
  const shortNote = evalCast.outOfRange ? ` (предел ${evalCast.effectiveRangeMeters.toFixed(1)} м)` : '';
  const castMsg = `[Слот ${slotIndex + 1}] ${rigTag} ${lineOutMeters.toFixed(1)} м${shortNote}${feederChumNote} · гл. ${sample.depthMeters.toFixed(2)} м · ${sample.tactileLog}`;
  events.push({ kind: 'cast', message: castMsg, slotIndex });
  events.push({ kind: 'plop', message: '', slotIndex });

  if (strengths.rigType === 'float' && slot.floatDepthMeters > sample.depthMeters + 0.1) {
    const tip = `[Слот ${slotIndex + 1}] Поплавок лёг на воду — спуск (${slot.floatDepthMeters.toFixed(1)} м) больше глубины (${sample.depthMeters.toFixed(2)} м)!`;
    events.push({ kind: 'log', message: tip, slotIndex });
    pushEventFeed(state, tip);
  } else {
    pushEventFeed(state, castMsg);
  }

  return events;
}
