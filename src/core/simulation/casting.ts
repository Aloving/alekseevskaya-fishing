/**
 * Casting, groundbait throwing, idle retrieval, and shared feed/clock helpers.
 */
import { revealFogCircle, sampleBathymetry } from '../bathymetry';
import { getNeedsDebuffs } from '../camping';
import {
  computeRigStrengths,
  consumeOneBait,
  countBaitQty,
  findBaitDef,
  getBestEchoSounder,
} from '../inventory';
import { clamp, rngRange, type RngFn } from '../rng';
import type { BakedBathymetry, GameCatalogs, GameEvent, GameState } from '../types';

export function pushEventFeed(state: GameState, msg: string): void {
  if (!msg) return;
  state.eventFeed.unshift(msg);
  if (state.eventFeed.length > 40) state.eventFeed.length = 40;
}

export function getCurrentSimHours(state: GameState): number {
  return (state.player.simDay - 1) * 24 + state.player.simHour;
}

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
  const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
  if (!baitDef) {
    events.push({ kind: 'log', message: 'На крючке нет наживки! Выберите наживку в [I].', slotIndex });
    return events;
  }

  if (baitDef.isOrganic) {
    if (countBaitQty(state, baitDef.id) <= 0) {
      events.push({ kind: 'log', message: `Закончилась наживка «${baitDef.name}»!`, slotIndex });
      return events;
    }
    consumeOneBait(state, baitDef.id);
  }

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

  if (getNeedsDebuffs(state.player.hunger, state.player.energy).active) {
    castX = clamp(castX + rngRange(rng, -0.04, 0.04), 0.04, 0.96);
    castY = clamp(castY + rngRange(rng, -0.03, 0.03), 0.08, 0.88);
  }

  const sample = sampleBathymetry(baked, castX, castY);
  const echo = getBestEchoSounder(state, catalogs.shop);
  revealFogCircle(eco.fogMask, castX, castY, echo ? echo.revealRadiusNorm : 0.025);

  const lineOutMeters = Math.max(3, Math.round(Math.hypot((castX - 0.5) * 42, (0.98 - castY) * 46) * 10) / 10);
  const effectiveHookDepth =
    strengths.rigType === 'feeder' ? sample.depthMeters : Math.min(sample.depthMeters, slot.floatDepthMeters);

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

  const castMsg = `[Слот ${slotIndex + 1}] Заброс ${lineOutMeters.toFixed(1)} м · гл. ${sample.depthMeters.toFixed(2)} м · ${sample.tactileLog}`;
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
  pushEventFeed(state, msg);
  return { ok: true, message: msg };
}
