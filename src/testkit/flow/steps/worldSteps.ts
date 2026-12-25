/**
 * World, travel, camping, time, and save/load roundtrip steps for flow chains.
 */
import { eatFood, sleep } from '../../../core/camping';
import { createRng } from '../../../core/rng';
import { setSimTime, teleport } from '../../stateMutations';
import { roundtripState } from '../flowContext';
import type { FlowStep } from '../flowRunner';

export const worldSteps = {
  teleport(nodeId: string): FlowStep {
    return {
      label: `телепорт → ${nodeId}`,
      run: (ctx) => {
        const res = teleport(ctx.ctrl.state, ctx.data.catalogs, nodeId);
        if (!res.ok) throw new Error(`teleport failed: ${res.reason}`);
      },
    };
  },

  travel(nodeId: string): FlowStep {
    return {
      label: `переход → ${nodeId}`,
      run: (ctx) => {
        const prev = ctx.ctrl.state.player.currentNodeId;
        ctx.ctrl.travel(nodeId);
        const now = ctx.ctrl.state.player.currentNodeId;
        if (now !== nodeId) {
          throw new Error(`travel failed: expected nodeId "${nodeId}", stayed at "${prev}"`);
        }
      },
    };
  },

  sleep(mode: 'tent' | 'cabin', hours: number): FlowStep {
    return {
      label: `сон (${mode}, ${hours} ч)`,
      run: (ctx) => {
        const rng = createRng(ctx.ctrl.state.seed ^ Math.round(ctx.simMs) ^ 991);
        const res = sleep(ctx.ctrl.state, hours, mode, ctx.data.catalogs, rng);
        if (!res.ok) throw new Error(`sleep failed: ${res.reason}`);
      },
    };
  },

  eat(foodItemId: string): FlowStep {
    return {
      label: `еда: ${foodItemId}`,
      run: (ctx) => {
        const res = eatFood(ctx.ctrl.state, foodItemId, ctx.data.catalogs.shop);
        if (!res.ok) throw new Error(`eatFood failed: ${res.reason}`);
      },
    };
  },

  setTime(day: number, hour: number): FlowStep {
    return {
      label: `время: д${day} ${hour.toFixed(1)}ч`,
      run: (ctx) => {
        setSimTime(ctx.ctrl.state, day, hour);
      },
    };
  },

  saveLoadRoundtrip(): FlowStep {
    return {
      label: 'проверка save/load стыка',
      run: (ctx) => {
        const before = ctx.ctrl.state;
        const snapshot = roundtripState(before);
        const fields: readonly [string, unknown, unknown][] = [
          ['player', before.player, snapshot.player],
          ['inventory', before.inventory, snapshot.inventory],
          ['keepnet', before.keepnet, snapshot.keepnet],
          ['rigSlots', before.rigSlots, snapshot.rigSlots],
        ];
        for (const [name, a, b] of fields) {
          if (JSON.stringify(a) !== JSON.stringify(b)) {
            throw new Error(`save/load roundtrip mismatch in "${name}"`);
          }
        }
      },
    };
  },
};
