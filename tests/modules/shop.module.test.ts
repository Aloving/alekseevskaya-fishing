import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data/catalogs';
import {
  buildPresetState,
  findLabPreset,
  GameStateBuilder,
  listCatalogItems,
  LocalEconomyService,
} from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;

describe('Module: Shop & Daily Starter Kit (LocalEconomyService)', () => {
  it('buys every priced catalog item once and deducts exact sum of prices', async () => {
    const startingMoney = 1_000_000;
    const state = GameStateBuilder.create(data).clearInventory().money(startingMoney).build();
    const economy = new LocalEconomyService({ catalogs });

    const priced = listCatalogItems(catalogs).filter((i) => i.price > 0);
    let expectedSpent = 0;

    for (const ref of priced) {
      const res = await economy.buyShopItem(state, ref.category, ref.itemId);
      expect(res.ok, `${ref.category}:${ref.itemId}`).toBe(true);
      if (res.ok) {
        expect(res.spent).toBe(ref.price);
        expectedSpent += res.spent;
      }
    }

    expect(state.player.money).toBe(startingMoney - expectedSpent);
  });

  it('rejects duplicate purchase of a permanent camp tool with ALREADY_OWNED', async () => {
    const state = GameStateBuilder.create(data).money(10_000).build();
    const economy = new LocalEconomyService({ catalogs });

    const first = await economy.buyShopItem(state, 'camp', 'camp_tent_basic');
    expect(first.ok).toBe(true);
    const moneyAfterFirst = state.player.money;

    const second = await economy.buyShopItem(state, 'camp', 'camp_tent_basic');
    expect(second).toEqual({ ok: false, reason: 'ALREADY_OWNED' });
    expect(state.player.money).toBe(moneyAfterFirst);
  });

  it('rejects purchase on broke preset with NOT_ENOUGH_MONEY and keeps inventory unchanged', async () => {
    const state = buildPresetState(findLabPreset('broke')!, data);
    const invBefore = JSON.stringify(state.inventory);
    const economy = new LocalEconomyService({ catalogs });

    const res = await economy.buyShopItem(state, 'rod', 'rod_carp_heavy_390');
    expect(res).toEqual({ ok: false, reason: 'NOT_ENOUGH_MONEY' });
    expect(state.player.money).toBe(0);
    expect(JSON.stringify(state.inventory)).toBe(invBefore);
  });

  it('enforces daily starter kit cooldown within the same simDay and resets next day', async () => {
    const state = buildPresetState(findLabPreset('kit_available')!, data);
    const economy = new LocalEconomyService({ catalogs });

    const first = await economy.claimDailyKit(state, 'float');
    expect(first.ok).toBe(true);

    const second = await economy.claimDailyKit(state, 'feeder');
    expect(second).toEqual({ ok: false, reason: 'COOLDOWN_ACTIVE' });

    state.player.simDay += 1;
    const nextDay = await economy.claimDailyKit(state, 'feeder');
    expect(nextDay.ok).toBe(true);
  });
});
