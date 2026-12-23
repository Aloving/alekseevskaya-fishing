import { describe, expect, it } from 'vitest';
import { bakeBathymetry, sampleBathymetry } from '../src/core/bathymetry';
import { evaluateSpotSpeciesRates } from '../src/core/ecology';
import {
  advanceEcosystemDays,
  createTrackedFish,
  getTrackedBaitFearMultiplier,
  initWaterbodyEcosystem,
  recordFishOutcome,
} from '../src/core/ecosystem';
import { createRng } from '../src/core/rng';
import type { WeatherState } from '../src/core/types';
import { loadGameData } from '../src/data/catalogs';

const { catalogs, waterbodies } = loadGameData();

const neutralWeather: WeatherState = {
  condition: 'cloudy',
  pressureMmHg: 754,
  pressureHistory: [754, 754, 754, 754, 754, 754, 754],
  pressureDelta6h: 0,
  windSpeedMps: 2.5,
  windDirDeg: 180,
  airTempC: 18,
  waterTempC: 16,
  hoursUntilShift: 4,
};

describe('Ecosystem Growth & Memory (T-05..T-07)', () => {
  it('T-05: Cohort Depletion — zero cohorts + zero tracked fish => strictly 0 bite rate', () => {
    const wb = waterbodies.find((w) => w.id === 'ostroluchka_2')!;
    const eco = initWaterbodyEcosystem(wb, catalogs.species, catalogs.speciesMap, createRng(10));
    eco.cohorts = eco.cohorts.filter((c) => c.speciesId !== 'bream');
    eco.trackedFish = eco.trackedFish.filter((t) => t.speciesId !== 'bream');

    const baked = bakeBathymetry(wb);
    const sample = sampleBathymetry(baked, 0.64, 0.14);
    const worm = catalogs.shop.baits.find((b) => b.id === 'worm')!;
    const evalRes = evaluateSpotSpeciesRates({
      eco,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample,
      hookDepthMeters: sample.depthMeters,
      bait: worm,
      lineDiameterMm: 0.18,
      simHour: 22,
      currentSimHours: 22,
      currentStrength: wb.currentStrength,
      weather: neutralWeather,
    });
    const breamRate = evalRes.rates.find((r) => r.speciesId === 'bream')!;
    expect(breamRate.ratePerMin).toBe(0);
  });

  it('T-06: Bait Trauma Decay — high insect fear right after escape, larva unaffected, decays after 14 days', () => {
    const wb = waterbodies.find((w) => w.id === 'ostroluchka_2')!;
    const chub = catalogs.speciesMap['chub']!;
    const eco = initWaterbodyEcosystem(wb, catalogs.species, catalogs.speciesMap, createRng(20));

    const tracked = recordFishOutcome({
      eco,
      species: chub,
      outcome: 'escaped',
      baitCategory: 'insect',
      weightKg: 1.8,
      x: 0.5,
      y: 0.5,
      trackedFishId: null,
      nickname: 'Хитрый голавль',
      lostGearName: null,
      rng: createRng(21),
    });

    expect(tracked).not.toBeNull();
    const immediateInsect = tracked!.baitTrauma['insect'] ?? 0;
    const immediateLarva = tracked!.baitTrauma['larva'] ?? 0;
    expect(immediateInsect).toBeGreaterThan(0.5);
    expect(immediateLarva).toBe(0);

    const multBefore = getTrackedBaitFearMultiplier(tracked!, 'insect');
    advanceEcosystemDays(eco, 14, catalogs.speciesMap);
    const after14Insect = tracked!.baitTrauma['insect'] ?? 0;
    const multAfter = getTrackedBaitFearMultiplier(tracked!, 'insect');

    expect(after14Insect).toBeLessThan(immediateInsect * 0.45);
    expect(multAfter).toBeGreaterThan(multBefore);
  });

  it('T-07: Von Bertalanffy Cap — growth at B >= K is strictly smaller than in underpopulated waterbody', () => {
    const wb = waterbodies[0]!;
    const carp = catalogs.speciesMap['carp']!;

    const lowEco = initWaterbodyEcosystem(wb, catalogs.species, catalogs.speciesMap, createRng(30));
    lowEco.cohorts = [];
    lowEco.trackedFish = [
      createTrackedFish({
        id: 'test_carp_low',
        waterbodyId: wb.id,
        species: carp,
        weightKg: 2.0,
        x: 0.5,
        y: 0.5,
        nickname: 'Молодой карп (мало рыбы)',
        rng: createRng(31),
        geneticCeiling: 1.0,
      }),
    ];

    const fullEco = initWaterbodyEcosystem(wb, catalogs.species, catalogs.speciesMap, createRng(30));
    // Push total biomass well above carrying capacity K
    fullEco.carryingCapacityKgHa = 40;
    fullEco.trackedFish = [
      createTrackedFish({
        id: 'test_carp_full',
        waterbodyId: wb.id,
        species: carp,
        weightKg: 2.0,
        x: 0.5,
        y: 0.5,
        nickname: 'Молодой карп (перенаселение)',
        rng: createRng(31),
        geneticCeiling: 1.0,
      }),
    ];

    const initialLen = lowEco.trackedFish[0]!.lengthCm;
    advanceEcosystemDays(lowEco, 365, catalogs.speciesMap);
    advanceEcosystemDays(fullEco, 365, catalogs.speciesMap);

    const lowGainLen = lowEco.trackedFish[0]!.lengthCm - initialLen;
    const fullGainLen = fullEco.trackedFish[0]!.lengthCm - initialLen;

    expect(lowGainLen).toBeGreaterThan(fullGainLen);
    expect(lowEco.trackedFish[0]!.weightKg).toBeGreaterThan(fullEco.trackedFish[0]!.weightKg);
  });
});
