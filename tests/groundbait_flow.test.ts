import { describe, expect, it } from 'vitest';
import {
  countBaitQty,
  craftGroundbaitMix,
  createInitialGameState,
  discardPreparedGroundbait,
  getSelectedGroundbait,
  GROUNDBAIT_ADDITIVE_BAIT_COST,
  GROUNDBAIT_PORTIONS_PER_MIX,
  previewGroundbaitMix,
  selectGroundbait,
} from '../src/core/inventory';
import { throwSelectedGroundbait } from '../src/core/simulation';
import { loadGameData } from '../src/data/catalogs';
import { deserializeGameState, serializeGameState } from '../src/storage';

const { catalogs, waterbodies } = loadGameData();

describe('Groundbait Assembly, Selection & Spot-Targeted Throwing', () => {
  it('returns NOT_SELECTED with clear Russian notice when no groundbait is selected', () => {
    const state = createInitialGameState(catalogs, waterbodies, 101);
    expect(getSelectedGroundbait(state)).toBeNull();

    const res = throwSelectedGroundbait(state, 0.35, 0.45, 'buzuluk_bridge');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('NOT_SELECTED');
      expect(res.message).toContain('Прикормка не выбрана');
    }
    expect(state.ecosystems['buzuluk_bridge']?.chumPatches.length).toBe(0);
  });

  it('crafts a 5-ball groundbait mix from base + bait additive + flavor, consumes ingredients, and auto-selects it', () => {
    const state = createInitialGameState(catalogs, waterbodies, 102);
    const wormsBefore = countBaitQty(state, 'worm');
    const baseBefore = state.inventory.find((i) => i.itemId === 'gb_breadcrumbs')!.quantity;

    const preview = previewGroundbaitMix('gb_breadcrumbs', 'worm', 'flavor_garlic', catalogs);
    expect(preview).not.toBeNull();
    expect(preview!.baseBonus).toBeGreaterThan(0.35);
    expect(preview!.targetSpecies).toContain('bream');

    const crafted = craftGroundbaitMix(
      state,
      { baseItemId: 'gb_breadcrumbs', additiveBaitId: 'worm', flavorId: 'flavor_garlic' },
      catalogs,
    );
    expect(crafted.ok).toBe(true);
    if (!crafted.ok) return;

    expect(crafted.mix.portions).toBe(GROUNDBAIT_PORTIONS_PER_MIX);
    expect(state.selectedGroundbaitId).toBe(crafted.mix.id);
    expect(countBaitQty(state, 'worm')).toBe(wormsBefore - GROUNDBAIT_ADDITIVE_BAIT_COST);
    expect(state.inventory.find((i) => i.itemId === 'gb_breadcrumbs')!.quantity).toBe(baseBefore - 1);

    // Crafting identical recipe stacks portions instead of duplicating
    const crafted2 = craftGroundbaitMix(
      state,
      { baseItemId: 'gb_breadcrumbs', additiveBaitId: 'worm', flavorId: 'flavor_garlic' },
      catalogs,
    );
    expect(crafted2.ok).toBe(true);
    expect(state.preparedGroundbaits.length).toBe(1);
    expect(state.preparedGroundbaits[0]!.portions).toBe(GROUNDBAIT_PORTIONS_PER_MIX * 2);
  });

  it('throws selected groundbait at the exact chosen spot, decrements portions, and clears selection when empty', () => {
    const state = createInitialGameState(catalogs, waterbodies, 103);
    const crafted = craftGroundbaitMix(
      state,
      { baseItemId: 'gb_breadcrumbs', additiveBaitId: null, flavorId: 'flavor_anise' },
      catalogs,
    );
    expect(crafted.ok).toBe(true);
    if (!crafted.ok) return;

    const thrown = throwSelectedGroundbait(state, 0.28, 0.64, 'buzuluk_bridge');
    expect(thrown.ok).toBe(true);
    if (!thrown.ok) return;
    expect(thrown.remainingPortions).toBe(GROUNDBAIT_PORTIONS_PER_MIX - 1);

    const patches = state.ecosystems['buzuluk_bridge']!.chumPatches;
    expect(patches.length).toBe(1);
    expect(patches[0]!.x).toBeCloseTo(0.28, 5);
    expect(patches[0]!.y).toBeCloseTo(0.64, 5);
    expect(patches[0]!.baseBonus).toBe(crafted.mix.baseBonus);

    // Throw remaining 4 balls
    for (let i = 0; i < GROUNDBAIT_PORTIONS_PER_MIX - 1; i++) {
      const next = throwSelectedGroundbait(state, 0.4, 0.5, 'buzuluk_bridge');
      expect(next.ok).toBe(true);
    }

    expect(state.selectedGroundbaitId).toBeNull();
    expect(state.preparedGroundbaits.length).toBe(0);

    // Next throw reports NOT_SELECTED
    const afterEmpty = throwSelectedGroundbait(state, 0.4, 0.5, 'buzuluk_bridge');
    expect(afterEmpty.ok).toBe(false);
    if (!afterEmpty.ok) expect(afterEmpty.reason).toBe('NOT_SELECTED');
  });

  it('supports manual deselect/select, discard, and save/load roundtrip', () => {
    const state = createInitialGameState(catalogs, waterbodies, 104);
    const crafted = craftGroundbaitMix(
      state,
      { baseItemId: 'gb_breadcrumbs', additiveBaitId: 'bread', flavorId: null },
      catalogs,
    );
    expect(crafted.ok).toBe(true);
    if (!crafted.ok) return;

    selectGroundbait(state, null);
    expect(getSelectedGroundbait(state)).toBeNull();

    const reselect = selectGroundbait(state, crafted.mix.id);
    expect(reselect.ok).toBe(true);
    expect(getSelectedGroundbait(state)?.id).toBe(crafted.mix.id);

    const serialized = serializeGameState(state);
    const restored = deserializeGameState(serialized);
    expect(restored).not.toBeNull();
    expect(restored!.selectedGroundbaitId).toBe(crafted.mix.id);
    expect(restored!.preparedGroundbaits.length).toBe(1);

    discardPreparedGroundbait(state, crafted.mix.id);
    expect(state.preparedGroundbaits.length).toBe(0);
    expect(state.selectedGroundbaitId).toBeNull();
  });
});
