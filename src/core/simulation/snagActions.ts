/**
 * Snag release mechanics (twitch -> free or dislodge sunken boot/tire, retriever, weakest-link break)
 * and bottom drag probing with probabilistic snag, shoreline-root, and sunken junk checks.
 */
import { revealFogLine, sampleBathymetry } from '../bathymetry';
import {
  computeRigStrengths,
  findBaitDef,
  findHookOrToolDef,
  getBestEchoSounder,
  getInventoryItem,
  hasPermanentItem,
} from '../inventory';
import { clamp, type RngFn } from '../rng';
import type { BakedBathymetry, GameCatalogs, GameEvent, GameState } from '../types';
import { waterNormToDistanceMeters } from './castGeometry';
import { pushEventFeed, retrieveToIdle } from './casting';
import {
  computeJunkHookChance,
  createHookedJunk,
  getJunkDisplayName,
  pickSunkenJunkKind,
} from './junkLogic';
import { evaluatePassSnagHazard } from './snagHazard';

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
    if (rng() < 0.44) {
      const sample = sampleBathymetry(baked, rs.castX, rs.castY);
      const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
      const junkChance = computeJunkHookChance(
        sample,
        rs.effectiveHookDepth,
        strengths?.rigType ?? 'feeder',
        'snag_release',
      );
      if (rng() < junkChance) {
        const kind = pickSunkenJunkKind(sample, rng);
        const dist = Math.max(5, rs.lineOutMeters);
        rs.phase = 'fighting';
        rs.snag = null;
        rs.hooked = createHookedJunk({ kind, distanceMeters: dist, castX: rs.castX, castY: rs.castY, rng });
        const msg = `[Слот ${slotIndex + 1}] Зацеп пошёл со дна! Кажется, тянется ${getJunkDisplayName(kind).toLowerCase()} — тяните [G] или [X] чтобы отцепить.`;
        events.push({ kind: 'hooked', message: msg, slotIndex });
        pushEventFeed(state, msg);
        return events;
      }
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
      events.push({ kind: 'log', message: 'Отцеп не куплен! Загляните в магазин «Клёвый».', slotIndex });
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
  const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
  const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
  const nextHookDepth =
    strengths?.rigType === 'float'
      ? Math.min(sample.depthMeters, rs.effectiveHookDepth)
      : strengths?.rigType === 'spin'
        ? Math.min(sample.depthMeters, baitDef?.runningDepthMeters ?? 2.0)
        : sample.depthMeters;

  if (strengths) {
    const hazard = evaluatePassSnagHazard({
      sample,
      hookDepthMeters: nextHookDepth,
      strengths,
      hookDef,
      baitDef,
      stepScale: 0.48,
    });
    if (hazard.probability > 0 && rng() < hazard.probability) {
      rs.castX = nextX;
      rs.castY = nextY;
      rs.waterDepthAtCast = sample.depthMeters;
      rs.effectiveHookDepth = nextHookDepth;
      rs.phase = 'snagged';
      rs.snag = {
        snagId: hazard.snagId,
        source: hazard.source,
        label: hazard.label,
        twitchAttempts: 0,
        maxTwitchAttempts: 3,
      };
      const msg =
        hazard.source === 'shore'
          ? `[Слот ${slotIndex + 1}] ЗАЦЕП у берега (${hazard.label.toLowerCase()})! Жмите «Отстрел» [Space] или «Отцеп»!`
          : `[Слот ${slotIndex + 1}] При проводке ЗАЦЕП (${hazard.label.toLowerCase()})! Жмите «Отстрел» [Space] или «Отцеп»!`;
      events.push({ kind: 'snagged', message: msg, slotIndex });
      pushEventFeed(state, msg);
      return events;
    }

    const junkChance = computeJunkHookChance(sample, nextHookDepth, strengths.rigType, 'drag');
    if (junkChance > 0 && rng() < junkChance) {
      const kind = pickSunkenJunkKind(sample, rng);
      const dist = waterNormToDistanceMeters(nextX, nextY, baked.waterSpanMeters);
      rs.castX = nextX;
      rs.castY = nextY;
      rs.waterDepthAtCast = sample.depthMeters;
      rs.effectiveHookDepth = nextHookDepth;
      rs.lineOutMeters = dist;
      rs.phase = 'fighting';
      rs.hooked = createHookedJunk({ kind, distanceMeters: dist, castX: nextX, castY: nextY, rng });
      const msg =
        kind === 'old_tire'
          ? `[Слот ${slotIndex + 1}] Глухая тяжесть на дне — похоже, зацепилась старая покрышка! Тяните [G] осторожно или отцепите [X].`
          : `[Слот ${slotIndex + 1}] Что-то тяжёлое и неживое пошло со дна... Тяните [G] чтобы посмотреть!`;
      events.push({ kind: 'hooked', message: msg, slotIndex });
      pushEventFeed(state, msg);
      return events;
    }
  }

  rs.castX = nextX;
  rs.castY = nextY;
  rs.waterDepthAtCast = sample.depthMeters;
  rs.effectiveHookDepth = nextHookDepth;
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
