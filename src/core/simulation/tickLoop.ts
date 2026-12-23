/**
 * Main concurrent 3-slot fishing tick orchestrator.
 */
import { sampleBathymetry } from '../bathymetry';
import { evaluateSpotSpeciesRates } from '../ecology';
import {
  computeRigStrengths,
  findBaitDef,
  findHookOrToolDef,
  findReelDef,
  getInventoryItem,
  pruneExpiredInventory,
} from '../inventory';
import { clamp, rngRange, rngWeightedPick, type RngFn } from '../rng';
import type { BakedBathymetry, GameCatalogs, GameEvent, GameState } from '../types';
import { advanceWeather } from '../weather';
import { pickCandidateFishForSpecies, updateBiteAnimation } from './biteGenerator';
import { getCurrentSimHours, pushEventFeed, retrieveToIdle } from './casting';
import { stepFightPhysics } from './fightPhysics';
import { resolveFightOutcome } from './outcomeHandlers';

export const FISHING_TIME_SCALE_MIN_PER_SEC = 1.0;

export function stepFishingTick(
  state: GameState,
  controls: { reeling: boolean; pulling: boolean },
  dtSec: number,
  baked: BakedBathymetry | null,
  catalogs: GameCatalogs,
  rng: RngFn,
  options?: { externalWeather?: boolean },
): GameEvent[] {
  const events: GameEvent[] = [];
  if (dtSec <= 0) return events;

  const dtGameHours = (dtSec * FISHING_TIME_SCALE_MIN_PER_SEC) / 60;
  state.player.simHour += dtGameHours;
  if (state.player.simHour >= 24) {
    state.player.simHour -= 24;
    state.player.simDay += 1;
  }

  const fightingActive = state.rodStates[state.activeSlotIndex].phase === 'fighting';
  const heatFactor = state.weather.condition === 'clear' && state.weather.airTempC >= 22 ? 1.25 : 1.0;
  state.player.hunger = clamp(state.player.hunger - dtGameHours * 2.1, 0, 100);
  state.player.thirst = clamp(state.player.thirst - dtGameHours * 2.7 * heatFactor, 0, 100);
  state.player.energy = clamp(state.player.energy - dtGameHours * (fightingActive ? 7.5 : 1.4), 0, 100);
  if (!options?.externalWeather) {
    state.weather = advanceWeather(state.weather, dtGameHours, state.player.simHour, rng);
  }
  events.push(...pruneExpiredInventory(state, catalogs.shop));

  if (!baked) return events;
  const eco = state.ecosystems[baked.waterbodyId];
  if (!eco) return events;

  const currentSimHours = getCurrentSimHours(state);
  eco.chumPatches = eco.chumPatches.filter((p) => currentSimHours - p.createdAtHours < p.durationGameHours);

  for (const idx of [0, 1, 2] as const) {
    const rs = state.rodStates[idx];
    const slot = state.rigSlots[idx];
    if (rs.phase === 'idle' || rs.phase === 'snagged') continue;

    if (rs.phase === 'waiting') {
      rs.elapsedWaitingSec += dtSec;
      const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
      const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
      if (!strengths || !baitDef) continue;

      const sample = sampleBathymetry(baked, rs.castX, rs.castY);
      rs.effectiveHookDepth =
        strengths.rigType === 'feeder' ? sample.depthMeters : Math.min(sample.depthMeters, slot.floatDepthMeters);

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
      });

      const totalRate = rates.reduce((sum, r) => sum + r.ratePerMin, 0);
      const onboardingPacing =
        state.player.totalCaughtCount === 0 ? 1.45 : state.player.totalCaughtCount < 3 ? 1.2 : 1.0;
      if (totalRate > 0.001 && rng() < 1 - Math.exp(-(totalRate * 0.42 * onboardingPacing * dtSec) / 10)) {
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
        if (!sp) continue;
        const cand = pickCandidateFishForSpecies(
          eco,
          sp,
          baitDef.category,
          rs.castX,
          rs.castY,
          sample.inShelter,
          sample.nearSnag?.trophyWeightBonus ?? 0,
          rng,
          { hookSize: hookDef?.size, maxSafeWeightKg },
        );
        if (!cand) continue;

        rs.phase = 'nibble';
        rs.bite = {
          speciesId: sp.id,
          signature: sp.biteSignature,
          phaseElapsedSec: 0,
          phaseDurationSec: rngRange(rng, 1.3, 2.8),
          floatOffsetY: 0,
          floatTilt: 0,
          candidateTrackedId: cand.trackedId,
          candidateWeightKg: cand.weightKg,
          candidateLengthCm: cand.lengthCm,
          candidateNickname: cand.nickname,
          candidateAggression: cand.aggression,
        };
        events.push({
          kind: 'nibble',
          message: `[Слот ${idx + 1}] Осторожное прикосновение...`,
          slotIndex: idx,
          rigType: strengths.rigType,
        });
      }
      continue;
    }

    if (rs.phase === 'nibble' || rs.phase === 'strike') {
      const prevElapsed = rs.bite?.phaseElapsedSec ?? 0;
      updateBiteAnimation(rs, dtSec);
      const b = rs.bite;
      if (b) {
        const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
        const rigType = strengths?.rigType;
        if (
          rs.phase === 'strike' &&
          rigType === 'feeder' &&
          prevElapsed < 1.8 &&
          b.phaseElapsedSec >= 1.8
        ) {
          events.push({ kind: 'bell_ring', message: '', slotIndex: idx, rigType: 'feeder' });
        }

        if (b.phaseElapsedSec >= b.phaseDurationSec) {
          if (rs.phase === 'nibble') {
            rs.phase = 'strike';
            b.phaseElapsedSec = 0;
            b.phaseDurationSec = rngRange(rng, 3.2, 5.2);
            const msg =
              rigType === 'feeder'
                ? `[Слот ${idx + 1}] 🔔 ЗВЕНИТ КОЛОКОЛЬЧИК! Подсекайте [Space]!`
                : `[Слот ${idx + 1}] ПОКЛЁВКА! Жмите [Space] или подсекайте!`;
            events.push({ kind: 'bite_strike', message: msg, slotIndex: idx, rigType });
            pushEventFeed(state, msg);
          } else {
            rs.phase = 'waiting';
            rs.bite = null;
            events.push({ kind: 'log', message: `[Слот ${idx + 1}] Рыба бросила наживку.`, slotIndex: idx });
          }
        }
      }
      continue;
    }

    if (rs.phase === 'fighting' && rs.hooked) {
      const isCtrlActive = idx === state.activeSlotIndex;
      const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
      if (!strengths) {
        retrieveToIdle(state, idx);
        continue;
      }
      const reelItem = getInventoryItem(state, slot.reelInstanceId);
      const reelDef = reelItem ? findReelDef(catalogs.shop, reelItem.itemId) : null;
      const speedMult = 0.55 + (slot.retrieveSpeedLevel ?? 3) * 0.15;

      const res = stepFightPhysics({
        hooked: rs.hooked,
        rodMaxLoadKg: strengths.rodMaxLoadKg,
        reelDragMaxKg: strengths.reelDragMaxKg,
        effectiveLineBreakKg: strengths.effectiveLineBreakKg,
        dragLevel: slot.dragLevel,
        retrieveSpeedMps: (reelDef?.retrieveSpeedMps ?? 1.0) * speedMult,
        hasAntiBiteOff: strengths.hasAntiBiteOff,
        reeling: isCtrlActive && controls.reeling,
        pulling: isCtrlActive && controls.pulling,
        dtSec,
        rng,
      });

      rs.rodLoadRatio = res.rodLoadRatio;
      rs.lineLoadRatio = res.lineLoadRatio;
      rs.lineOutMeters = rs.hooked.distanceMeters;

      const rodItem = getInventoryItem(state, slot.rodInstanceId);
      if (rodItem && res.rodLoadRatio > 0.55) {
        rodItem.durability = clamp(rodItem.durability - res.rodLoadRatio * 0.0014 * dtSec, 0.05, 1);
      }
      const lineItem = getInventoryItem(state, slot.lineInstanceId);
      if (lineItem && res.lineLoadRatio > 0.5) {
        lineItem.durability = clamp(lineItem.durability - res.lineLoadRatio * 0.0022 * dtSec, 0.05, 1);
      }

      const sp = catalogs.speciesMap[rs.hooked.speciesId];
      if (res.outcome !== 'ongoing' && res.outcome !== 'snagged' && sp) {
        events.push(
          ...resolveFightOutcome({
            state,
            slotIndex: idx,
            outcome: res.outcome,
            hooked: rs.hooked,
            species: sp,
            strengths,
            eco,
            waterbodyId: baked.waterbodyId,
            catalogs,
            rng,
          }),
        );
        rs.lastOutcome = res.outcome;
        retrieveToIdle(state, idx);
      }
    }
  }

  return events;
}
