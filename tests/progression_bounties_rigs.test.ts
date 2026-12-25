import { describe, expect, it } from 'vitest';
import {
  applyServerBuyShopItem,
  applyServerFulfillBounty,
  applyServerRegisterCatch,
  applyServerSellAllFish,
  applyServerSmokeFish,
  computeServerFishPrice,
  createInitialServerEconomy,
} from '../server/economyLogic';
import { bakeBathymetry } from '../src/core/bathymetry';
import {
  findMatchingBountyForFish,
  fulfillBountyLocal,
  getGameWeekIndex,
  getWeeklyBounties,
} from '../src/core/bounties';
import {
  addInventoryItem,
  computeRigStrengths,
  craftGroundbaitMix,
  createInitialGameState,
  equipToSlot,
  evaluateKeepnetFishPrice,
  getFishSellPrice,
  setSlotFeederMount,
  setSlotRigMode,
} from '../src/core/inventory';
import { createRng } from '../src/core/rng';
import { castRig, stepFightPhysics } from '../src/core/simulation';
import type { HookedFish, KeepnetFish } from '../src/core/types';
import { loadGameData } from '../src/data/catalogs';

const { catalogs, waterbodies } = loadGameData();

describe('Progression, Trophy Pricing, Weekly Bounties, Modular Rigs & Blank Physics', () => {
  it('T-11: Non-linear fish pricing strongly rewards trophy rudd/roach/bleak while keeping small fish modest and matches server 1:1', () => {
    const mkFish = (speciesId: string, weightKg: number, smoked = false): KeepnetFish => {
      const sp = catalogs.speciesMap[speciesId]!;
      return {
        id: 1,
        speciesId,
        weightKg,
        lengthCm: 25,
        caughtDay: 1,
        caughtWaterbodyId: 'chiganak',
        isTrophy: weightKg >= sp.trophyWeightKg,
        usedAsLiveBait: false,
        smoked,
      };
    };

    const smallRudd = mkFish('rudd', 0.12);
    const keeperRudd = mkFish('rudd', 0.42);
    const trophyRudd = mkFish('rudd', 0.6);
    const trophyRoach = mkFish('roach', 0.6);
    const trophyBleak = mkFish('bleak', 0.08);
    const smokedTrophyRudd = mkFish('rudd', 0.6, true);

    const pSmall = getFishSellPrice(smallRudd, catalogs);
    const pKeeper = getFishSellPrice(keeperRudd, catalogs);
    const pTrophyRudd = getFishSellPrice(trophyRudd, catalogs);
    const pTrophyRoach = getFishSellPrice(trophyRoach, catalogs);
    const pTrophyBleak = getFishSellPrice(trophyBleak, catalogs);
    const pSmokedRudd = getFishSellPrice(smokedTrophyRudd, catalogs);

    expect(pSmall).toBeLessThan(20);
    expect(pKeeper).toBeGreaterThanOrEqual(80);
    expect(pTrophyRudd).toBeGreaterThanOrEqual(200);
    expect(pTrophyRoach).toBeGreaterThanOrEqual(200);
    expect(pTrophyBleak).toBeGreaterThanOrEqual(55);
    expect(pSmokedRudd).toBeGreaterThan(pTrophyRudd);
    expect(evaluateKeepnetFishPrice(keeperRudd, catalogs.speciesMap['rudd']).grade).toBe('keeper');
    expect(evaluateKeepnetFishPrice(trophyRudd, catalogs.speciesMap['rudd']).grade).toBe('trophy');

    // Exact client <-> server price parity across every sample
    for (const f of [smallRudd, keeperRudd, trophyRudd, trophyRoach, trophyBleak, smokedTrophyRudd]) {
      expect(computeServerFishPrice(f)).toBe(getFishSellPrice(f, catalogs));
    }
  });

  it('T-12: Hunter Cabin Weekly Bounties rotate every 7 days, enforce limits & fresh-only rule, pay +20% completion bonus, and skip bounty fish on mass sell', () => {
    const week1 = getWeeklyBounties(1);
    const week2 = getWeeklyBounties(8);
    expect(getGameWeekIndex(1)).toBe(1);
    expect(getGameWeekIndex(7)).toBe(1);
    expect(getGameWeekIndex(8)).toBe(2);
    expect(week1.length).toBe(5);
    expect(week1.map((o) => o.id)).not.toEqual(week2.map((o) => o.id));

    // Week 1 includes rudd >= 0.5kg and roach >= 0.35kg and pike >= 2.3kg
    const ruddOrder = week1.find((o) => o.speciesId === 'rudd');
    expect(ruddOrder).toBeDefined();
    expect(ruddOrder!.minWeightKg).toBe(0.5);

    // Server-authoritative cycle: register 1 trophy rudd + 1 small roach, sell-all skips bounty rudd, fulfill pays bounty
    const eco = createInitialServerEconomy();
    const regRudd = applyServerRegisterCatch(eco, { speciesId: 'rudd', weightKg: 0.62, caughtDay: 1, caughtWaterbodyId: 'chiganak' });
    const regSmall = applyServerRegisterCatch(eco, { speciesId: 'roach', weightKg: 0.12, caughtDay: 1, caughtWaterbodyId: 'chiganak' });
    expect(regRudd.ok && regSmall.ok).toBe(true);

    const sellRest = applyServerSellAllFish(eco, undefined, 1);
    expect(sellRest.ok).toBe(true);
    if (sellRest.ok) {
      expect(sellRest.count).toBe(1);
      expect(sellRest.skippedBountyCount).toBe(1);
    }
    expect(eco.keepnet.length).toBe(1);
    expect(eco.keepnet[0]!.speciesId).toBe('rudd');

    // Smoked fish cannot be delivered to bounty board
    eco.cabinUpgrades['cabin_smoker'] = true;
    const regSmoked = applyServerRegisterCatch(eco, { speciesId: 'rudd', weightKg: 0.65, caughtDay: 1, caughtWaterbodyId: 'chiganak' });
    expect(regSmoked.ok).toBe(true);
    if (regSmoked.ok) {
      applyServerSmokeFish(eco, regSmoked.fish.id);
      const smokedAttempt = applyServerFulfillBounty(eco, regSmoked.fish.id, ruddOrder!.id, 1);
      expect(smokedAttempt.ok).toBe(false);
      if (!smokedAttempt.ok) expect(smokedAttempt.error).toBe('BOUNTY_FRESH_ONLY');
    }

    // Deliver fresh rudd -> earns full bounty reward
    const deliverRes = applyServerFulfillBounty(eco, eco.keepnet[0]!.id, ruddOrder!.id, 1);
    expect(deliverRes.ok).toBe(true);
    if (deliverRes.ok) {
      expect(deliverRes.earned).toBe(ruddOrder!.rewardPerFish);
      expect(deliverRes.delivered).toBe(1);
    }

    // Complete a 1-fish Trophy-of-the-Week order -> triggers +20% completion bonus and blocks 2nd delivery
    const zanderOrder = week1.find((o) => o.maxCount === 1)!;
    const state = createInitialGameState(catalogs, waterbodies, 77);
    state.keepnet.push({
      id: 101, speciesId: zanderOrder.speciesId, weightKg: zanderOrder.minWeightKg + 0.3,
      lengthCm: 75, caughtDay: 1, caughtWaterbodyId: 'ostroluchka_2', isTrophy: true, usedAsLiveBait: false, smoked: false,
    });
    state.keepnet.push({
      id: 102, speciesId: zanderOrder.speciesId, weightKg: zanderOrder.minWeightKg + 0.4,
      lengthCm: 77, caughtDay: 1, caughtWaterbodyId: 'ostroluchka_2', isTrophy: true, usedAsLiveBait: false, smoked: false,
    });
    expect(findMatchingBountyForFish(state.keepnet[0]!, 1, state.bountyProgress)?.id).toBe(zanderOrder.id);

    const f1 = fulfillBountyLocal(state, 101, zanderOrder.id);
    expect(f1.ok).toBe(true);
    if (f1.ok) {
      expect(f1.completed).toBe(true);
      expect(f1.bonus).toBe(zanderOrder.completionBonus);
      expect(f1.earned).toBe(zanderOrder.rewardPerFish + zanderOrder.completionBonus);
    }
    const f2 = fulfillBountyLocal(state, 102, zanderOrder.id);
    expect(f2.ok).toBe(false);
    if (!f2.ok) expect(f2.reason).toBe('BOUNTY_LIMIT_REACHED');
  });

  it('T-13: Modular Rig Assembly — hybrid telescopic converts to feeder with sinker/cage, paternoster/method, feeder auto-chum, and clean spinning assembly', () => {
    const state = createInitialGameState(catalogs, waterbodies, 55);
    const baked = bakeBathymetry(waterbodies[0]!);
    const rng = createRng(55);

    // 1. Float rig requires a float
    equipToSlot(state, 0, 'floatInstanceId', null);
    const noFloatEvs = castRig(state, 0, 0.5, 0.65, baked, catalogs, rng);
    expect(state.rodStates[0].phase).toBe('idle');
    expect(noFloatEvs[0]?.message).toContain('поплавок');

    // 2. Convert hybrid rod to Feeder mode: blocked without feeder weight, works with cage + auto-delivers groundbait
    setSlotRigMode(state, 0, 'feeder');
    const noWeightEvs = castRig(state, 0, 0.5, 0.65, baked, catalogs, rng);
    expect(state.rodStates[0].phase).toBe('idle');
    expect(noWeightEvs[0]?.message).toContain('кормушку');

    const cage = addInventoryItem(state, 'feeder_weight', 'feeder_flat_70', 1);
    const alarm = addInventoryItem(state, 'bite_alarm', 'alarm_electronic_led', 1);
    const gum = addInventoryItem(state, 'feeder_gum', 'gum_pro_08', 1);
    equipToSlot(state, 0, 'feederWeightInstanceId', cage.instanceId);
    equipToSlot(state, 0, 'biteAlarmInstanceId', alarm.instanceId);
    equipToSlot(state, 0, 'feederGumInstanceId', gum.instanceId);
    setSlotFeederMount(state, 0, 'method');

    const mixRes = craftGroundbaitMix(
      state,
      { baseItemId: 'gb_breadcrumbs', additiveBaitId: null, flavorId: 'flavor_anise' },
      catalogs,
    );
    expect(mixRes.ok).toBe(true);

    const strengths = computeRigStrengths(state.rigSlots[0], state.inventory, catalogs.shop)!;
    expect(strengths.rigType).toBe('feeder');
    expect(strengths.feederMount).toBe('method');
    expect(strengths.biteAlarmDef?.soundStyle).toBe('electronic');
    expect(strengths.shockAbsorption).toBeGreaterThan(0.28);

    const beforeChum = state.ecosystems[baked.waterbodyId]!.chumPatches.length;
    castRig(state, 0, 0.5, 0.65, baked, catalogs, rng);
    expect(state.rodStates[0].phase).toBe('waiting');
    expect(state.ecosystems[baked.waterbodyId]!.chumPatches.length).toBe(beforeChum + 1);

    // 3. Spinning rig needs rod + reel + line + lure (no hook required!) and rejects organic bread
    const spinRod = addInventoryItem(state, 'rod', 'rod_spin_local_240', 1);
    const spinReel = addInventoryItem(state, 'reel', 'reel_spin_pro_3000', 1);
    const braid = addInventoryItem(state, 'line', 'line_braid_014', 1);
    addInventoryItem(state, 'bait', 'lure_minnow_110', 1);
    equipToSlot(state, 1, 'rodInstanceId', spinRod.instanceId);
    equipToSlot(state, 1, 'reelInstanceId', spinReel.instanceId);
    equipToSlot(state, 1, 'lineInstanceId', braid.instanceId);
    equipToSlot(state, 1, 'hookInstanceId', null);
    equipToSlot(state, 1, 'baitItemId', 'bread');

    castRig(state, 1, 0.5, 0.55, baked, catalogs, rng);
    expect(state.rodStates[1].phase).toBe('idle'); // bread rejected on spinning

    equipToSlot(state, 1, 'baitItemId', 'lure_minnow_110');
    castRig(state, 1, 0.5, 0.55, baked, catalogs, rng);
    expect(state.rodStates[1].phase).toBe('waiting');
  });

  it('T-14: Fight physics clearly differentiates stiff bamboo + Nevskaya vs telescopic/carbon rod + smooth spinning reel', () => {
    const mkHooked = (): HookedFish => ({
      speciesId: 'bream',
      weightKg: 1.8,
      lengthCm: 48,
      isTrophy: false,
      trackedFishId: null,
      nickname: 'Лещ',
      baitCategory: 'worm',
      baitItemId: 'worm',
      fightPower: 1.65,
      stamina: 14,
      maxStamina: 14,
      dashTimerSec: 5,
      dashStrength: 1.15,
      aggression: 0.7,
      overloadSec: 0,
      distanceMeters: 16,
      initialDistanceMeters: 16,
      headingX: 0.5,
      headingY: 0.5,
      embeddedGearFound: [],
    });

    const bambooFish = mkHooked();
    const volzhankaFish = mkHooked();
    let bambooPeakLine = 0;
    let volzhankaPeakLine = 0;

    for (let i = 0; i < 20; i++) {
      const rB = stepFightPhysics({
        hooked: bambooFish,
        rodMaxLoadKg: 3.5,
        reelDragMaxKg: 2.5,
        effectiveLineBreakKg: 2.4,
        dragLevel: 8,
        retrieveSpeedMps: 1.0,
        hasAntiBiteOff: false,
        reeling: true,
        pulling: false,
        dtSec: 0.1,
        rng: createRng(900 + i),
        shockAbsorption: 0.05,
        dragSmoothness: 0.56,
        lineStretch: 0.14,
      });
      const rV = stepFightPhysics({
        hooked: volzhankaFish,
        rodMaxLoadKg: 5.5,
        reelDragMaxKg: 2.5,
        effectiveLineBreakKg: 2.4,
        dragLevel: 8,
        retrieveSpeedMps: 1.0,
        hasAntiBiteOff: false,
        reeling: true,
        pulling: false,
        dtSec: 0.1,
        rng: createRng(900 + i),
        shockAbsorption: 0.32,
        dragSmoothness: 0.9,
        lineStretch: 0.14,
      });
      bambooPeakLine = Math.max(bambooPeakLine, rB.lineLoadRatio);
      volzhankaPeakLine = Math.max(volzhankaPeakLine, rV.lineLoadRatio);
    }

    // Telescopic/composite blank + smooth drag absorbs surge spikes and tires fish more effectively
    expect(volzhankaPeakLine).toBeLessThan(bambooPeakLine);
    expect(volzhankaFish.stamina).toBeLessThan(bambooFish.stamina);
  });

  it('T-15: Server economy allows purchasing all new modular categories (floats, feeders, alarms, feeder gum, new rods/lures)', () => {
    const eco = createInitialServerEconomy();
    eco.money = 10_000;
    expect(applyServerBuyShopItem(eco, 'float', 'float_glow_night').ok).toBe(true);
    expect(applyServerBuyShopItem(eco, 'feeder_weight', 'feeder_flat_70').ok).toBe(true);
    expect(applyServerBuyShopItem(eco, 'bite_alarm', 'alarm_electronic_led').ok).toBe(true);
    expect(applyServerBuyShopItem(eco, 'feeder_gum', 'gum_pro_08').ok).toBe(true);
    expect(applyServerBuyShopItem(eco, 'rod', 'rod_telescopic_400').ok).toBe(true);
    expect(applyServerBuyShopItem(eco, 'bait', 'lure_minnow_110').ok).toBe(true);
    expect(eco.inventory.some((i) => i.itemId === 'float_glow_night')).toBe(true);
    expect(eco.inventory.some((i) => i.itemId === 'alarm_electronic_led')).toBe(true);
  });
});
