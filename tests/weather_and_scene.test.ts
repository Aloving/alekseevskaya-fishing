import { describe, expect, it } from 'vitest';
import { bakeBathymetry, sampleBathymetry } from '../src/core/bathymetry';
import { evaluateSpotSpeciesRates } from '../src/core/ecology';
import { createInitialGameState } from '../src/core/inventory';
import { createRng } from '../src/core/rng';
import { attemptSnagAction, castRig, stepFightPhysics } from '../src/core/simulation';
import type { HookedFish } from '../src/core/types';
import { advanceWeather, createInitialWeather, forecastWeather } from '../src/core/weather';
import { loadGameData } from '../src/data/catalogs';
import { isOpenWaterVisual } from '../src/renderer/waterPainter';
import { applySandboxTool } from '../src/tools/sandbox/sandboxTools';

const { catalogs, waterbodies } = loadGameData();

describe('Weather, Reed-Safe Masking, Custom Bottom & Edge Cases', () => {
  it('advances weather deterministically with pressure inertia, wind bounds, and 12h forecast', () => {
    const rngA = createRng(42);
    const rngB = createRng(42);
    const w0 = createInitialWeather(rngA);
    const w0b = createInitialWeather(rngB);
    expect(w0).toEqual(w0b);

    let w = w0;
    const seenConditions = new Set<string>([w.condition]);
    for (let h = 0; h < 240; h++) {
      w = advanceWeather(w, 1, h % 24, rngA);
      seenConditions.add(w.condition);
      expect(w.pressureMmHg).toBeGreaterThanOrEqual(730);
      expect(w.pressureMmHg).toBeLessThanOrEqual(772);
      expect(w.windSpeedMps).toBeGreaterThanOrEqual(0.3);
      expect(w.windSpeedMps).toBeLessThanOrEqual(14.0);
    }
    expect(seenConditions.has('clear')).toBe(true);
    expect(seenConditions.has('rain')).toBe(true);

    const forecast = forecastWeather(w0, 12, 6, 42);
    expect(forecast.length).toBe(12);
    expect(forecast[0]?.hoursAhead).toBe(1);
    expect(forecast[11]?.hoursAhead).toBe(12);
  });

  it('weather condition changes species bite rates (e.g. storm vs clear)', () => {
    const state = createInitialGameState(catalogs, waterbodies, 101);
    const wb = state.waterbodyConfigs['buzuluk_bridge']!;
    const eco = state.ecosystems['buzuluk_bridge']!;
    const baked = bakeBathymetry(wb);
    const sample = sampleBathymetry(baked, 0.5, 0.5);
    const bait = catalogs.shop.baits.find((b) => b.id === 'worm')!;

    const clearRates = evaluateSpotSpeciesRates({
      eco, speciesCatalog: catalogs.species, speciesMap: catalogs.speciesMap, sample,
      hookDepthMeters: 1.8, bait, lineDiameterMm: 0.18, simHour: 10, currentSimHours: 10,
      currentStrength: wb.currentStrength, weather: { ...state.weather, condition: 'clear', pressureMmHg: 758, pressureDelta6h: 0 },
    }).rates;

    const stormRates = evaluateSpotSpeciesRates({
      eco, speciesCatalog: catalogs.species, speciesMap: catalogs.speciesMap, sample,
      hookDepthMeters: 1.8, bait, lineDiameterMm: 0.18, simHour: 10, currentSimHours: 10,
      currentStrength: wb.currentStrength, weather: { ...state.weather, condition: 'storm', pressureMmHg: 738, pressureDelta6h: -8 },
    }).rates;

    const clearSum = clearRates.reduce((s, r) => s + r.ratePerMin, 0);
    const stormSum = stormRates.reduce((s, r) => s + r.ratePerMin, 0);
    expect(clearSum).toBeGreaterThan(0);
    expect(stormSum).not.toBe(clearSum);
  });

  it('keeps water ripple & raindrop splash animations off foreground reeds', () => {
    const buzuluk = waterbodies.find((w) => w.id === 'buzuluk_bridge')!;
    const baked = bakeBathymetry(buzuluk);
    // Open center channel must allow water animations
    expect(isOpenWaterVisual(baked, buzuluk, 0.5, 0.5)).toBe(true);
    // Foreground left/right photo reeds must block ripples/splash rings
    expect(isOpenWaterVisual(baked, buzuluk, 0.1, 0.6)).toBe(false);
    expect(isOpenWaterVisual(baked, buzuluk, 0.9, 0.5)).toBe(false);
    // Out of bounds blocked
    expect(isOpenWaterVisual(baked, buzuluk, 0.0, 0.5)).toBe(false);
  });

  it('supports painting custom bottom (pit, sandbar, reed, snag) via sandbox tools', () => {
    const state = createInitialGameState(catalogs, waterbodies, 77);
    const eco = state.ecosystems['buzuluk_bridge']!;
    let cfg = state.waterbodyConfigs['buzuluk_bridge']!;
    const baseDepth = sampleBathymetry(bakeBathymetry(cfg), 0.5, 0.45).depthMeters;
    const rng = createRng(9);

    cfg = applySandboxTool({ tool: 'pit', nx: 0.5, ny: 0.45, config: cfg, eco, catalogs, speciesId: 'bream', weightKg: 2, nickname: '', rng });
    const pitSample = sampleBathymetry(bakeBathymetry(cfg), 0.5, 0.45);
    expect(pitSample.depthMeters).toBeGreaterThan(baseDepth + 1.5);
    expect(pitSample.substrate).toBe('shell');

    cfg = applySandboxTool({ tool: 'reed', nx: 0.35, ny: 0.65, config: cfg, eco, catalogs, speciesId: 'crucian', weightKg: 1, nickname: '', rng });
    const reedSample = sampleBathymetry(bakeBathymetry(cfg), 0.35, 0.65);
    expect(reedSample.coverBonus).toBeGreaterThanOrEqual(0.45);
    expect(isOpenWaterVisual(bakeBathymetry(cfg), cfg, 0.35, 0.65)).toBe(false);

    cfg = applySandboxTool({ tool: 'snag', nx: 0.6, ny: 0.55, config: cfg, eco, catalogs, speciesId: 'pike', weightKg: 4, nickname: '', rng });
    const snagSample = sampleBathymetry(bakeBathymetry(cfg), 0.6, 0.55);
    expect(snagSample.nearSnag).not.toBeNull();
  });

  it('handles snag break, pike bite-off without steel leader, and rod break edge cases', () => {
    const state = createInitialGameState(catalogs, waterbodies, 33);
    const baked = bakeBathymetry(state.waterbodyConfigs['buzuluk_bridge']!);
    const rng = createRng(11);
    castRig(state, 0, 0.5, 0.6, baked, catalogs, rng);
    state.rodStates[0].phase = 'snagged';
    state.rodStates[0].snag = { snagId: 'test_snag', twitchAttempts: 0, maxTwitchAttempts: 3 };
    const brkEvents = attemptSnagAction(state, 0, 'break', baked, catalogs, rng);
    expect(brkEvents.some((e) => e.kind === 'line_break')).toBe(true);
    expect(state.rodStates[0].phase).toBe('idle');

    // Rod breaks when line is strictly stronger than rod blank under overload
    const monster: HookedFish = {
      speciesId: 'carp', weightKg: 14, lengthCm: 92, isTrophy: true, trackedFishId: null, nickname: 'Монстр',
      baitCategory: 'boilie', baitItemId: 'boilie_sweet', fightPower: 25, stamina: 100, maxStamina: 100,
      dashTimerSec: 2, dashStrength: 1.5, aggression: 1, distanceMeters: 22, initialDistanceMeters: 22,
      headingX: 0.5, headingY: 0.5, embeddedGearFound: [],
    };
    const rodBreak = stepFightPhysics({
      hooked: monster, rodMaxLoadKg: 2.0, reelDragMaxKg: 12.0, effectiveLineBreakKg: 12.0,
      dragLevel: 10, retrieveSpeedMps: 1.5, hasAntiBiteOff: true, reeling: true, pulling: true,
      dtSec: 0.5, rng: createRng(5),
    });
    expect(rodBreak.outcome).toBe('rod_break');

    // Pike can bite off when no steel leader (antiBiteOff = false)
    const pike: HookedFish = { ...monster, speciesId: 'pike', weightKg: 3.2, fightPower: 3.5 };
    let sawBiteOff = false;
    const biteRng = createRng(1);
    for (let i = 0; i < 400; i++) {
      const r = stepFightPhysics({
        hooked: pike, rodMaxLoadKg: 10, reelDragMaxKg: 8, effectiveLineBreakKg: 8,
        dragLevel: 5, retrieveSpeedMps: 1.2, hasAntiBiteOff: false, reeling: false, pulling: false,
        dtSec: 0.1, rng: biteRng,
      });
      if (r.outcome === 'bite_off') { sawBiteOff = true; break; }
    }
    expect(sawBiteOff).toBe(true);
  });
});
