/**
 * Main concurrent 3-slot fishing tick orchestrator.
 */
import { buildEcosystemSpeciesCounts, getNightBlend, type EcosystemSpeciesCounts } from '../ecology';
import {
  computeRigStrengths,
  findBaitDef,
  findHookOrToolDef,
  findReelDef,
  getInventoryItem,
  pruneExpiredInventory,
} from '../inventory';
import { clamp, rngRange, type RngFn } from '../rng';
import type { BakedBathymetry, GameCatalogs, GameEvent, GameState } from '../types';
import { advanceWeather } from '../weather';
import { updateBiteAnimation } from './biteGenerator';
import { getCurrentSimHours, pushEventFeed, retrieveToIdle } from './casting';
import { stepFightPhysics } from './fightPhysics';
import { resolveFightOutcome } from './outcomeHandlers';
import { maybeTriggerFightSnag } from './snagHazard';
import { stepWaitingSlot } from './waitingPhase';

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
  if (state.inventory.some((i) => i.expiresAtHours !== undefined)) {
    events.push(...pruneExpiredInventory(state, catalogs.shop));
  }

  if (!baked) return events;
  const eco = state.ecosystems[baked.waterbodyId];
  if (!eco) return events;

  const currentSimHours = getCurrentSimHours(state);
  if (eco.chumPatches.length > 0) {
    eco.chumPatches = eco.chumPatches.filter((p) => currentSimHours - p.createdAtHours < p.durationGameHours);
  }
  let sharedCounts: EcosystemSpeciesCounts | undefined;

  for (const idx of [0, 1, 2] as const) {
    const rs = state.rodStates[idx];
    const slot = state.rigSlots[idx];
    if (rs.phase === 'idle' || rs.phase === 'snagged') continue;

    if (rs.phase === 'waiting') {
      sharedCounts ??= buildEcosystemSpeciesCounts(eco);
      events.push(...stepWaitingSlot({ state, slotIndex: idx, dtSec, currentSimHours, baked, eco, catalogs, rng, precomputedCounts: sharedCounts }));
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
          strengths?.biteAlarmDef &&
          prevElapsed < 1.8 &&
          b.phaseElapsedSec >= 1.8
        ) {
          events.push({ kind: 'bell_ring', message: '', slotIndex: idx, rigType: 'feeder', alarmStyle: strengths.biteAlarmDef.soundStyle });
        }

        if (b.phaseElapsedSec >= b.phaseDurationSec) {
          if (rs.phase === 'nibble') {
            rs.phase = 'strike';
            b.phaseElapsedSec = 0;
            const nightPen = rigType === 'float' ? getNightBlend(state.player.simHour) * (1 - (strengths?.floatDef?.nightVisibility ?? 0.3)) * 0.7 : 0;
            const bonusSec =
              (strengths?.floatDef?.biteWindowBonusSec ?? 0) +
              (strengths?.biteAlarmDef?.biteWindowBonusSec ?? 0) +
              (rigType === 'feeder' && strengths?.feederMount === 'paternoster' ? 0.5 : 0) +
              ((strengths?.sensitivity ?? 1) - 1) * 0.65 -
              nightPen;
            b.phaseDurationSec = clamp(rngRange(rng, 3.2, 5.0) + bonusSec, 2.4, 7.2);
            const alarmStyle = rigType === 'feeder' ? strengths?.biteAlarmDef?.soundStyle : undefined;
            const msg =
              rigType === 'feeder'
                ? alarmStyle === 'electronic'
                  ? `[Слот ${idx + 1}] ⚡ ПИЩИТ СИГНАЛИЗАТОР! Подсекайте [Space]!`
                  : alarmStyle
                    ? `[Слот ${idx + 1}] 🔔 ЗВЕНИТ КОЛОКОЛЬЧИК! Подсекайте [Space]!`
                    : `[Слот ${idx + 1}] ГНЁТСЯ ВЕРШИНКА! Подсекайте [Space]!`
                : `[Слот ${idx + 1}] ПОКЛЁВКА! Жмите [Space] или подсекайте!`;
            events.push({ kind: 'bite_strike', message: msg, slotIndex: idx, rigType, alarmStyle });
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
      const hookItem = getInventoryItem(state, slot.hookInstanceId);
      const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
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
        shockAbsorption: strengths.shockAbsorption,
        dragSmoothness: strengths.dragSmoothness,
        lineStretch: strengths.lineStretch,
        escapeReduction: (hookDef?.escapeReduction ?? 0) + (strengths.feederGumDef?.escapeReduction ?? 0),
      });

      rs.rodLoadRatio = res.rodLoadRatio;
      rs.lineLoadRatio = res.lineLoadRatio;
      rs.lineOutMeters = rs.hooked.distanceMeters;

      const rodItem = getInventoryItem(state, slot.rodInstanceId);
      if (rodItem && res.rodLoadRatio > 0.55) {
        rodItem.durability = clamp(
          rodItem.durability - (res.rodLoadRatio * 0.0014 * dtSec) / Math.max(0.5, strengths.wearResistance),
          0.05,
          1,
        );
      }
      const lineItem = getInventoryItem(state, slot.lineInstanceId);
      if (lineItem && res.lineLoadRatio > 0.5) {
        lineItem.durability = clamp(lineItem.durability - res.lineLoadRatio * 0.0022 * dtSec, 0.05, 1);
      }

      const sp = rs.hooked.isJunk ? null : catalogs.speciesMap[rs.hooked.speciesId] ?? null;
      if (res.outcome === 'ongoing' && sp) {
        const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
        const fightSnag = maybeTriggerFightSnag({
          state, slotIndex: idx, baked, eco, species: sp, strengths, hookDef, baitDef,
          pulling: isCtrlActive && controls.pulling, lineLoadRatio: res.lineLoadRatio, dtSec, rng,
        });
        if (fightSnag?.outcome === 'snagged') {
          events.push(...fightSnag.events);
          continue;
        }
        if (fightSnag?.outcome === 'line_break' && rs.hooked) {
          events.push(
            ...resolveFightOutcome({
              state, slotIndex: idx, outcome: 'line_break', hooked: rs.hooked, species: sp,
              strengths, eco, waterbodyId: baked.waterbodyId, catalogs, rng,
            }),
          );
          rs.lastOutcome = 'line_break';
          retrieveToIdle(state, idx);
          continue;
        }
      }
      if (res.outcome !== 'ongoing' && res.outcome !== 'snagged' && (sp || rs.hooked.isJunk)) {
        events.push(
          ...resolveFightOutcome({
            state, slotIndex: idx, outcome: res.outcome, hooked: rs.hooked, species: sp,
            strengths, eco, waterbodyId: baked.waterbodyId, catalogs, rng,
          }),
        );
        rs.lastOutcome = res.outcome;
        retrieveToIdle(state, idx);
      }
    }
  }

  return events;
}
