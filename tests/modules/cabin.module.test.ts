import { describe, expect, it } from 'vitest';
import { eatFood, sleep } from '../../src/core/camping';
import { createRng } from '../../src/core/rng';
import { loadGameData } from '../../src/data/catalogs';
import {
  buildPresetState,
  findLabPreset,
  GameStateBuilder,
  LocalEconomyService,
} from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;

describe('Module: Hunter Cabin, Sleep & Food', () => {
  it('buys all purchasable cabin upgrades and rejects repeats with ALREADY_OWNED', async () => {
    const state = GameStateBuilder.create(data).atNode('home_cabin').money(50_000).build();
    const economy = new LocalEconomyService({ catalogs });

    for (const u of catalogs.shop.cabinUpgrades) {
      if (u.ownedByDefault) continue;
      const buy = await economy.buyCabinUpgrade(state, u.id);
      expect(buy.ok, u.id).toBe(true);
      expect(state.cabinUpgrades[u.id]).toBe(true);

      const repeat = await economy.buyCabinUpgrade(state, u.id);
      expect(repeat).toEqual({ ok: false, reason: 'ALREADY_OWNED' });
    }
  });

  it('restores energy to 100% in cabin vs <= 75% in tent after 6h sleep', () => {
    const cabinState = buildPresetState(findLabPreset('hungry_tired')!, data);
    cabinState.player.currentNodeId = 'home_cabin';
    const rCabin = sleep(cabinState, 6, 'cabin', catalogs, createRng(11));
    expect(rCabin.ok).toBe(true);
    expect(cabinState.player.energy).toBe(100);

    const tentState = GameStateBuilder.create(data)
      .needs({ energy: 20, hunger: 50, thirst: 50 })
      .item('camp', 'camp_tent_basic', 1)
      .build();
    const rTent = sleep(tentState, 6, 'tent', catalogs, createRng(11));
    expect(rTent.ok).toBe(true);
    expect(tentState.player.energy).toBeLessThanOrEqual(75);
  });

  it('eating food raises hunger on hungry_tired preset', () => {
    const state = buildPresetState(findLabPreset('hungry_tired')!, data);
    const before = state.player.hunger;
    const res = eatFood(state, 'food_bread_tea', catalogs.shop);
    expect(res.ok).toBe(true);
    expect(state.player.hunger).toBeGreaterThan(before);
  });
});
