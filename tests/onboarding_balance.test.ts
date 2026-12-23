import { describe, expect, it } from 'vitest';
import { bakeBathymetry } from '../src/core/bathymetry';
import { computeRigStrengths, createInitialGameState } from '../src/core/inventory';
import { createRng } from '../src/core/rng';
import {
  castRig,
  pickCandidateFishForSpecies,
  stepFightPhysics,
  stepFishingTick,
  strikeRig,
} from '../src/core/simulation';
import type { HookedFish } from '../src/core/types';
import { loadGameData } from '../src/data/catalogs';

const { catalogs, waterbodies } = loadGameData();

describe('Starter Gear Balance & Onboarding Entry', () => {
  it('Starter rig protects the rod with a safe margin and gentle default drag', () => {
    const state = createInitialGameState(catalogs, waterbodies, 1001);
    const slot = state.rigSlots[0];
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    expect(strengths).not.toBeNull();
    expect(strengths!.weakestLink).toBe('line');
    expect(strengths!.rodMaxLoadKg).toBeGreaterThanOrEqual(strengths!.effectiveLineBreakKg * 1.5);
    const dragSettingKg = strengths!.reelDragMaxKg * (slot.dragLevel / 10);
    expect(dragSettingKg).toBeLessThan(strengths!.effectiveLineBreakKg * 0.65);
  });

  it('Starter gear lands a 0.4 kg roach cleanly even while holding G + H', () => {
    const state = createInitialGameState(catalogs, waterbodies, 1002);
    const slot = state.rigSlots[0];
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop)!;
    const roach = catalogs.speciesMap['roach']!;
    const weightKg = 0.4;
    const hooked: HookedFish = {
      speciesId: roach.id,
      weightKg,
      lengthCm: 28,
      isTrophy: false,
      trackedFishId: null,
      nickname: '',
      baitCategory: 'larva',
      baitItemId: 'maggot',
      fightPower: Math.max(0.18, Math.pow(weightKg, 0.76) * 0.92 * roach.fightPowerFactor),
      stamina: 5,
      maxStamina: 5,
      dashTimerSec: 0.85,
      dashStrength: 0.65,
      aggression: 0.5,
      overloadSec: 0,
      distanceMeters: 10,
      initialDistanceMeters: 10,
      headingX: 0.5,
      headingY: 0.6,
      embeddedGearFound: [],
    };

    const rng = createRng(42);
    let outcome = 'ongoing';
    let peakLineLoad = 0;
    for (let i = 0; i < 600 && outcome === 'ongoing'; i++) {
      const res = stepFightPhysics({
        hooked,
        rodMaxLoadKg: strengths.rodMaxLoadKg,
        reelDragMaxKg: strengths.reelDragMaxKg,
        effectiveLineBreakKg: strengths.effectiveLineBreakKg,
        dragLevel: slot.dragLevel,
        retrieveSpeedMps: 0.95,
        hasAntiBiteOff: false,
        reeling: true,
        pulling: true,
        dtSec: 0.05,
        rng,
      });
      peakLineLoad = Math.max(peakLineLoad, res.lineLoadRatio);
      outcome = res.outcome;
    }

    expect(outcome).toBe('caught');
    expect(peakLineLoad).toBeLessThan(0.75);
  });

  it('Friction drag clutch protects starter line against a 1.8 kg chub surge when reeling with [G]', () => {
    const state = createInitialGameState(catalogs, waterbodies, 1003);
    const slot = state.rigSlots[0];
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop)!;
    const chub = catalogs.speciesMap['chub']!;
    const weightKg = 1.8;
    const hooked: HookedFish = {
      speciesId: chub.id,
      weightKg,
      lengthCm: 48,
      isTrophy: true,
      trackedFishId: null,
      nickname: '',
      baitCategory: 'insect',
      baitItemId: 'grasshopper',
      fightPower: Math.max(0.18, Math.pow(weightKg, 0.76) * 0.92 * chub.fightPowerFactor),
      stamina: 12,
      maxStamina: 12,
      dashTimerSec: 1.5,
      dashStrength: 1.25,
      aggression: 0.7,
      overloadSec: 0,
      distanceMeters: 14,
      initialDistanceMeters: 14,
      headingX: 0.5,
      headingY: 0.5,
      embeddedGearFound: [],
    };

    const rng = createRng(77);
    let maxLineLoad = 0;
    let snapped = false;
    for (let i = 0; i < 120; i++) {
      const res = stepFightPhysics({
        hooked,
        rodMaxLoadKg: strengths.rodMaxLoadKg,
        reelDragMaxKg: strengths.reelDragMaxKg,
        effectiveLineBreakKg: strengths.effectiveLineBreakKg,
        dragLevel: slot.dragLevel,
        retrieveSpeedMps: 0.95,
        hasAntiBiteOff: false,
        reeling: true,
        pulling: false,
        dtSec: 0.05,
        rng,
      });
      maxLineLoad = Math.max(maxLineLoad, res.lineLoadRatio);
      if (res.outcome === 'line_break' || res.outcome === 'rod_break') {
        snapped = true;
        break;
      }
      if (res.outcome === 'caught') break;
    }

    expect(snapped).toBe(false);
    expect(maxLineLoad).toBeLessThan(0.95);
    expect(hooked.stamina).toBeLessThan(hooked.maxStamina);
  });

  it('Borderline overload provides a brief grace window before snapping instead of 1-frame snap', () => {
    const hooked: HookedFish = {
      speciesId: 'chub',
      weightKg: 2.2,
      lengthCm: 52,
      isTrophy: true,
      trackedFishId: null,
      nickname: '',
      baitCategory: 'worm',
      baitItemId: 'worm',
      fightPower: 2.4,
      stamina: 15,
      maxStamina: 15,
      dashTimerSec: 2.0,
      dashStrength: 1.15,
      aggression: 0.6,
      overloadSec: 0,
      distanceMeters: 15,
      initialDistanceMeters: 15,
      headingX: 0.5,
      headingY: 0.5,
      embeddedGearFound: [],
    };

    const rng = createRng(19);
    // Moderately tight drag (6/10 of 2.5 kg = 1.5 kg) + pulling -> borderline ~1.2x line load
    const firstFrame = stepFightPhysics({
      hooked,
      rodMaxLoadKg: 3.5,
      reelDragMaxKg: 2.5,
      effectiveLineBreakKg: 2.1,
      dragLevel: 6,
      retrieveSpeedMps: 0.95,
      hasAntiBiteOff: false,
      reeling: true,
      pulling: true,
      dtSec: 0.05,
      rng,
    });
    expect(firstFrame.outcome).toBe('ongoing');
    expect(firstFrame.lineLoadRatio).toBeGreaterThanOrEqual(0.99);

    // Sustained overload eventually breaks the line (not the rod)
    let finalOutcome = firstFrame.outcome;
    for (let i = 0; i < 30 && finalOutcome === 'ongoing'; i++) {
      finalOutcome = stepFightPhysics({
        hooked,
        rodMaxLoadKg: 3.5,
        reelDragMaxKg: 2.5,
        effectiveLineBreakKg: 2.1,
        dragLevel: 6,
        retrieveSpeedMps: 0.95,
        hasAntiBiteOff: false,
        reeling: true,
        pulling: true,
        dtSec: 0.05,
        rng,
      }).outcome;
    }
    expect(finalOutcome).toBe('line_break');
  });

  it('Hook size №10 favors lighter fish than carp hook №2', () => {
    const state = createInitialGameState(catalogs, waterbodies, 505);
    const eco = state.ecosystems['tsaplino_lake']!;
    const carp = catalogs.speciesMap['carp']!;

    let sumSmallHook = 0;
    let sumLargeHook = 0;
    const samples = 200;
    const rngA = createRng(301);
    const rngB = createRng(301);

    for (let i = 0; i < samples; i++) {
      const cSmall = pickCandidateFishForSpecies(eco, carp, 'dough', 0.55, 0.38, false, 0, rngA, {
        hookSize: 10,
      });
      const cLarge = pickCandidateFishForSpecies(eco, carp, 'dough', 0.55, 0.38, false, 0, rngB, {
        hookSize: 2,
      });
      sumSmallHook += cSmall?.weightKg ?? 0;
      sumLargeHook += cLarge?.weightKg ?? 0;
    }

    expect(sumSmallHook / samples).toBeLessThan(sumLargeHook / samples);
  });

  it('End-to-end beginner session catches the first 3 fish cleanly on starter gear', () => {
    const state = createInitialGameState(catalogs, waterbodies, 20261223);
    const wb = state.waterbodyConfigs['buzuluk_bridge']!;
    const baked = bakeBathymetry(wb);
    const rng = createRng(20261223);

    let lineBreaks = 0;
    let rodBreaks = 0;

    for (let tick = 0; tick < 6000 && state.player.totalCaughtCount < 3; tick++) {
      const rs = state.rodStates[0];
      if (rs.phase === 'idle') {
        castRig(state, 0, 0.45, 0.66, baked, catalogs, rng);
      } else if (rs.phase === 'strike') {
        strikeRig(state, 0, baked, catalogs, rng);
      }

      const evs = stepFishingTick(
        state,
        { reeling: rs.phase === 'fighting', pulling: false },
        0.1,
        baked,
        catalogs,
        rng,
      );
      for (const ev of evs) {
        if (ev.kind === 'line_break') lineBreaks++;
        if (ev.kind === 'rod_break') rodBreaks++;
      }
    }

    expect(state.player.totalCaughtCount).toBe(3);
    expect(lineBreaks).toBe(0);
    expect(rodBreaks).toBe(0);
  });
});
