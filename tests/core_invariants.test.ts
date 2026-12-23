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
import { computeEffectiveCastRange, evaluateCastTarget, stepFightPhysics } from '../src/core/simulation';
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

  it('T-04: Predator Night Shift — Zander surges at night; Roach drops on open sand, preserved in reeds', () => {
    const state = createInitialGameState(catalogs, waterbodies, 42);
    const wb = state.waterbodyConfigs['buzuluk_bridge']!;
    const eco = state.ecosystems['buzuluk_bridge']!;
    const baked = bakeBathymetry(wb);
    const liveBait = catalogs.shop.baits.find((b) => b.id === 'gudgeon_live')!;
    const maggot = catalogs.shop.baits.find((b) => b.id === 'maggot')!;

    const sandSample = sampleBathymetry(baked, 0.42, 0.62); // Open sandbar
    const reedSample = sampleBathymetry(baked, 0.15, 0.74); // Reeds cover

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

  it('T-08: Daily Starter Kit — granted once per day, repeat returns COOLDOWN_ACTIVE', () => {
    const state = createInitialGameState(catalogs, waterbodies, 77);
    const first = claimDailyStarterKit(state, catalogs.shop);
    expect(first.ok).toBe(true);
    const second = claimDailyStarterKit(state, catalogs.shop);
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.reason).toBe('COOLDOWN_ACTIVE');
    }

    // Next day resets cooldown
    state.player.simDay += 1;
    const nextDay = claimDailyStarterKit(state, catalogs.shop);
    expect(nextDay.ok).toBe(true);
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

  it('T-12: Waterbody Span & Rig Reach — float reaches mid-Buzuluk, feeder reaches anywhere, wind affects float only', () => {
    const buzuluk = waterbodies.find((w) => w.id === 'buzuluk_bridge')!;
    const mokhovets = waterbodies.find((w) => w.id === 'mokhovets_deep')!;
    const bamboo = catalogs.shop.rods.find((r) => r.id === 'rod_bamboo_old')!;
    const feeder = catalogs.shop.rods.find((r) => r.id === 'rod_mikado_feeder_360')!;

    // On Buzuluk (~30m), starter float reaches past visual center (~ny <= 0.48), but clamps far bank
    const floatMid = evaluateCastTarget({
      targetX: 0.5,
      targetY: 0.5,
      baseRangeMeters: bamboo.castRangeMeters,
      rigType: 'float',
      windSpeedMps: 2,
      waterSpanMeters: buzuluk.waterSpanMeters!,
    });
    expect(floatMid.outOfRange).toBe(false);

    const floatFar = evaluateCastTarget({
      targetX: 0.5,
      targetY: 0.1,
      baseRangeMeters: bamboo.castRangeMeters,
      rigType: 'float',
      windSpeedMps: 2,
      waterSpanMeters: buzuluk.waterSpanMeters!,
    });
    expect(floatFar.outOfRange).toBe(true);
    expect(floatFar.landY).toBeLessThanOrEqual(0.46);

    // Feeder reaches any spot on Buzuluk, including far bank corner
    const feederFar = evaluateCastTarget({
      targetX: 0.12,
      targetY: 0.08,
      baseRangeMeters: feeder.castRangeMeters,
      rigType: 'feeder',
      windSpeedMps: 10,
      waterSpanMeters: buzuluk.waterSpanMeters!,
    });
    expect(feederFar.coversWholeWaterbody).toBe(true);
    expect(feederFar.outOfRange).toBe(false);

    // Same float covers smaller normalized radius on wide Mokhovets than narrow Buzuluk
    const floatMokhovets = evaluateCastTarget({
      targetX: 0.5,
      targetY: 0.1,
      baseRangeMeters: bamboo.castRangeMeters,
      rigType: 'float',
      windSpeedMps: 2,
      waterSpanMeters: mokhovets.waterSpanMeters!,
    });
    expect(floatMokhovets.maxNormRadius).toBeLessThan(floatFar.maxNormRadius);

    // Strong wind penalizes float range but not heavy feeder range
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
    expect(a.ecosystems['buzuluk_bridge']?.trackedFish).toEqual(
      b.ecosystems['buzuluk_bridge']?.trackedFish,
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
