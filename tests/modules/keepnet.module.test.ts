import { describe, expect, it } from 'vitest';
import { getWeeklyBounties } from '../../src/core/bounties';
import { getFishSellPrice } from '../../src/core/inventory';
import { loadGameData } from '../../src/data/catalogs';
import {
  buildPresetState,
  findLabPreset,
  GameStateBuilder,
  LocalEconomyService,
} from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;

describe('Module: Keepnet (sell, bounty skip, live bait, smoke, release)', () => {
  it('sells a single fish for exact getFishSellPrice and rejects unknown fishId', async () => {
    const state = buildPresetState(findLabPreset('full_keepnet')!, data);
    const economy = new LocalEconomyService({ catalogs });
    const target = state.keepnet[0]!;
    const expectedPrice = getFishSellPrice(target, catalogs);
    const moneyBefore = state.player.money;

    const res = await economy.sellFish(state, target.id);
    expect(res).toEqual({ ok: true, earned: expectedPrice });
    expect(state.player.money).toBe(moneyBefore + expectedPrice);
    expect(state.keepnet.some((f) => f.id === target.id)).toBe(false);

    const missing = await economy.sellFish(state, 999999);
    expect(missing).toEqual({ ok: false, reason: 'FISH_NOT_FOUND' });
  });

  it('sellAll with skipBountyMatches keeps fish matching an active weekly bounty', async () => {
    const day = 1;
    const bounty = getWeeklyBounties(day)[0]!;
    const state = GameStateBuilder.create(data)
      .time(day, 8)
      .clearKeepnet()
      .keepnetFish({ speciesId: bounty.speciesId, weightKg: bounty.minWeightKg + 0.25 })
      .keepnetFish({ speciesId: 'pike', weightKg: 2.0 })
      .build();
    const economy = new LocalEconomyService({ catalogs });

    const res = await economy.sellAllFish(state, { skipBountyMatches: true });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.skippedBountyCount).toBe(1);
      expect(res.count).toBe(1);
    }
    expect(state.keepnet.length).toBe(1);
    expect(state.keepnet[0]?.speciesId).toBe(bounty.speciesId);
  });

  it('converts small eligible fish to live bait and rejects large predator', async () => {
    const state = buildPresetState(findLabPreset('full_keepnet')!, data);
    const economy = new LocalEconomyService({ catalogs });
    const gudgeon = state.keepnet.find((f) => f.speciesId === 'gudgeon')!;
    const pike = state.keepnet.find((f) => f.speciesId === 'pike')!;

    const ok = await economy.convertToLiveBait(state, gudgeon.id);
    expect(ok.ok).toBe(true);
    expect(state.keepnet.some((f) => f.id === gudgeon.id)).toBe(false);

    const bad = await economy.convertToLiveBait(state, pike.id);
    expect(bad.ok).toBe(false);
    expect(state.keepnet.some((f) => f.id === pike.id)).toBe(true);
  });

  it('requires cabin_smoker to smoke fish and boosts price by ~35%', async () => {
    const noSmoker = buildPresetState(findLabPreset('full_keepnet')!, data);
    const economy = new LocalEconomyService({ catalogs });
    const bream = noSmoker.keepnet.find((f) => f.speciesId === 'bream')!;
    const freshPrice = getFishSellPrice(bream, catalogs);

    const denied = await economy.smokeFish(noSmoker, bream.id);
    expect(denied).toEqual({ ok: false, reason: 'SMOKER_REQUIRED' });

    noSmoker.cabinUpgrades['cabin_smoker'] = true;
    const smoked = await economy.smokeFish(noSmoker, bream.id);
    expect(smoked).toEqual({ ok: true });

    const smokedPrice = getFishSellPrice(bream, catalogs);
    const ratio = smokedPrice / freshPrice;
    expect(ratio).toBeGreaterThanOrEqual(1.3);
    expect(ratio).toBeLessThanOrEqual(1.4);
  });

  it('releases fish from keepnet cleanly', async () => {
    const state = buildPresetState(findLabPreset('full_keepnet')!, data);
    const economy = new LocalEconomyService({ catalogs });
    const target = state.keepnet.find((f) => f.speciesId === 'roach')!;
    const before = state.keepnet.length;

    const res = await economy.releaseFish(state, target.id);
    expect(res).toEqual({ ok: true });
    expect(state.keepnet.length).toBe(before - 1);
  });
});
