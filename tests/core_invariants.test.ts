import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  bakeBathymetry,
  exportWaterbodyJson,
  importWaterbodyJson,
  sampleBathymetry,
} from '../src/core/bathymetry';
import { buyShopItem, claimDailyStarterKit, createInitialGameState } from '../src/core/inventory';
import { eatFood, getNeedsDebuffs, sleep } from '../src/core/camping';
import {
  computePredatorFearMultiplier,
  computeSnagProbability,
  evaluateSpotSpeciesRates,
  getBaitMultiplier,
} from '../src/core/ecology';
import { createRng } from '../src/core/rng';
import {
  computeEffectiveCastRange,
  evaluateCastTarget,
  pickCandidateFishForSpecies,
  stepFightPhysics,
} from '../src/core/simulation';
import type { HookedFish, WaterbodyConfig, WeatherState } from '../src/core/types';
import { loadGameData } from '../src/data/catalogs';

const { catalogs, waterbodies } = loadGameData();

const calmWeather: WeatherState = {
  condition: 'clear',
  pressureMmHg: 755,
  pressureHistory: [755, 755, 755, 755, 755, 755, 755],
  pressureDelta6h: 0,
  windSpeedMps: 2.0,
  windDirDeg: 90,
  airTempC: 20,
  waterTempC: 17,
  hoursUntilShift: 4,
};

describe('Core Invariants (T-01..T-10)', () => {
  it('T-01: Weakest Link Breakage — snaps line/leader, protects rod', () => {
    const hooked: HookedFish = {
      speciesId: 'carp',
      weightKg: 11.5,
      lengthCm: 82,
      isTrophy: true,
      trackedFishId: null,
      nickname: 'Карп',
      baitCategory: 'boilie',
      baitItemId: 'boilie_sweet',
      fightPower: 14.0,
      stamina: 50,
      maxStamina: 50,
      dashTimerSec: 1.5,
      dashStrength: 1.4,
      aggression: 0.9,
      distanceMeters: 20,
      initialDistanceMeters: 20,
      headingX: 0.5,
      headingY: 0.5,
      embeddedGearFound: [],
    };
    const res = stepFightPhysics({
      hooked,
      rodMaxLoadKg: 10.5,
      reelDragMaxKg: 11.0,
      effectiveLineBreakKg: 2.1,
      dragLevel: 10,
      retrieveSpeedMps: 1.5,
      hasAntiBiteOff: false,
      reeling: true,
      pulling: true,
      dtSec: 0.25,
      rng: createRng(123),
    });
    expect(res.outcome).toBe('line_break');
    expect(res.lineLoadRatio).toBe(1);
    expect(res.rodLoadRatio).toBeLessThan(1);
  });

  it('T-02: Snag Above Structure — hook above snag top has strictly 0 probability', () => {
    const wb = waterbodies[1];
    expect(wb).toBeDefined();
    const snag = wb!.snags[0];
    expect(snag).toBeDefined();
    // Water depth 4.5m, snag height 1.0m => snag top at 3.5m. Hook at 2.0m is strictly above!
    const probAbove = computeSnagProbability(
      { ...snag!, heightAboveBottomMeters: 1.0 },
      4.5,
      2.0,
      'spin',
      null,
      0.01,
    );
    expect(probAbove).toBe(0);

    // Hook inside snag at 4.0m must have positive probability
    const probInside = computeSnagProbability(
      { ...snag!, heightAboveBottomMeters: 1.0 },
      4.5,
      4.0,
      'spin',
      null,
      0.01,
    );
    expect(probInside).toBeGreaterThan(0);
  });

  it('T-03: Soft Bait Preference — Chub takes bread/mastyrka, lower than grasshopper/maggot', () => {
    const chub = catalogs.speciesMap['chub'];
    expect(chub).toBeDefined();
    const bread = catalogs.shop.baits.find((b) => b.id === 'bread')!;
    const mastyrka = catalogs.shop.baits.find((b) => b.id === 'mastyrka')!;
    const grasshopper = catalogs.shop.baits.find((b) => b.id === 'grasshopper')!;
    const maggot = catalogs.shop.baits.find((b) => b.id === 'maggot')!;

    const mBread = getBaitMultiplier(chub!, bread);
    const mMast = getBaitMultiplier(chub!, mastyrka);
    const mGrass = getBaitMultiplier(chub!, grasshopper);
    const mMaggot = getBaitMultiplier(chub!, maggot);

    expect(mBread).toBeGreaterThan(0);
    expect(mMast).toBeGreaterThan(0);
    expect(mBread).toBeLessThan(mGrass);
    expect(mBread).toBeLessThan(mMaggot);
    expect(mMast).toBeLessThan(mGrass);
    expect(mMast).toBeLessThan(mMaggot);
  });

  it('T-03b: Bark Beetle Larva (Личинка короеда) selectively targets strong/trophy Rudd over Worm', () => {
    const state = createInitialGameState(catalogs, waterbodies, 77);
    const wb = state.waterbodyConfigs['ostroluchka_1']!;
    const eco = state.ecosystems['ostroluchka_1']!;
    const baked = bakeBathymetry(wb);
    const reedSample = sampleBathymetry(baked, 0.33, 0.36);

    const larva = catalogs.shop.baits.find((b) => b.id === 'bark_beetle_larva')!;
    const worm = catalogs.shop.baits.find((b) => b.id === 'worm')!;
    const rudd = catalogs.speciesMap['rudd']!;
    expect(larva).toBeDefined();
    expect(larva.name).toBe('Личинка короеда');

    const evalAt = (bait: typeof larva) =>
      evaluateSpotSpeciesRates({
        eco,
        speciesCatalog: catalogs.species,
        speciesMap: catalogs.speciesMap,
        sample: reedSample,
        hookDepthMeters: 0.8,
        bait,
        lineDiameterMm: 0.16,
        simHour: 9,
        currentSimHours: 9,
        currentStrength: wb.currentStrength,
        weather: calmWeather,
      }).rates;

    const larvaRates = evalAt(larva);
    const wormRates = evalAt(worm);
    const shareOf = (rates: typeof larvaRates, id: string) => {
      const total = rates.reduce((s, r) => s + r.ratePerMin, 0);
      return total > 0 ? (rates.find((r) => r.speciesId === id)?.ratePerMin ?? 0) / total : 0;
    };

    const larvaRuddRate = larvaRates.find((r) => r.speciesId === 'rudd')!.ratePerMin;
    const wormRuddRate = wormRates.find((r) => r.speciesId === 'rudd')!.ratePerMin;
    expect(larvaRuddRate).toBeGreaterThan(wormRuddRate * 2);
    expect(shareOf(larvaRates, 'rudd')).toBeGreaterThan(shareOf(wormRates, 'rudd') * 2);
    expect(shareOf(larvaRates, 'rudd')).toBeGreaterThan(0.5);

    // Trophy size selectivity: bark_beetle_larva produces significantly heavier average rudd than worm
    const baitBias = (larva.trophyBias ?? 0) + (larva.speciesTrophyBias?.['rudd'] ?? 0);
    expect(baitBias).toBeGreaterThan(0.2);
    const rngLarva = createRng(9001);
    const rngWorm = createRng(9001);
    let larvaSum = 0;
    let wormSum = 0;
    let larvaTrophies = 0;
    let wormTrophies = 0;
    for (let i = 0; i < 120; i++) {
      const cL = pickCandidateFishForSpecies(eco, rudd, larva.category, 0.32, 0.35, false, 0, rngLarva, {
        hookSize: 8,
        baitTrophyBias: baitBias,
      })!;
      const cW = pickCandidateFishForSpecies(eco, rudd, worm.category, 0.32, 0.35, false, 0, rngWorm, {
        hookSize: 8,
        baitTrophyBias: 0,
      })!;
      larvaSum += cL.weightKg;
      wormSum += cW.weightKg;
      if (cL.weightKg >= rudd.trophyWeightKg) larvaTrophies++;
      if (cW.weightKg >= rudd.trophyWeightKg) wormTrophies++;
    }
    expect(larvaSum / 120).toBeGreaterThan((wormSum / 120) * 1.25);
    expect(larvaTrophies).toBeGreaterThan(wormTrophies);
  });

  it('T-04: Predator Night Shift — Zander surges at night; Roach drops on open sand, preserved in reeds', () => {
    const state = createInitialGameState(catalogs, waterbodies, 42);
    const wb = state.waterbodyConfigs['ostroluchka_2']!;
    const eco = state.ecosystems['ostroluchka_2']!;
    eco.cohorts.push({ speciesId: 'zander', ageYears: 3, count: 40, avgWeightKg: 2.2 });
    const baked = bakeBathymetry(wb);
    const liveBait = catalogs.shop.baits.find((b) => b.id === 'gudgeon_live')!;
    const maggot = catalogs.shop.baits.find((b) => b.id === 'maggot')!;

    const sandSample = sampleBathymetry(baked, 0.55, 0.36); // Open sandy slope (~1.5m)
    const reedSample = sampleBathymetry(baked, 0.36, 0.04); // Far reeds cover

    const zanderDay = evaluateSpotSpeciesRates({
      eco,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample: sandSample,
      hookDepthMeters: 1.8,
      bait: liveBait,
      lineDiameterMm: 0.18,
      simHour: 13,
      currentSimHours: 13,
      currentStrength: wb.currentStrength,
      weather: calmWeather,
    }).rates.find((r) => r.speciesId === 'zander')!;

    const zanderNight = evaluateSpotSpeciesRates({
      eco,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample: sandSample,
      hookDepthMeters: 1.8,
      bait: liveBait,
      lineDiameterMm: 0.18,
      simHour: 2,
      currentSimHours: 2,
      currentStrength: wb.currentStrength,
      weather: calmWeather,
    }).rates.find((r) => r.speciesId === 'zander')!;

    expect(zanderNight.ratePerMin).toBeGreaterThan(zanderDay.ratePerMin * 3);

    const roachSandNight = evaluateSpotSpeciesRates({
      eco,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample: sandSample,
      hookDepthMeters: 1.5,
      bait: maggot,
      lineDiameterMm: 0.16,
      simHour: 2,
      currentSimHours: 2,
      currentStrength: wb.currentStrength,
      weather: calmWeather,
    });
    const roachReedNight = evaluateSpotSpeciesRates({
      eco,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample: reedSample,
      hookDepthMeters: 1.2,
      bait: maggot,
      lineDiameterMm: 0.16,
      simHour: 2,
      currentSimHours: 2,
      currentStrength: wb.currentStrength,
      weather: calmWeather,
    });

    const roachSp = catalogs.speciesMap['roach']!;
    const fearOpen = computePredatorFearMultiplier(roachSp, roachSandNight.predatorActivity, 0);
    const fearReed = computePredatorFearMultiplier(
      roachSp,
      roachSandNight.predatorActivity,
      reedSample.coverBonus,
    );
    expect(fearOpen).toBeLessThan(fearReed);
    expect(roachReedNight.rates.find((r) => r.speciesId === 'roach')!.predatorFearMult).toBeGreaterThan(
      roachSandNight.rates.find((r) => r.speciesId === 'roach')!.predatorFearMult,
    );
  });

  it('T-08: Daily Starter Kit — choose float or feeder once per day, shared cooldown blocks second kit', () => {
    const state = createInitialGameState(catalogs, waterbodies, 77);
    const slot0RodBefore = state.rigSlots[0].rodInstanceId;

    // Day 1: claim float kit -> player already has working float rod, so consumables only
    const first = claimDailyStarterKit(state, catalogs.shop, 'float');
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.kitId).toBe('float');
      expect(first.grantedRod).toBe(false);
    }

    // Same day: neither float nor feeder kit can be claimed again
    const repeatFloat = claimDailyStarterKit(state, catalogs.shop, 'float');
    expect(repeatFloat.ok).toBe(false);
    if (!repeatFloat.ok) expect(repeatFloat.reason).toBe('COOLDOWN_ACTIVE');

    const repeatFeeder = claimDailyStarterKit(state, catalogs.shop, 'feeder');
    expect(repeatFeeder.ok).toBe(false);
    if (!repeatFeeder.ok) expect(repeatFeeder.reason).toBe('COOLDOWN_ACTIVE');

    // Day 2: claim feeder kit -> grants free feeder rod (into empty slot 1) + feeder tackle
    state.player.simDay += 1;
    const day2Feeder = claimDailyStarterKit(state, catalogs.shop, 'feeder');
    expect(day2Feeder.ok).toBe(true);
    if (day2Feeder.ok) {
      expect(day2Feeder.kitId).toBe('feeder');
      expect(day2Feeder.grantedRod).toBe(true);
      expect(day2Feeder.grantedRodItemId).toBe('rod_feeder_free');
    }
    expect(state.rigSlots[0].rodInstanceId).toBe(slot0RodBefore);
    expect(state.rigSlots[1].rodInstanceId).toBeTruthy();
    expect(state.rigSlots[1].rigMode).toBe('feeder');
    expect(state.inventory.some((i) => i.category === 'feeder_weight' && i.itemId === 'feeder_spring_40')).toBe(true);
    expect(state.inventory.some((i) => i.category === 'bite_alarm' && i.itemId === 'alarm_bell_single')).toBe(true);

    // Day 3: claiming feeder kit again does NOT grant a duplicate free feeder rod
    state.player.simDay += 1;
    const day3Feeder = claimDailyStarterKit(state, catalogs.shop, 'feeder');
    expect(day3Feeder.ok).toBe(true);
    if (day3Feeder.ok) {
      expect(day3Feeder.grantedRod).toBe(false);
    }
    const freeFeederRods = state.inventory.filter((i) => i.category === 'rod' && i.itemId === 'rod_feeder_free');
    expect(freeFeederRods.length).toBe(1);
  });

  it('T-09: Rest Efficiency — cabin restores to 100%, tent capped at <= 75%', () => {
    const state = createInitialGameState(catalogs, waterbodies, 99);
    state.player.money = 5000;
    const buyTent = buyShopItem(state, catalogs.shop, 'camp', 'camp_tent_basic');
    expect(buyTent.ok).toBe(true);

    // Tent sleep
    state.player.energy = 20;
    state.weather.condition = 'clear';
    const tentRes = sleep(state, 6, 'tent', catalogs, createRng(1));
    expect(tentRes.ok).toBe(true);
    if (tentRes.ok) {
      expect(tentRes.energyAfter).toBeLessThanOrEqual(75);
      expect(tentRes.energyAfter).toBeGreaterThan(20);
    }

    // Cabin sleep
    state.player.energy = 20;
    const cabinRes = sleep(state, 6, 'cabin', catalogs, createRng(2));
    expect(cabinRes.ok).toBe(true);
    if (cabinRes.ok) {
      expect(cabinRes.energyAfter).toBe(100);
    }
  });

  it('T-10: Map JSON Roundtrip — identical depthGrid and snag coordinates', () => {
    const original: WaterbodyConfig = waterbodies[1]!;
    const bakedA = bakeBathymetry(original);
    const json = exportWaterbodyJson(original);
    const imported = importWaterbodyJson(json);
    const bakedB = bakeBathymetry(imported);

    expect(bakedB.depthGrid.length).toBe(bakedA.depthGrid.length);
    for (let i = 0; i < bakedA.depthGrid.length; i++) {
      expect(bakedB.depthGrid[i]).toBe(bakedA.depthGrid[i]);
    }
    expect(bakedB.snags).toEqual(bakedA.snags);
  });

  it('T-11: Food & Water (Thirst) — low thirst triggers debuff and drink restores water', () => {
    const state = createInitialGameState(catalogs, waterbodies, 55);
    state.player.thirst = 12;
    const deb = getNeedsDebuffs(state.player.hunger, state.player.energy, state.player.thirst);
    expect(deb.active).toBe(true);
    expect(deb.moodLine).toContain('воды');

    const res = eatFood(state, 'drink_spring_water', catalogs.shop);
    expect(res.ok).toBe(true);
    expect(state.player.thirst).toBeGreaterThan(60);
  });

  it('T-12: Waterbody Span & Rig Reach — float and feeder cast freely across any waterbody, wind helper still computes penalty', () => {
    const narrowWb = waterbodies.find((w) => w.id === 'ostroluchka_1')!;
    const widerWb = waterbodies.find((w) => w.id === 'chiganak_oxbow')!;
    const wideLake = waterbodies.find((w) => w.id === 'mokhovets_deep')!;
    const bamboo = catalogs.shop.rods.find((r) => r.id === 'rod_bamboo_old')!;
    const picker = catalogs.shop.rods.find((r) => r.id === 'rod_picker_270')!;
    const feeder = catalogs.shop.rods.find((r) => r.id === 'rod_mikado_feeder_360')!;

    // Float casts freely anywhere on the water without range clamping
    const floatFar = evaluateCastTarget({
      targetX: 0.5,
      targetY: 0.1,
      baseRangeMeters: bamboo.castRangeMeters,
      rigType: 'float',
      windSpeedMps: 2,
      waterSpanMeters: narrowWb.waterSpanMeters!,
    });
    expect(floatFar.coversWholeWaterbody).toBe(true);
    expect(floatFar.outOfRange).toBe(false);
    expect(floatFar.landX).toBe(0.5);
    expect(floatFar.landY).toBe(0.1);

    // Feeder / bottom rig casts freely anywhere on wide lakes too (even with short starter picker)
    const feederFar = evaluateCastTarget({
      targetX: 0.12,
      targetY: 0.08,
      baseRangeMeters: picker.castRangeMeters,
      rigType: 'feeder',
      windSpeedMps: 10,
      waterSpanMeters: wideLake.waterSpanMeters!,
    });
    expect(feederFar.coversWholeWaterbody).toBe(true);
    expect(feederFar.outOfRange).toBe(false);
    expect(feederFar.landX).toBe(0.12);
    expect(feederFar.landY).toBe(0.08);

    // Same base range maps to smaller normalized radius on wider Zaton than narrower Ostroluchka 1
    const floatWider = evaluateCastTarget({
      targetX: 0.5,
      targetY: 0.1,
      baseRangeMeters: bamboo.castRangeMeters,
      rigType: 'float',
      windSpeedMps: 2,
      waterSpanMeters: widerWb.waterSpanMeters!,
    });
    expect(floatWider.maxNormRadius).toBeLessThan(floatFar.maxNormRadius);

    // Strong wind penalizes float effective range helper but not heavy feeder range
    const floatWind = computeEffectiveCastRange(bamboo.castRangeMeters, 'float', 11);
    const feederWind = computeEffectiveCastRange(feeder.castRangeMeters, 'feeder', 11);
    expect(floatWind.effectiveRangeMeters).toBeLessThan(bamboo.castRangeMeters);
    expect(feederWind.effectiveRangeMeters).toBe(feeder.castRangeMeters);
  });

  it('Determinism & Purity — src/core/** has zero Math.random/Date.now/DOM references', () => {
    const walkTs = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkTs(full));
        else if (entry.name.endsWith('.ts')) out.push(full);
      }
      return out;
    };

    const coreFiles = walkTs(join(process.cwd(), 'src', 'core'));
    expect(coreFiles.length).toBeGreaterThanOrEqual(15);
    const forbidden = [
      /Math\.random\s*\(/,
      /Date\.now\s*\(/,
      /performance\.now\s*\(/,
      /\bwindow\./,
      /\bdocument\./,
    ];
    for (const fullPath of coreFiles) {
      const src = readFileSync(fullPath, 'utf8');
      for (const re of forbidden) {
        expect(re.test(src), `Forbidden pattern ${re} found in ${fullPath}`).toBe(false);
      }
    }

    // Identical seed -> identical initial state
    const a = createInitialGameState(catalogs, waterbodies, 1337);
    const b = createInitialGameState(catalogs, waterbodies, 1337);
    expect(a.weather).toEqual(b.weather);
    expect(a.ecosystems['chiganak']?.trackedFish).toEqual(
      b.ecosystems['chiganak']?.trackedFish,
    );
  });

  it('SOLID Modularity Guard — every hand-written src/**/*.ts module stays <= 285 lines', () => {
    const walkTs = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkTs(full));
        else if (entry.name.endsWith('.ts')) out.push(full);
      }
      return out;
    };

    const srcFiles = walkTs(join(process.cwd(), 'src'));
    const generatedAllowlist = new Set(['alexeyevskayaGeometry.ts']);
    const oversized: string[] = [];

    for (const fullPath of srcFiles) {
      const base = fullPath.split(/[\\/]/).pop() ?? '';
      if (generatedAllowlist.has(base)) continue;
      const lines = readFileSync(fullPath, 'utf8').split(/\r?\n/).length;
      if (lines > 285) {
        oversized.push(`${base}: ${lines} lines`);
      }
    }
    expect(oversized).toEqual([]);
  });
});
