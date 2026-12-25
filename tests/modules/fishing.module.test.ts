import { describe, it } from 'vitest';
import { loadGameData } from '../../src/data/catalogs';
import {
  createFlowContext,
  expectFlow,
  listFishingSpots,
  steps,
} from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;

describe('Module: Fishing (all spots, float/feeder/spin rigs)', () => {
  it('reaches a bite on every fishing spot with super_inventory', async () => {
    for (const spot of listFishingSpots(catalogs)) {
      const ctx = createFlowContext({ data, presetId: 'super_inventory', seed: 20261223 });
      await expectFlow(ctx, [
        steps.teleport(spot.id),
        steps.selectSlot(0),
        steps.autoFish({ untilBite: true, maxTicks: 6000 }),
      ]);
    }
  });

  it('catches 2 fish cleanly on spot_chiganak without breaking the rod', async () => {
    const ctx = createFlowContext({ data, presetId: 'super_inventory', seed: 20261223 });
    await expectFlow(ctx, [
      steps.teleport('spot_chiganak'),
      steps.selectSlot(0),
      steps.autoFish({ targetCatches: 2, maxTicks: 6000 }),
      steps.expect('нет поломки удилища', (c) => !c.events.some((e) => e.kind === 'rod_break')),
      steps.expect('садок пополнился на 2 рыбы', (c) => c.ctrl.state.keepnet.length === 2),
    ]);
  });

  it('feeder slot (1) and spin slot (2) enter a non-idle phase after casting', async () => {
    const ctx = createFlowContext({ data, presetId: 'super_inventory', seed: 42 });
    await expectFlow(ctx, [
      steps.teleport('spot_buzuluk_bridge'),
      steps.selectSlot(1),
      steps.castAt(0.5, 0.56),
      steps.expect('фидер заброшен', (c) => c.ctrl.state.rodStates[1].phase !== 'idle'),
      steps.selectSlot(2),
      steps.castAt(0.48, 0.52),
      steps.expect('спиннинг заброшен', (c) => c.ctrl.state.rodStates[2].phase !== 'idle'),
    ]);
  });
});
