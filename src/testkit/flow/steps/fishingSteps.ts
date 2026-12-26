/**
 * Fishing steps (slot selection, rig assembly, casting, deterministic autoFish loop).
 */
import { sampleBathymetry } from '../../../core/bathymetry';
import type { BakedBathymetry } from '../../../core/types';
import {
  craftLabGroundbait,
  triggerHookedFish,
  triggerSnagState,
  triggerSunkenJunk,
} from '../../eventTriggers';
import { equipRig, type LabRigSpec } from '../../stateMutations';
import type { FlowStep } from '../flowRunner';

export interface AutoFishOptions {
  readonly targetCatches?: number;
  readonly untilBite?: boolean;
  readonly maxTicks?: number;
  readonly dt?: number;
  readonly castPoints?: readonly (readonly [number, number])[];
}

const castPointCache = new Map<string, readonly (readonly [number, number])[]>();

function findDefaultCastPoints(wbId: string, baked: BakedBathymetry): readonly (readonly [number, number])[] {
  const cached = castPointCache.get(wbId);
  if (cached) return cached;
  const candidates: (readonly [number, number])[] = [];
  const ys = [0.66, 0.58, 0.5, 0.42, 0.34, 0.72];
  const xs = [0.5, 0.42, 0.58, 0.34, 0.66, 0.28, 0.72];
  for (const y of ys) {
    for (const x of xs) {
      const sample = sampleBathymetry(baked, x, y);
      if (sample.depthMeters > 0.8) {
        candidates.push([x, y]);
      }
    }
  }
  const result = candidates.length > 0 ? candidates : ([[0.5, 0.58], [0.45, 0.66]] as const);
  castPointCache.set(wbId, result);
  return result;
}

export const fishingSteps = {
  selectSlot(slot: 0 | 1 | 2): FlowStep {
    return {
      label: `выбрать слот ${slot + 1}`,
      run: (ctx) => {
        ctx.ctrl.selectSlot(slot);
      },
    };
  },

  equipRig(slot: 0 | 1 | 2, spec: LabRigSpec): FlowStep {
    return {
      label: `собрать снасть в слоте ${slot + 1} (${spec.rigMode})`,
      run: (ctx) => {
        const res = equipRig(ctx.ctrl.state, ctx.data.catalogs, slot, spec);
        if (!res.ok) throw new Error(`equipRig(${slot}) failed: ${res.errors.join('; ')}`);
      },
    };
  },

  castAt(nx: number, ny: number): FlowStep {
    return {
      label: `заброс (${nx.toFixed(2)}, ${ny.toFixed(2)})`,
      run: (ctx) => {
        ctx.ctrl.castAt(nx, ny);
      },
    };
  },

  craftGroundbait(
    baseItemId: string,
    flavorId: string | null = null,
    additiveBaitId: string | null = null,
  ): FlowStep {
    return {
      label: `замешать прикорм (${baseItemId}${flavorId ? ` + ${flavorId}` : ''})`,
      run: (ctx) => {
        const res = craftLabGroundbait(ctx.ctrl.state, ctx.data.catalogs, baseItemId, flavorId, additiveBaitId);
        if (!res.ok) throw new Error(`craftGroundbait failed: ${res.message}`);
      },
    };
  },

  triggerFight(speciesId: string, weightKg: number, distanceMeters = 16): FlowStep {
    return {
      label: `подсечь тест-рыбу (${speciesId} ${weightKg} кг)`,
      run: (ctx) => {
        const res = triggerHookedFish(ctx.ctrl.state, ctx.data.catalogs, ctx.ctrl.state.activeSlotIndex, {
          speciesId,
          weightKg,
          distanceMeters,
        });
        if (!res.ok) throw new Error(`triggerFight failed: ${res.reason}`);
      },
    };
  },

  triggerSnag(source: 'snag' | 'shore' = 'snag'): FlowStep {
    return {
      label: `спровоцировать зацеп (${source})`,
      run: (ctx) => {
        triggerSnagState(ctx.ctrl.state, ctx.ctrl.state.activeSlotIndex, source);
      },
    };
  },

  triggerJunk(kind: 'old_boot' | 'old_tire' = 'old_boot'): FlowStep {
    return {
      label: `подцепить мусор (${kind})`,
      run: (ctx) => {
        triggerSunkenJunk(ctx.ctrl.state, ctx.ctrl.state.activeSlotIndex, kind);
      },
    };
  },

  snagAction(action: 'twitch' | 'retriever' | 'break'): FlowStep {
    return {
      label: `действие на зацепе (${action})`,
      run: (ctx) => {
        if (action === 'twitch') ctx.ctrl.strike();
        else ctx.ctrl.snagAction(action);
      },
    };
  },

  autoFish(opts: AutoFishOptions = {}): FlowStep {
    const goalLabel = opts.untilBite ? 'до поклёвки' : `до ${opts.targetCatches ?? 1} пойм.`;
    return {
      label: `авто-рыбалка (${goalLabel})`,
      run: (ctx) => {
        const wbId = ctx.ctrl.getActiveWaterbodyId();
        const baked = wbId ? ctx.ctrl.getBaked(wbId) : null;
        if (!wbId || !baked) throw new Error('autoFish: not on a fishing spot');

        const maxTicks = opts.maxTicks ?? 6000;
        const dt = opts.dt ?? 0.1;
        const targetCatches = opts.targetCatches ?? (opts.untilBite ? 0 : 1);
        const startCaught = ctx.ctrl.state.player.totalCaughtCount;
        const castPoints = opts.castPoints ?? findDefaultCastPoints(wbId, baked);
        let pointIdx = 0;
        let casts = 0;
        let bites = 0;
        const evStart = ctx.events.length;
        const slotIdx = ctx.ctrl.state.activeSlotIndex;

        for (let tick = 0; tick < maxTicks; tick++) {
          const rs = ctx.ctrl.state.rodStates[slotIdx];
          if (opts.untilBite && (rs.phase === 'nibble' || rs.phase === 'strike' || rs.phase === 'fighting')) {
            return;
          }
          if (targetCatches > 0 && ctx.ctrl.state.player.totalCaughtCount - startCaught >= targetCatches) {
            return;
          }

          if (rs.phase === 'idle') {
            const pt = castPoints[pointIdx % castPoints.length] ?? [0.5, 0.58];
            pointIdx++;
            ctx.ctrl.castAt(pt[0], pt[1]);
            casts++;
          } else if (rs.phase === 'strike') {
            bites++;
            ctx.ctrl.strike();
          } else if (rs.phase === 'snagged') {
            ctx.ctrl.snagAction('break');
          }

          const phaseNow = ctx.ctrl.state.rodStates[slotIdx].phase;
          ctx.simMs += dt * 1000;
          ctx.ctrl.stepFrame({ reeling: phaseNow === 'fighting', pulling: false }, dt, ctx.simMs);

          if (opts.untilBite) {
            const pAfter = ctx.ctrl.state.rodStates[slotIdx].phase;
            if (pAfter === 'nibble' || pAfter === 'strike' || pAfter === 'fighting') return;
          }
          if (targetCatches > 0 && ctx.ctrl.state.player.totalCaughtCount - startCaught >= targetCatches) {
            return;
          }
        }

        const counts: Record<string, number> = {};
        for (let i = evStart; i < ctx.events.length; i++) {
          const k = ctx.events[i]!.kind;
          counts[k] = (counts[k] ?? 0) + 1;
        }
        const caughtDelta = ctx.ctrl.state.player.totalCaughtCount - startCaught;
        throw new Error(
          `autoFish timed out after ${maxTicks} ticks on "${wbId}" (casts=${casts}, bites=${bites}, caught=${caughtDelta}, events=${JSON.stringify(counts)}, lastPhase=${ctx.ctrl.state.rodStates[slotIdx].phase})`,
        );
      },
    };
  },
};
