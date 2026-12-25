/**
 * Aggregated flow steps registry for modular and chained tests.
 */
import type { FlowContext } from '../flowContext';
import type { FlowStep } from '../flowRunner';
import { economySteps } from './economySteps';
import { fishingSteps } from './fishingSteps';
import { worldSteps } from './worldSteps';

export const steps = {
  ...worldSteps,
  ...economySteps,
  ...fishingSteps,

  expect(label: string, predicate: (ctx: FlowContext) => boolean | string): FlowStep {
    return {
      label: `проверка: ${label}`,
      run: (ctx) => {
        const res = predicate(ctx);
        if (res === true) return;
        throw new Error(typeof res === 'string' ? res : `Assertion failed: ${label}`);
      },
    };
  },

  custom(label: string, fn: (ctx: FlowContext) => void | Promise<void>): FlowStep {
    return { label, run: fn };
  },
};
