/**
 * Groundbait / chum ball throwing helpers (Single Responsibility).
 */
import { getSelectedGroundbait } from '../inventory';
import { clamp } from '../rng';
import type { GameCatalogs, GameState } from '../types';

export function pushEventFeed(state: GameState, msg: string): void {
  if (!msg) return;
  state.eventFeed.unshift(msg);
  if (state.eventFeed.length > 40) state.eventFeed.length = 40;
}

export function getCurrentSimHours(state: GameState): number {
  return (state.player.simDay - 1) * 24 + state.player.simHour;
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

export type ThrowSelectedChumResult =
  | {
      readonly ok: true;
      readonly message: string;
      readonly remainingPortions: number;
      readonly mixName: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'NO_WATERBODY' | 'NOT_SELECTED';
      readonly message: string;
    };

export function throwSelectedGroundbait(
  state: GameState,
  targetX: number,
  targetY: number,
  waterbodyId: string,
): ThrowSelectedChumResult {
  const eco = state.ecosystems[waterbodyId];
  if (!eco) {
    return {
      ok: false,
      reason: 'NO_WATERBODY',
      message: 'Прикормку можно бросать только на водоёме.',
    };
  }

  const mix = getSelectedGroundbait(state);
  if (!mix) {
    state.selectedGroundbaitId = null;
    const hasAnyPrepared = state.preparedGroundbaits.some((m) => m.portions > 0);
    const message = hasAnyPrepared
      ? 'Прикормка не выбрана! Выберите собранную прикормку в рюкзаке [I].'
      : 'Прикормка не выбрана! Соберите и выберите прикормку в рюкзаке [I].';
    pushEventFeed(state, message);
    return { ok: false, reason: 'NOT_SELECTED', message };
  }

  mix.portions -= 1;
  const remainingPortions = Math.max(0, mix.portions);
  if (remainingPortions <= 0) {
    state.preparedGroundbaits = state.preparedGroundbaits.filter((m) => m.id !== mix.id);
    state.selectedGroundbaitId = null;
  }

  eco.chumPatches.push({
    id: `chum_${eco.nextEntitySeq++}`,
    waterbodyId,
    groundbaitId: mix.baseItemId,
    x: clamp(targetX, 0.05, 0.95),
    y: clamp(targetY, 0.1, 0.88),
    radiusNorm: mix.radiusNorm,
    createdAtHours: getCurrentSimHours(state),
    durationGameHours: mix.durationGameHours,
    baseBonus: mix.baseBonus,
    targetSpecies: [...mix.targetSpecies],
    flavorId: mix.flavorId,
    additiveBaitId: mix.additiveBaitId,
  });

  const msg =
    remainingPortions > 0
      ? `Заброшен шар «${mix.name}»! Осталось ${remainingPortions} ш. (~${mix.durationGameHours} ч).`
      : `Заброшен последний шар «${mix.name}»! Соберите новую прикормку в рюкзаке [I].`;
  pushEventFeed(state, msg);
  return { ok: true, message: msg, remainingPortions, mixName: mix.name };
}
