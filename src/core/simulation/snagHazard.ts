/**
 * Probabilistic snag & shoreline-root hazard model for retrieval, dragging, and fighting.
 * Preserves T-02: hooks suspended strictly above a snag's top height always have 0 snag probability.
 * Rewards attentive fighting: pulling aggressively near snags/shore increases snag & snap risk,
 * while careful reeling, weedless gear, and Paternoster rigs reduce it.
 */
import { isHookInsideSnag, sampleBathymetry } from '../bathymetry';
import { computeSnagProbability } from '../ecology';
import { recordFishOutcome } from '../ecosystem';
import { clamp, lerp, type RngFn } from '../rng';
import type {
  BaitDef,
  BakedBathymetry,
  BathymetrySample,
  GameEvent,
  GameState,
  HookOrToolDef,
  RigEffectiveStrengths,
  RigType,
  SpeciesDef,
  WaterbodyEcosystem,
} from '../types';
import { pushEventFeed } from './casting';

export interface SnagHazardEvaluation {
  readonly probability: number;
  readonly source: 'snag' | 'shore';
  readonly snagId: string;
  readonly label: string;
}

const ZERO_HAZARD: SnagHazardEvaluation = { probability: 0, source: 'snag', snagId: '', label: '' };

/**
 * Probabilistic shoreline snag chance (reeds, roots, shallow stones near the bank).
 * Only applies within shoreDistanceNorm < 0.14 when hook/lure travels near the bottom.
 */
export function computeShorelineSnagChance(
  sample: BathymetrySample,
  hookDepthMeters: number,
  rigType: RigType,
  hookDef: HookOrToolDef | null,
  baitDef: BaitDef | null,
): number {
  if (sample.shoreDistanceNorm >= 0.14) return 0;
  if (sample.depthMeters - hookDepthMeters > 0.35) return 0;
  const hasShoreHazard = sample.coverBonus >= 0.18 || sample.depthMeters <= 0.92;
  if (!hasShoreHazard) return 0;

  const proximity = clamp((0.14 - sample.shoreDistanceNorm) / 0.14, 0.15, 1);
  const rigMult = rigType === 'spin' ? 1.15 : rigType === 'feeder' ? 0.85 : 0.38;
  const hookMult = hookDef?.weedless ? (hookDef.snagFactor ?? 0.35) : 1.0;
  const lureMult = rigType === 'spin' && baitDef?.snagFactor !== undefined ? baitDef.snagFactor : 1.0;
  const coverMult = 0.6 + clamp(sample.coverBonus, 0, 1) * 0.9;

  return clamp(0.14 * proximity * rigMult * hookMult * lureMult * coverMult, 0, 0.24);
}

/**
 * Evaluates probabilistic snag risk during a single retrieval/drag step or empty hookset.
 * Never deterministic (strictly capped <= 0.56) so passing a snag carries realistic risk, not a trap.
 */
export function evaluatePassSnagHazard(params: {
  readonly sample: BathymetrySample;
  readonly hookDepthMeters: number;
  readonly strengths: RigEffectiveStrengths;
  readonly hookDef: HookOrToolDef | null;
  readonly baitDef: BaitDef | null;
  readonly stepScale?: number;
}): SnagHazardEvaluation {
  const { sample, hookDepthMeters, strengths, hookDef, baitDef, stepScale = 0.52 } = params;

  let snagProb = 0;
  if (sample.nearSnag) {
    snagProb = computeSnagProbability(
      sample.nearSnag,
      sample.depthMeters,
      hookDepthMeters,
      strengths.rigType,
      hookDef,
      sample.snagDistanceNorm,
    );
    if (strengths.rigType === 'feeder' && strengths.feederMount === 'paternoster') snagProb *= 0.8;
    if (strengths.rigType === 'spin' && baitDef?.snagFactor !== undefined) snagProb *= baitDef.snagFactor;
    snagProb = clamp(snagProb * stepScale, 0, 0.56);
  }

  const shoreProb = computeShorelineSnagChance(sample, hookDepthMeters, strengths.rigType, hookDef, baitDef);

  if (snagProb >= shoreProb && snagProb > 0 && sample.nearSnag) {
    return { probability: snagProb, source: 'snag', snagId: sample.nearSnag.id, label: 'Коряга на дне' };
  }
  if (shoreProb > 0) {
    return { probability: shoreProb, source: 'shore', snagId: 'shore_roots', label: 'Береговые корни и трава' };
  }
  return ZERO_HAZARD;
}

/**
 * Probabilistic snag/abrasion rate (per second) while fighting a hooked fish through a snag
 * or dense shoreline cover. Careful fighting (not forcing/yanking at redline) lowers risk sharply.
 */
export function evaluateFightSnagRatePerSec(params: {
  readonly sample: BathymetrySample;
  readonly hookDepthMeters: number;
  readonly strengths: RigEffectiveStrengths;
  readonly hookDef: HookOrToolDef | null;
  readonly baitDef: BaitDef | null;
  readonly pulling: boolean;
  readonly lineLoadRatio: number;
}): SnagHazardEvaluation {
  const { sample, hookDepthMeters, strengths, hookDef, baitDef, pulling, lineLoadRatio } = params;
  const recklessMult = (pulling ? 1.45 : 0.78) * (lineLoadRatio > 0.72 ? 1.35 : lineLoadRatio < 0.45 ? 0.72 : 1.0);

  let snagRate = 0;
  if (
    sample.nearSnag &&
    sample.snagDistanceNorm <= sample.nearSnag.radiusNorm &&
    isHookInsideSnag(hookDepthMeters, sample.depthMeters, sample.nearSnag)
  ) {
    const raw = computeSnagProbability(
      sample.nearSnag,
      sample.depthMeters,
      hookDepthMeters,
      strengths.rigType,
      hookDef,
      sample.snagDistanceNorm,
    );
    const lureMult = strengths.rigType === 'spin' && baitDef?.snagFactor !== undefined ? baitDef.snagFactor : 1.0;
    const mountMult = strengths.rigType === 'feeder' && strengths.feederMount === 'paternoster' ? 0.8 : 1.0;
    snagRate = clamp(raw * 0.22 * lureMult * mountMult * recklessMult, 0, 0.16);
  }

  const shoreBase = computeShorelineSnagChance(sample, hookDepthMeters, strengths.rigType, hookDef, baitDef);
  const shoreRate = clamp(shoreBase * 0.36 * recklessMult, 0, 0.11);

  if (snagRate >= shoreRate && snagRate > 0 && sample.nearSnag) {
    return { probability: snagRate, source: 'snag', snagId: sample.nearSnag.id, label: 'Коряга' };
  }
  if (shoreRate > 0) {
    return { probability: shoreRate, source: 'shore', snagId: 'shore_roots', label: 'Береговые корни' };
  }
  return ZERO_HAZARD;
}

/**
 * Checks whether a fighting fish drags the line into a nearby snag or shoreline root cover.
 * Returns null if no snag occurs; returns 'line_break' on reckless high-tension abrasion snap,
 * or 'snagged' when the fish shakes loose and leaves the hook stuck in the obstacle.
 */
export function maybeTriggerFightSnag(params: {
  readonly state: GameState;
  readonly slotIndex: 0 | 1 | 2;
  readonly baked: BakedBathymetry;
  readonly eco: WaterbodyEcosystem;
  readonly species: SpeciesDef;
  readonly strengths: RigEffectiveStrengths;
  readonly hookDef: HookOrToolDef | null;
  readonly baitDef: BaitDef | null;
  readonly pulling: boolean;
  readonly lineLoadRatio: number;
  readonly dtSec: number;
  readonly rng: RngFn;
}): { readonly outcome: 'snagged' | 'line_break'; readonly events: GameEvent[] } | null {
  const { state, slotIndex, baked, eco, species, strengths, hookDef, baitDef, pulling, lineLoadRatio, dtSec, rng } = params;
  const rs = state.rodStates[slotIndex];
  const hooked = rs.hooked;
  if (!hooked || hooked.isJunk || dtSec <= 0) return null;

  const progress = clamp(hooked.distanceMeters / Math.max(4, hooked.initialDistanceMeters), 0.06, 1);
  const curX = lerp(0.5, rs.castX, progress);
  const curY = lerp(0.94, rs.castY, progress);
  const sample = sampleBathymetry(baked, curX, curY);
  const hookDepth = strengths.rigType === 'float'
    ? Math.min(sample.depthMeters, rs.effectiveHookDepth)
    : sample.depthMeters;

  const hazard = evaluateFightSnagRatePerSec({
    sample,
    hookDepthMeters: hookDepth,
    strengths,
    hookDef,
    baitDef,
    pulling,
    lineLoadRatio,
  });
  if (hazard.probability <= 0) return null;

  const pStep = 1 - Math.exp(-hazard.probability * dtSec);
  if (rng() >= pStep) return null;

  if (lineLoadRatio > 0.78 && rng() < 0.35) {
    return { outcome: 'line_break', events: [] };
  }

  recordFishOutcome({
    eco,
    species,
    outcome: 'escaped',
    baitCategory: hooked.baitCategory,
    weightKg: hooked.weightKg,
    x: curX,
    y: curY,
    trackedFishId: hooked.trackedFishId,
    nickname: hooked.nickname,
    lostGearName: null,
    rng,
  });

  rs.castX = curX;
  rs.castY = curY;
  rs.waterDepthAtCast = sample.depthMeters;
  rs.effectiveHookDepth = hookDepth;
  rs.phase = 'snagged';
  rs.hooked = null;
  rs.rodLoadRatio = 0;
  rs.lineLoadRatio = 0;
  rs.snag = {
    snagId: hazard.snagId,
    source: hazard.source,
    label: hazard.label,
    twitchAttempts: 0,
    maxTwitchAttempts: 3,
  };
  const msg = `[Слот ${slotIndex + 1}] ${species.name} ушёл в ${hazard.label.toLowerCase()} и сошёл — снасть в ЗАЦЕПЕ! Жмите «Отстрел» [Space] или «Отцеп»!`;
  pushEventFeed(state, msg);
  return { outcome: 'snagged', events: [{ kind: 'snagged', message: msg, slotIndex }] };
}
