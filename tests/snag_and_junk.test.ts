import { describe, expect, it } from 'vitest';
import { bakeBathymetry, sampleBathymetry } from '../src/core/bathymetry';
import {
  addInventoryItem,
  computeRigStrengths,
  createInitialGameState,
  equipToSlot,
  findBaitDef,
  findHookOrToolDef,
  setSlotFeederMount,
} from '../src/core/inventory';
import { createRng } from '../src/core/rng';
import {
  attemptSnagAction,
  computeJunkHookChance,
  computeShorelineSnagChance,
  createHookedJunk,
  evaluateFightSnagRatePerSec,
  evaluatePassSnagHazard,
  maybeTriggerFightSnag,
  resolveFightOutcome,
  stepFightPhysics,
} from '../src/core/simulation';
import type { BathymetrySample, HookedFish } from '../src/core/types';
import { loadGameData } from '../src/data/catalogs';
import { renderSunkenJunkSvg } from '../src/ui/junkPopupModal';

const { catalogs, waterbodies } = loadGameData();

describe('Probabilistic Snags, Shoreline Risk & Sunken Junk (Old Boot & Tire)', () => {
  it('T-16: Snag hazard is strictly probabilistic (never 100%), stays 0 above snag top, and responds to weedless gear & Paternoster', () => {
    const wb = waterbodies.find((w) => w.snags.length > 0)!;
    const baked = bakeBathymetry(wb);
    const snag = wb.snags[0]!;
    const sample = sampleBathymetry(baked, snag.x, snag.y);

    const state = createInitialGameState(catalogs, waterbodies, 123);
    const spinRod = addInventoryItem(state, 'rod', 'rod_spin_local_240', 1);
    const spinReel = addInventoryItem(state, 'reel', 'reel_spin_pro_3000', 1);
    const braid = addInventoryItem(state, 'line', 'line_braid_014', 1);
    equipToSlot(state, 1, 'rodInstanceId', spinRod.instanceId);
    equipToSlot(state, 1, 'reelInstanceId', spinReel.instanceId);
    equipToSlot(state, 1, 'lineInstanceId', braid.instanceId);
    const spinStrengths = computeRigStrengths(state.rigSlots[1], state.inventory, catalogs.shop)!;

    const regularSpoon = findBaitDef(catalogs.shop, 'spoon_metal')!;
    const weedlessSpoon = findBaitDef(catalogs.shop, 'lure_weedless_spoon')!;
    const deepHook = sample.depthMeters;
    const aboveSnagHook = Math.max(0.2, sample.depthMeters - snag.heightAboveBottomMeters - 0.5);

    const aboveHazard = evaluatePassSnagHazard({
      sample, hookDepthMeters: aboveSnagHook, strengths: spinStrengths, hookDef: null, baitDef: regularSpoon,
    });
    expect(aboveHazard.probability).toBe(0);

    const regularHazard = evaluatePassSnagHazard({
      sample, hookDepthMeters: deepHook, strengths: spinStrengths, hookDef: null, baitDef: regularSpoon,
    });
    const weedlessHazard = evaluatePassSnagHazard({
      sample, hookDepthMeters: deepHook, strengths: spinStrengths, hookDef: null, baitDef: weedlessSpoon,
    });

    // Strictly probabilistic: > 0 and <= 0.56 so not every cast through a snag hooks up!
    expect(regularHazard.probability).toBeGreaterThan(0);
    expect(regularHazard.probability).toBeLessThanOrEqual(0.56);
    expect(weedlessHazard.probability).toBeGreaterThan(0);
    expect(weedlessHazard.probability).toBeLessThan(regularHazard.probability);

    // Feeder Paternoster lowers snag probability compared to Sliding mount
    const feederRod = addInventoryItem(state, 'rod', 'rod_mikado_feeder_360', 1);
    const cage = addInventoryItem(state, 'feeder_weight', 'feeder_cage_60', 1);
    equipToSlot(state, 2, 'rodInstanceId', feederRod.instanceId);
    equipToSlot(state, 2, 'lineInstanceId', braid.instanceId);
    equipToSlot(state, 2, 'feederWeightInstanceId', cage.instanceId);
    setSlotFeederMount(state, 2, 'sliding');
    const slidingStr = computeRigStrengths(state.rigSlots[2], state.inventory, catalogs.shop)!;
    setSlotFeederMount(state, 2, 'paternoster');
    const patStr = computeRigStrengths(state.rigSlots[2], state.inventory, catalogs.shop)!;

    const pSliding = evaluatePassSnagHazard({ sample, hookDepthMeters: deepHook, strengths: slidingStr, hookDef: null, baitDef: null }).probability;
    const pPaternoster = evaluatePassSnagHazard({ sample, hookDepthMeters: deepHook, strengths: patStr, hookDef: null, baitDef: null }).probability;
    expect(pPaternoster).toBeLessThan(pSliding);
  });

  it('T-17: Shoreline snag hazard and fighting skill — reckless yanking near snags risks snagging far more than calm reeling', () => {
    const shoreSample: BathymetrySample = {
      x: 0.5, y: 0.88, depthMeters: 0.8, shoreDistanceNorm: 0.06, substrate: 'silt',
      dropOff: 0.05, coverBonus: 0.45, nearSnag: null, snagDistanceNorm: 99,
      inShelter: false, shelterBonus: 0, tactileLog: 'У берега',
    };
    const deepOpenSample: BathymetrySample = { ...shoreSample, depthMeters: 3.5, shoreDistanceNorm: 0.55, coverBonus: 0 };

    const weedlessHook = findHookOrToolDef(catalogs.shop, 'hook_offset_weedless')!;
    const pShore = computeShorelineSnagChance(shoreSample, 0.78, 'feeder', null, null);
    const pShoreWeedless = computeShorelineSnagChance(shoreSample, 0.78, 'feeder', weedlessHook, null);
    const pOpen = computeShorelineSnagChance(deepOpenSample, 3.5, 'feeder', null, null);

    expect(pShore).toBeGreaterThan(0);
    expect(pShore).toBeLessThanOrEqual(0.24);
    expect(pShoreWeedless).toBeLessThan(pShore);
    expect(pOpen).toBe(0);

    const state = createInitialGameState(catalogs, waterbodies, 321);
    const strengths = computeRigStrengths(state.rigSlots[0], state.inventory, catalogs.shop)!;

    const calmRate = evaluateFightSnagRatePerSec({
      sample: shoreSample, hookDepthMeters: 0.78, strengths, hookDef: null, baitDef: null,
      pulling: false, lineLoadRatio: 0.35,
    });
    const recklessRate = evaluateFightSnagRatePerSec({
      sample: shoreSample, hookDepthMeters: 0.78, strengths, hookDef: null, baitDef: null,
      pulling: true, lineLoadRatio: 0.85,
    });
    expect(recklessRate.probability).toBeGreaterThan(calmRate.probability * 2);

    // Verify fight snag transition puts rod into 'snagged' state with source metadata
    const wb = waterbodies.find((w) => w.snags.length > 0)!;
    const baked = bakeBathymetry(wb);
    const eco = state.ecosystems[wb.id]!;
    const snag = wb.snags[0]!;
    const rs = state.rodStates[0];
    rs.phase = 'fighting';
    rs.castX = snag.x;
    rs.castY = snag.y;
    rs.effectiveHookDepth = sampleBathymetry(baked, snag.x, snag.y).depthMeters;
    rs.hooked = {
      speciesId: 'pike', weightKg: 2.2, lengthCm: 62, isTrophy: false, trackedFishId: null, nickname: '',
      baitCategory: 'live_bait', baitItemId: 'gudgeon_live', fightPower: 2.0, stamina: 15, maxStamina: 15,
      dashTimerSec: 2, dashStrength: 0.7, aggression: 0.6, distanceMeters: 20, initialDistanceMeters: 20,
      headingX: snag.x, headingY: snag.y, embeddedGearFound: [],
    } satisfies HookedFish;

    // Force a deterministic snag roll using rng returning 0.001
    const res = maybeTriggerFightSnag({
      state, slotIndex: 0, baked, eco, species: catalogs.speciesMap['pike']!, strengths,
      hookDef: null, baitDef: null, pulling: true, lineLoadRatio: 0.5, dtSec: 1.0, rng: () => 0.001,
    });
    expect(res?.outcome).toBe('snagged');
    expect(rs.phase).toBe('snagged');
    expect(rs.snag?.source).toBe('snag');
  });

  it('T-18: Sunken Junk (Old Boot & Old Tire) — dead-weight fight physics, landing cleans river without polluting keepnet, heavy tire snaps weak line', () => {
    const wb = waterbodies[0]!;
    const baked = bakeBathymetry(wb);
    const sample = sampleBathymetry(baked, 0.5, 0.85);

    expect(computeJunkHookChance(sample, 0.1, 'float', 'drag')).toBe(0); // Suspended above bottom -> 0
    const bottomDragChance = computeJunkHookChance(sample, sample.depthMeters, 'feeder', 'drag');
    expect(bottomDragChance).toBeGreaterThan(0);
    expect(bottomDragChance).toBeLessThanOrEqual(0.14);

    // 1. Old boot: manageable dead weight, lands cleanly over a few seconds and emits junk_caught (not in keepnet!)
    const boot = createHookedJunk({ kind: 'old_boot', distanceMeters: 4.5, castX: 0.5, castY: 0.8, rng: createRng(10) });
    expect(boot.isJunk).toBe(true);
    expect(boot.weightKg).toBeGreaterThanOrEqual(1.1);
    expect(boot.weightKg).toBeLessThanOrEqual(3.0);

    let bootOutcome: string = 'ongoing';
    for (let i = 0; i < 30 && bootOutcome === 'ongoing'; i++) {
      bootOutcome = stepFightPhysics({
        hooked: boot, rodMaxLoadKg: 3.5, reelDragMaxKg: 2.5, effectiveLineBreakKg: 2.1,
        dragLevel: 6, retrieveSpeedMps: 1.2, hasAntiBiteOff: false,
        reeling: true, pulling: false, dtSec: 0.25, rng: createRng(11 + i),
      }).outcome;
    }
    expect(bootOutcome).toBe('caught');

    const state = createInitialGameState(catalogs, waterbodies, 88);
    const strengths = computeRigStrengths(state.rigSlots[0], state.inventory, catalogs.shop)!;
    const evs = resolveFightOutcome({
      state, slotIndex: 0, outcome: 'caught', hooked: boot, species: null,
      strengths, eco: state.ecosystems[wb.id]!, waterbodyId: wb.id, catalogs, rng: createRng(12),
    });
    expect(evs.some((e) => e.kind === 'junk_caught' && e.junk?.kind === 'old_boot')).toBe(true);
    expect(state.keepnet.length).toBe(0); // Never pollutes fish keepnet!
    expect(state.player.junkCleanedCount).toBe(1);

    // 2. Old tire: heavy dead weight (5.5..13.5 kg), breaks light 2.1 kg line if cranked recklessly at max drag
    const tire = createHookedJunk({ kind: 'old_tire', distanceMeters: 15, castX: 0.5, castY: 0.6, rng: createRng(20) });
    expect(tire.weightKg).toBeGreaterThanOrEqual(5.5);
    let tireOutcome: string = 'ongoing';
    for (let i = 0; i < 15 && tireOutcome === 'ongoing'; i++) {
      tireOutcome = stepFightPhysics({
        hooked: tire, rodMaxLoadKg: 3.5, reelDragMaxKg: 5.5, effectiveLineBreakKg: 2.1,
        dragLevel: 10, retrieveSpeedMps: 1.4, hasAntiBiteOff: false,
        reeling: true, pulling: true, dtSec: 0.2, rng: createRng(21 + i),
        shockAbsorption: 0.05, dragSmoothness: 0.56,
      }).outcome;
    }
    expect(tireOutcome).toBe('line_break');

    // 3. Twitching a snag can occasionally dislodge a boot/tire into fighting phase
    const rs = state.rodStates[0];
    rs.phase = 'snagged';
    rs.lineOutMeters = 10;
    rs.snag = { snagId: 'test_snag', source: 'snag', label: 'Коряга', twitchAttempts: 0, maxTwitchAttempts: 3 };
    const twitchEvs = attemptSnagAction(state, 0, 'twitch', baked, catalogs, () => 0.05);
    expect(rs.phase).toBe('fighting');
    expect(rs.hooked?.isJunk).toBe(true);
    expect(twitchEvs[0]?.kind).toBe('hooked');

    // 4. Studio SVG artwork renders cleanly for both boot and tire
    expect(renderSunkenJunkSvg('old_boot')).toContain('<svg');
    expect(renderSunkenJunkSvg('old_tire')).toContain('<svg');
  });
});
