/**
 * Snag release mechanics (twitch, lure retriever +55%, weakest-link break) and bottom drag probing.
 */
import { revealFogLine, sampleBathymetry } from '../bathymetry';
import { computeSnagProbability } from '../ecology';
import {
  computeRigStrengths,
  findHookOrToolDef,
  getBestEchoSounder,
  getInventoryItem,
  hasPermanentItem,
} from '../inventory';
import { clamp, type RngFn } from '../rng';
import type { BakedBathymetry, GameCatalogs, GameEvent, GameState } from '../types';
import { waterNormToDistanceMeters } from './castGeometry';
import { pushEventFeed, retrieveToIdle } from './casting';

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
    if (rng() < 0.42) {
      rs.phase = 'waiting';
      rs.snag = null;
      const msg = `[Слот ${slotIndex + 1}] Отстрел сработал — крючок освобождён!`;
      events.push({ kind: 'snag_freed', message: msg, slotIndex });
      pushEventFeed(state, msg);
      return events;
    }
    if (rs.snag.twitchAttempts >= rs.snag.maxTwitchAttempts) {
      return attemptSnagAction(state, slotIndex, 'break', baked, catalogs, rng);
    }
    const msg = `[Слот ${slotIndex + 1}] Зацеп держится (попытка ${rs.snag.twitchAttempts}/${rs.snag.maxTwitchAttempts}).`;
    events.push({ kind: 'snagged', message: msg, slotIndex });
    pushEventFeed(state, msg);
    return events;
  }

  if (action === 'retriever') {
    if (!hasPermanentItem(state, 'tool_lure_retriever')) {
      events.push({ kind: 'log', message: 'Отцеп не куплен! Загляните в магазин «У Михалыча».', slotIndex });
      return events;
    }
    if (rng() < 0.85) {
      retrieveToIdle(state, slotIndex);
      const msg = `[Слот ${slotIndex + 1}] Отцеп спас снасть и приманку!`;
      events.push({ kind: 'snag_freed', message: msg, slotIndex });
      pushEventFeed(state, msg);
      return events;
    }
    return attemptSnagAction(state, slotIndex, 'break', baked, catalogs, rng);
  }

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
  pushEventFeed(state, msg);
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
      rs.snag = { snagId: sample.nearSnag.id, twitchAttempts: 0, maxTwitchAttempts: 3 };
      const msg = `[Слот ${slotIndex + 1}] При подтяжке ЗАЦЕП за корягу!`;
      events.push({ kind: 'snagged', message: msg, slotIndex });
      pushEventFeed(state, msg);
      return events;
    }
  }

  rs.castX = nextX;
  rs.castY = nextY;
  rs.waterDepthAtCast = sample.depthMeters;
  if (strengths?.rigType !== 'float') rs.effectiveHookDepth = sample.depthMeters;
  rs.lineOutMeters = waterNormToDistanceMeters(nextX, nextY, baked.waterSpanMeters);

  if (nextY >= 0.9 || rs.lineOutMeters <= 2.6) {
    retrieveToIdle(state, slotIndex);
    const msg = `[Слот ${slotIndex + 1}] Снасть вымотана на берег.`;
    events.push({ kind: 'log', message: msg, slotIndex });
    pushEventFeed(state, msg);
  } else {
    const msg = `[Слот ${slotIndex + 1}] Подтяжка (${sample.depthMeters.toFixed(2)} м): ${sample.tactileLog}`;
    events.push({ kind: 'log', message: msg, slotIndex });
    pushEventFeed(state, msg);
  }
  return events;
}
