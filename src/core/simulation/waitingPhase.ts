/**
 * Waiting-phase bite generation for a single cast rod slot (Single Responsibility).
 */
import { sampleBathymetry } from '../bathymetry';
import { evaluateSpotSpeciesRates, getBaitSizeTrophyBias, type EcosystemSpeciesCounts } from '../ecology';
import {
  computeRigStrengths,
  findBaitDef,
  findHookOrToolDef,
  getInventoryItem,
} from '../inventory';
import { rngRange, rngWeightedPick, type RngFn } from '../rng';
import type {
  BakedBathymetry,
  GameCatalogs,
  GameEvent,
  GameState,
  WaterbodyEcosystem,
} from '../types';
import { pickCandidateFishForSpecies } from './biteGenerator';
import { pushEventFeed } from './casting';
import { computeJunkHookChance, createHookedJunk, pickSunkenJunkKind } from './junkLogic';

export function stepWaitingSlot(params: {
  readonly state: GameState;
  readonly slotIndex: 0 | 1 | 2;
  readonly dtSec: number;
  readonly currentSimHours: number;
  readonly baked: BakedBathymetry;
  readonly eco: WaterbodyEcosystem;
  readonly catalogs: GameCatalogs;
  readonly rng: RngFn;
  readonly precomputedCounts?: EcosystemSpeciesCounts;
}): GameEvent[] {
  const { state, slotIndex: idx, dtSec, currentSimHours, baked, eco, catalogs, rng, precomputedCounts } = params;
  const rs = state.rodStates[idx];
  const slot = state.rigSlots[idx];
  const events: GameEvent[] = [];

  rs.elapsedWaitingSec += dtSec;
  const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
  const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
  if (!strengths || !baitDef) return events;

  const sample = sampleBathymetry(baked, rs.castX, rs.castY);
  rs.effectiveHookDepth =
    strengths.rigType === 'feeder'
      ? sample.depthMeters
      : strengths.rigType === 'spin'
        ? Math.min(sample.depthMeters, baitDef.runningDepthMeters ?? 2.0)
        : Math.min(sample.depthMeters, slot.floatDepthMeters);

  const mountShyness = strengths.rigType === 'feeder' && strengths.feederMount === 'inline' ? 0.2 : 0;
  const mountCurrent = strengths.rigType === 'feeder' && strengths.feederMount === 'paternoster' ? 0.12 : 0;
  const { rates } = evaluateSpotSpeciesRates({
    eco,
    speciesCatalog: catalogs.species,
    speciesMap: catalogs.speciesMap,
    sample,
    hookDepthMeters: rs.effectiveHookDepth,
    bait: baitDef,
    lineDiameterMm: strengths.lineDiameterMm,
    simHour: state.player.simHour,
    currentSimHours,
    currentStrength: baked.currentStrength,
    weather: state.weather,
    groundbaitFlavors: catalogs.shop.groundbaitFlavors,
    precomputedCounts,
    rigModifiers: {
      lineVisibilityMult: strengths.lineVisibilityMult,
      shynessReduction: (strengths.floatDef?.shynessReduction ?? 0) + mountShyness,
      currentBonus:
        (strengths.floatDef?.currentBonus ?? 0) +
        (strengths.feederWeightDef?.currentHoldBonus ?? 0) +
        mountCurrent,
      chumBonusMult: strengths.feederWeightDef?.chumBonusMult ?? 1.0,
    },
  });

  const totalRate = rates.reduce((sum, r) => sum + r.ratePerMin, 0);
  const onboardingPacing =
    state.player.totalCaughtCount === 0 ? 1.45 : state.player.totalCaughtCount < 3 ? 1.2 : 1.0;
  if (totalRate <= 0.001 || rng() >= 1 - Math.exp(-(totalRate * 0.42 * onboardingPacing * dtSec) / 10)) {
    return events;
  }

  const waitJunkChance =
    state.player.totalCaughtCount >= 2
      ? computeJunkHookChance(sample, rs.effectiveHookDepth, strengths.rigType, 'wait')
      : 0;
  if (waitJunkChance > 0 && rng() < waitJunkChance) {
    const kind = pickSunkenJunkKind(sample, rng);
    rs.phase = 'fighting';
    rs.hooked = createHookedJunk({
      kind,
      distanceMeters: Math.max(5, rs.lineOutMeters),
      castX: rs.castX,
      castY: rs.castY,
      rng,
    });
    const msg = `[Слот ${idx + 1}] Глухая потяжка со дна — похоже, зацепился донный мусор! Тяните [G] или отцепите [X].`;
    events.push({ kind: 'hooked', message: msg, slotIndex: idx });
    pushEventFeed(state, msg);
    return events;
  }

  const hookItem = getInventoryItem(state, slot.hookInstanceId);
  const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
  const maxSafeWeightKg =
    state.player.totalCaughtCount < 3
      ? Math.max(0.45, strengths.effectiveLineBreakKg * 0.55)
      : undefined;
  const pickedId = rngWeightedPick(
    rng,
    rates.map((r) => {
      const spDef = catalogs.speciesMap[r.speciesId];
      const safeWeightMult =
        maxSafeWeightKg !== undefined && spDef && spDef.minWeightKg > maxSafeWeightKg ? 0.12 : 1;
      return { item: r.speciesId, weight: r.ratePerMin * safeWeightMult };
    }),
  );
  const sp = pickedId ? catalogs.speciesMap[pickedId] : null;
  if (!sp) return events;

  const pickedRate = rates.find((r) => r.speciesId === sp.id);
  const methodBias =
    strengths.rigType === 'feeder'
      ? (strengths.feederWeightDef?.trophyBias ?? 0) + (strengths.feederMount === 'method' ? 0.14 : 0)
      : 0;
  const baitTrophyBias =
    getBaitSizeTrophyBias(baitDef) +
    (baitDef.trophyBias ?? 0) +
    (baitDef.speciesTrophyBias?.[sp.id] ?? 0) +
    (pickedRate?.trophyBiasBonus ?? 0);
  const cand = pickCandidateFishForSpecies(
    eco, sp, baitDef.category, rs.castX, rs.castY,
    sample.inShelter || methodBias > 0,
    (sample.nearSnag?.trophyWeightBonus ?? 0) + methodBias,
    rng, { hookSize: hookDef?.size, maxSafeWeightKg, baitTrophyBias },
  );
  if (!cand) return events;

  rs.phase = 'nibble';
  rs.bite = {
    speciesId: sp.id, signature: sp.biteSignature, phaseElapsedSec: 0, phaseDurationSec: rngRange(rng, 1.3, 2.8),
    floatOffsetY: 0, floatTilt: 0, candidateTrackedId: cand.trackedId, candidateWeightKg: cand.weightKg,
    candidateLengthCm: cand.lengthCm, candidateNickname: cand.nickname, candidateAggression: cand.aggression,
  };
  const nibbleAlarm = strengths.rigType === 'feeder' && strengths.biteAlarmDef?.alertsOnNibble
    ? strengths.biteAlarmDef.soundStyle
    : undefined;
  events.push({
    kind: 'nibble',
    message: `[Слот ${idx + 1}] Осторожное прикосновение...`,
    slotIndex: idx,
    rigType: strengths.rigType,
    alarmStyle: nibbleAlarm,
  });
  return events;
}
