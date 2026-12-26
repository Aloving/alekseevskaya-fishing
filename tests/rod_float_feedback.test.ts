import { describe, expect, it } from 'vitest';
import type { RodRuntimeState } from '../src/core/types';
import { computeCastGuideAlpha } from '../src/renderer/castGuidePainter';
import { stepSlotVisualPose } from '../src/renderer/castVisualState';
import { computeFloatPullOffsetX, computeFloatRenderOffsetY } from '../src/renderer/floatMarkerPainter';
import { computeRodTargetBendPx } from '../src/renderer/tacklePainter';

function makeRodState(overrides: Partial<RodRuntimeState> = {}): RodRuntimeState {
  return {
    slotIndex: 0,
    phase: 'idle',
    castX: 0.5,
    castY: 0.5,
    waterDepthAtCast: 2.5,
    effectiveHookDepth: 1.5,
    lineOutMeters: 14.2,
    rodLoadRatio: 0,
    lineLoadRatio: 0,
    bite: null,
    hooked: null,
    snag: null,
    elapsedWaitingSec: 0,
    spinRetrieveProgress: 0,
    lastOutcome: null,
    ...overrides,
  };
}

describe('Rod & float feedback polish', () => {
  it('keeps rod bend calm and static-leaning during nibble and strike', () => {
    const sampleRange = (phase: RodRuntimeState['phase'], isFeeder: boolean): { min: number; max: number } => {
      let min = Infinity;
      let max = -Infinity;
      for (let t = 0; t <= 4000; t += 25) {
        const b = computeRodTargetBendPx({ phase, rodLoadRatio: 0 }, isFeeder, t);
        if (b < min) min = b;
        if (b > max) max = b;
      }
      return { min, max };
    };

    const floatNibble = sampleRange('nibble', false);
    expect(floatNibble.min).toBeGreaterThanOrEqual(0);
    expect(floatNibble.max - floatNibble.min).toBeLessThan(1.0);
    expect(floatNibble.max).toBeLessThan(1.5);

    const floatStrike = sampleRange('strike', false);
    expect(floatStrike.min).toBeGreaterThan(2);
    expect(floatStrike.max - floatStrike.min).toBeLessThanOrEqual(2.2);
    expect(floatStrike.max).toBeLessThan(6.5);

    const feederNibble = sampleRange('nibble', true);
    expect(feederNibble.min).toBeGreaterThanOrEqual(4);
    expect(feederNibble.max - feederNibble.min).toBeLessThanOrEqual(2.5);

    const feederStrike = sampleRange('strike', true);
    expect(feederStrike.min).toBeGreaterThan(10);
    expect(feederStrike.max - feederStrike.min).toBeLessThanOrEqual(4.5);
    expect(feederStrike.max).toBeLessThan(17);

    expect(computeRodTargetBendPx({ phase: 'fighting', rodLoadRatio: 0.5 }, false, 100)).toBeCloseTo(55, 4);
  });

  it('hides cast guide during active bite/fight/snag and fades it when waiting cursor is still', () => {
    expect(computeCastGuideAlpha('nibble', 1000, 1000)).toBe(0);
    expect(computeCastGuideAlpha('strike', 1000, 1000)).toBe(0);
    expect(computeCastGuideAlpha('fighting', 1000, 1000)).toBe(0);
    expect(computeCastGuideAlpha('snagged', 1000, 1000)).toBe(0);

    expect(computeCastGuideAlpha('idle', 5000, 1000)).toBe(1);
    expect(computeCastGuideAlpha('waiting', 2000, 1000)).toBe(1);
    const midFade = computeCastGuideAlpha('waiting', 3050, 1000);
    expect(midFade).toBeGreaterThan(0);
    expect(midFade).toBeLessThan(1);
    expect(computeCastGuideAlpha('waiting', 4000, 1000)).toBe(0);
  });

  it('shows compact post-cast distance badge on landing, fades it out, and clears immediately on bite', () => {
    const idleRs = makeRodState({ phase: 'idle' });
    stepSlotVisualPose({
      slotIndex: 2,
      waterbodyId: 'wb_feedback_test',
      rs: idleRs,
      targetBendPx: 0,
      targetLeanX: -2,
      nowMs: 1000,
    });

    const castRs = makeRodState({ slotIndex: 2, phase: 'waiting', elapsedWaitingSec: 0.05, castX: 0.45, castY: 0.42 });
    const inFlight = stepSlotVisualPose({
      slotIndex: 2,
      waterbodyId: 'wb_feedback_test',
      rs: castRs,
      targetBendPx: 0,
      targetLeanX: 2,
      nowMs: 1050,
    });
    expect(inFlight.inCastFlight).toBe(true);
    expect(inFlight.castLabelAlpha).toBe(0);

    // Finish flight at t = 1500ms -> triggers splash and post-cast distance badge
    castRs.elapsedWaitingSec = 0.5;
    const landed = stepSlotVisualPose({
      slotIndex: 2,
      waterbodyId: 'wb_feedback_test',
      rs: castRs,
      targetBendPx: 0,
      targetLeanX: 2,
      nowMs: 1500,
    });
    expect(landed.inCastFlight).toBe(false);
    expect(landed.castLabelAlpha).toBe(1);

    // Mid-fade
    castRs.elapsedWaitingSec = 2.4;
    const fading = stepSlotVisualPose({
      slotIndex: 2,
      waterbodyId: 'wb_feedback_test',
      rs: castRs,
      targetBendPx: 0,
      targetLeanX: 2,
      nowMs: 3400,
    });
    expect(fading.castLabelAlpha).toBeGreaterThan(0);
    expect(fading.castLabelAlpha).toBeLessThan(1);

    // Gone after fade window
    castRs.elapsedWaitingSec = 3.2;
    const gone = stepSlotVisualPose({
      slotIndex: 2,
      waterbodyId: 'wb_feedback_test',
      rs: castRs,
      targetBendPx: 0,
      targetLeanX: 2,
      nowMs: 4200,
    });
    expect(gone.castLabelAlpha).toBe(0);

    // Fresh cast followed immediately by nibble clears the badge at once
    const recastRs = makeRodState({ slotIndex: 2, phase: 'waiting', elapsedWaitingSec: 0.05, castX: 0.6, castY: 0.5 });
    stepSlotVisualPose({ slotIndex: 2, waterbodyId: 'wb_feedback_test', rs: recastRs, targetBendPx: 0, targetLeanX: 2, nowMs: 5000 });
    recastRs.elapsedWaitingSec = 0.6;
    const recastLanded = stepSlotVisualPose({ slotIndex: 2, waterbodyId: 'wb_feedback_test', rs: recastRs, targetBendPx: 0, targetLeanX: 2, nowMs: 5600 });
    expect(recastLanded.castLabelAlpha).toBe(1);

    recastRs.phase = 'nibble';
    const onNibble = stepSlotVisualPose({ slotIndex: 2, waterbodyId: 'wb_feedback_test', rs: recastRs, targetBendPx: 0.6, targetLeanX: 2, nowMs: 5700 });
    expect(onNibble.castLabelAlpha).toBe(0);
  });

  it('keeps lift_lay near waterline and adds lateral pull drift on dip_and_pull strikes', () => {
    const liftRs = makeRodState({
      phase: 'strike',
      bite: {
        speciesId: 'bream',
        signature: 'lift_lay',
        phaseElapsedSec: 1.0,
        phaseDurationSec: 2.0,
        floatOffsetY: -10,
        floatTilt: 1.25,
        candidateTrackedId: null,
        candidateWeightKg: 1.2,
        candidateLengthCm: 42,
        candidateNickname: '',
        candidateAggression: 0.5,
      },
    });
    const liftY = computeFloatRenderOffsetY(liftRs, 1000);
    expect(liftY).toBeLessThan(0);
    expect(liftY).toBeGreaterThanOrEqual(-3.6);
    expect(computeFloatPullOffsetX(liftRs)).toBe(0);

    const pullRs = makeRodState({
      phase: 'strike',
      castX: 0.3,
      bite: {
        speciesId: 'crucian',
        signature: 'dip_and_pull',
        phaseElapsedSec: 1.0,
        phaseDurationSec: 2.0,
        floatOffsetY: 10,
        floatTilt: 0.48,
        candidateTrackedId: null,
        candidateWeightKg: 0.6,
        candidateLengthCm: 28,
        candidateNickname: '',
        candidateAggression: 0.5,
      },
    });
    expect(computeFloatRenderOffsetY(pullRs, 1000)).toBe(10);
    expect(computeFloatPullOffsetX(pullRs)).toBeGreaterThan(0);
  });
});
