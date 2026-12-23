/**
 * Pure deterministic groundbait assembly (mixing), preview, selection, and disposal logic.
 * Data-driven from shop.groundbaits, shop.baits, shop.groundbaitFlavors, and species catalog.
 */
import { getBaitMultiplier } from '../ecologyModifiers';
import { clamp, makeId } from '../rng';
import type {
  GameCatalogs,
  GameState,
  GroundbaitFlavorDef,
  PreparedGroundbait,
} from '../types';
import { findBaitDef } from './catalogLookup';
import { consumeOneBait, countBaitQty } from './storageOps';

export const GROUNDBAIT_PORTIONS_PER_MIX = 5;
export const GROUNDBAIT_ADDITIVE_BAIT_COST = 3;

export interface GroundbaitPreview {
  readonly name: string;
  readonly baseItemId: string;
  readonly additiveBaitId: string | null;
  readonly flavorId: string | null;
  readonly radiusNorm: number;
  readonly durationGameHours: number;
  readonly baseBonus: number;
  readonly targetSpecies: string[];
}

export type CraftGroundbaitResult =
  | { readonly ok: true; readonly mix: PreparedGroundbait; readonly message: string }
  | {
      readonly ok: false;
      readonly reason: 'BASE_NOT_FOUND' | 'NO_BASE_IN_BACKPACK' | 'INVALID_BAIT' | 'NOT_ENOUGH_BAIT' | 'INVALID_FLAVOR';
      readonly message: string;
    };

function shortLabel(raw: string): string {
  const idx = raw.indexOf('(');
  return idx > 0 ? raw.slice(0, idx).trim() : raw.trim();
}

export function findGroundbaitFlavor(
  catalogs: GameCatalogs,
  flavorId: string | null,
): GroundbaitFlavorDef | null {
  if (!flavorId) return null;
  return (catalogs.shop.groundbaitFlavors ?? []).find((f) => f.id === flavorId) ?? null;
}

export function previewGroundbaitMix(
  baseItemId: string,
  additiveBaitId: string | null,
  flavorId: string | null,
  catalogs: GameCatalogs,
): GroundbaitPreview | null {
  const baseDef = catalogs.shop.groundbaits.find((g) => g.id === baseItemId);
  if (!baseDef) return null;

  const baitDef = additiveBaitId ? findBaitDef(catalogs.shop, additiveBaitId) : null;
  const validBait = baitDef && baitDef.isOrganic ? baitDef : null;
  const flavorDef = findGroundbaitFlavor(catalogs, flavorId);

  const speciesSet = new Set<string>(baseDef.targetSpecies);
  if (validBait) {
    for (const sp of catalogs.species) {
      if (getBaitMultiplier(sp, validBait) >= 0.75) {
        speciesSet.add(sp.id);
      }
    }
  }
  if (flavorDef) {
    for (const spId of flavorDef.targetSpecies) {
      speciesSet.add(spId);
    }
  }

  const baseBonus = Math.round(
    clamp(
      baseDef.baseBonus + (validBait ? 0.16 : 0) + (flavorDef ? flavorDef.bonusAdd : 0),
      0.2,
      1.35,
    ) * 100,
  ) / 100;

  const radiusNorm = Math.round(
    clamp(
      baseDef.radiusNorm + (validBait ? 0.008 : 0) + (flavorDef ? flavorDef.radiusAdd : 0),
      0.04,
      0.13,
    ) * 1000,
  ) / 1000;

  const durationGameHours = Math.round(
    clamp(
      baseDef.durationGameHours + (validBait ? 0.5 : 0) + (flavorDef ? flavorDef.durationAddHours : 0),
      1.5,
      8.0,
    ) * 100,
  ) / 100;

  const nameParts = [shortLabel(baseDef.name)];
  if (validBait) nameParts.push(shortLabel(validBait.name));
  const title = flavorDef ? `${nameParts.join(' + ')} (${flavorDef.name})` : nameParts.join(' + ');

  return {
    name: title,
    baseItemId: baseDef.id,
    additiveBaitId: validBait ? validBait.id : null,
    flavorId: flavorDef ? flavorDef.id : null,
    radiusNorm,
    durationGameHours,
    baseBonus,
    targetSpecies: Array.from(speciesSet),
  };
}

export function getSelectedGroundbait(state: GameState): PreparedGroundbait | null {
  if (!state.selectedGroundbaitId) return null;
  return (
    state.preparedGroundbaits.find(
      (m) => m.id === state.selectedGroundbaitId && m.portions > 0,
    ) ?? null
  );
}

export function selectGroundbait(
  state: GameState,
  mixId: string | null,
): { ok: true; mix: PreparedGroundbait | null } | { ok: false; reason: 'NOT_FOUND' } {
  if (mixId === null) {
    state.selectedGroundbaitId = null;
    return { ok: true, mix: null };
  }
  const found = state.preparedGroundbaits.find((m) => m.id === mixId && m.portions > 0);
  if (!found) return { ok: false, reason: 'NOT_FOUND' };
  state.selectedGroundbaitId = found.id;
  return { ok: true, mix: found };
}

export function discardPreparedGroundbait(state: GameState, mixId: string): boolean {
  const before = state.preparedGroundbaits.length;
  state.preparedGroundbaits = state.preparedGroundbaits.filter((m) => m.id !== mixId);
  if (state.selectedGroundbaitId === mixId) {
    state.selectedGroundbaitId = null;
  }
  return state.preparedGroundbaits.length < before;
}

export function craftGroundbaitMix(
  state: GameState,
  params: {
    readonly baseItemId: string;
    readonly additiveBaitId: string | null;
    readonly flavorId: string | null;
  },
  catalogs: GameCatalogs,
): CraftGroundbaitResult {
  const baseDef = catalogs.shop.groundbaits.find((g) => g.id === params.baseItemId);
  if (!baseDef) {
    return { ok: false, reason: 'BASE_NOT_FOUND', message: 'Основа прикормки не найдена.' };
  }

  const baseInv = state.inventory.find(
    (i) =>
      i.category === 'groundbait' &&
      i.itemId === params.baseItemId &&
      i.storedIn === 'backpack' &&
      i.quantity > 0,
  );
  if (!baseInv) {
    return {
      ok: false,
      reason: 'NO_BASE_IN_BACKPACK',
      message: 'В рюкзаке нет выбранной основы прикормки. Купите её в магазине.',
    };
  }

  if (params.additiveBaitId) {
    const baitDef = findBaitDef(catalogs.shop, params.additiveBaitId);
    if (!baitDef || !baitDef.isOrganic) {
      return {
        ok: false,
        reason: 'INVALID_BAIT',
        message: 'В прикормку можно добавлять только натуральную наживку.',
      };
    }
    if (countBaitQty(state, params.additiveBaitId) < GROUNDBAIT_ADDITIVE_BAIT_COST) {
      return {
        ok: false,
        reason: 'NOT_ENOUGH_BAIT',
        message: `Нужно минимум ${GROUNDBAIT_ADDITIVE_BAIT_COST} шт. «${baitDef.name}» для замеса.`,
      };
    }
  }

  if (params.flavorId && !findGroundbaitFlavor(catalogs, params.flavorId)) {
    return { ok: false, reason: 'INVALID_FLAVOR', message: 'Неизвестный ароматизатор.' };
  }

  const preview = previewGroundbaitMix(
    params.baseItemId,
    params.additiveBaitId,
    params.flavorId,
    catalogs,
  );
  if (!preview) {
    return { ok: false, reason: 'BASE_NOT_FOUND', message: 'Не удалось собрать рецепт прикормки.' };
  }

  // Consume 1 base groundbait packet
  baseInv.quantity -= 1;
  if (baseInv.quantity <= 0) {
    state.inventory = state.inventory.filter((i) => i.instanceId !== baseInv.instanceId);
  }

  // Consume additive bait portions if selected
  if (preview.additiveBaitId) {
    for (let i = 0; i < GROUNDBAIT_ADDITIVE_BAIT_COST; i++) {
      consumeOneBait(state, preview.additiveBaitId);
    }
  }

  // Stack onto identical existing prepared mix or create new entry
  const existing = state.preparedGroundbaits.find(
    (m) =>
      m.baseItemId === preview.baseItemId &&
      m.additiveBaitId === preview.additiveBaitId &&
      m.flavorId === preview.flavorId &&
      m.portions > 0,
  );

  let mix: PreparedGroundbait;
  if (existing) {
    existing.portions += GROUNDBAIT_PORTIONS_PER_MIX;
    mix = existing;
  } else {
    mix = {
      id: makeId('gb_mix', state.player.nextItemSeq++),
      ...preview,
      portions: GROUNDBAIT_PORTIONS_PER_MIX,
    };
    state.preparedGroundbaits.push(mix);
  }

  state.selectedGroundbaitId = mix.id;
  return {
    ok: true,
    mix,
    message: `Собрана прикормка «${mix.name}» (+${GROUNDBAIT_PORTIONS_PER_MIX} ш., всего ${mix.portions} ш.) и выбрана для заброса!`,
  };
}
