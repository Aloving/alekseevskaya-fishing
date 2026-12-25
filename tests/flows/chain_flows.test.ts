import { describe, it } from 'vitest';
import { getFishSellPrice } from '../../src/core/inventory';
import { clamp } from '../../src/core/rng';
import { getNodeTravelCost } from '../../src/core/worldMap';
import { loadGameData } from '../../src/data/catalogs';
import {
  composeFlows,
  createFlowContext,
  expectFlow,
  GameStateBuilder,
  steps,
} from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;

describe('Chain Flows (multi-module junctions with save/load roundtrips)', () => {
  it('Новичок: kit → travel Chiganak → catch 1 fish → travel shop → sell all', async () => {
    const ctx = createFlowContext({ data, presetId: 'kit_available', seed: 20261223 });
    await expectFlow(
      ctx,
      composeFlows(
        [steps.claimKit('float'), steps.saveLoadRoundtrip()],
        [
          steps.expect('получена удочка и наживка', (c) =>
            c.ctrl.state.rigSlots.some((s) => s.rodInstanceId !== null),
          ),
          // Starter kit grants a rod + bait; add minimal line/hook/float for a playable rig if missing
          steps.custom('доукомплектовать снасть для теста', (c) => {
            const st = c.ctrl.state;
            if (!st.rigSlots[0].lineInstanceId) {
              const r = st.inventory.find((i) => i.category === 'rod')?.itemId ?? 'rod_bamboo_free';
              steps.equipRig(0, {
                rigMode: 'float',
                rod: r,
                reel: 'reel_nevskaya',
                line: 'line_klinskaya_018',
                float: 'float_quill',
                hook: 'hook_simple_10',
                bait: 'maggot',
              }).run(c);
            }
          }),
          steps.travel('spot_chiganak'),
          steps.saveLoadRoundtrip(),
          steps.selectSlot(0),
          steps.autoFish({ targetCatches: 1, maxTicks: 6000 }),
        ],
        [
          steps.travel('local_shop'),
          steps.saveLoadRoundtrip(),
          steps.sellAll(),
          steps.expect('деньги > 0 и садок пуст', (c) =>
            c.ctrl.state.player.money > 0 && c.ctrl.state.keepnet.length === 0,
          ),
        ],
      ),
    );
  });

  it('Фидер из магазина: buy feeder gear → assemble slot 1 → travel → fish until bite → bait consumed', async () => {
    const startState = GameStateBuilder.create(data).atNode('local_shop').money(50_000).build();
    const ctx = createFlowContext({ data, state: startState, seed: 777 });
    let wormBefore = 0;

    await expectFlow(ctx, [
      steps.buy('rod', 'rod_mikado_feeder_360'),
      steps.buy('reel', 'reel_feeder_4000'),
      steps.buy('line', 'line_braid_014'),
      steps.buy('hook', 'hook_feeder_8'),
      steps.buy('feeder_weight', 'feeder_cage_60'),
      steps.buy('bait', 'worm'),
      steps.saveLoadRoundtrip(),
      steps.equipRig(1, {
        rigMode: 'feeder',
        rod: 'rod_mikado_feeder_360',
        reel: 'reel_feeder_4000',
        line: 'line_braid_014',
        hook: 'hook_feeder_8',
        feederWeight: 'feeder_cage_60',
        bait: 'worm',
      }),
      steps.travel('spot_buzuluk_bridge'),
      steps.saveLoadRoundtrip(),
      steps.selectSlot(1),
      steps.custom('запомнить остаток червя', (c) => {
        wormBefore = c.ctrl.state.inventory
          .filter((i) => i.category === 'bait' && i.itemId === 'worm')
          .reduce((sum, i) => sum + i.quantity, 0);
      }),
      steps.autoFish({ untilBite: true, maxTicks: 6000 }),
      steps.expect('наживка израсходована', (c) => {
        const after = c.ctrl.state.inventory
          .filter((i) => i.category === 'bait' && i.itemId === 'worm')
          .reduce((sum, i) => sum + i.quantity, 0);
        return after < wormBefore;
      }),
    ]);
  });

  it('Коптильня: full_keepnet → cabin → buy smoker → smoke → ~1.35× price → sell', async () => {
    const ctx = createFlowContext({ data, presetId: 'full_keepnet', seed: 901 });
    ctx.ctrl.state.player.money = 10_000;
    let freshPrice = 0;
    let smokedPrice = 0;
    let moneyBeforeSell = 0;

    await expectFlow(ctx, [
      steps.travel('home_cabin'),
      steps.saveLoadRoundtrip(),
      steps.buyCabinUpgrade('cabin_smoker'),
      steps.custom('замерить цену свежего леща', (c) => {
        const f = c.ctrl.state.keepnet.find((x) => x.speciesId === 'bream')!;
        freshPrice = getFishSellPrice(f, catalogs);
      }),
      steps.smokeFish((f) => f.speciesId === 'bream'),
      steps.saveLoadRoundtrip(),
      steps.custom('замерить цену копчёного леща', (c) => {
        const f = c.ctrl.state.keepnet.find((x) => x.speciesId === 'bream')!;
        smokedPrice = getFishSellPrice(f, catalogs);
        moneyBeforeSell = c.ctrl.state.player.money;
      }),
      steps.expect('коэффициент копчения ~1.35', () => {
        const ratio = smokedPrice / freshPrice;
        return ratio >= 1.3 && ratio <= 1.4;
      }),
      steps.sellFish((f) => f.speciesId === 'bream'),
      steps.expect('выручка равна цене копчёного леща', (c) =>
        c.ctrl.state.player.money - moneyBeforeSell === smokedPrice,
      ),
    ]);
  });

  it('Длинный маршрут: 4 spots drain energy accurately → cabin sleep 8h → eat food', async () => {
    const ctx = createFlowContext({ data, presetId: 'fresh_start', seed: 303 });
    const route = [
      'spot_tsaplino_lake',
      'spot_buzuluk_bridge',
      'spot_ostroluchka_1',
      'spot_mokhovets_deep',
    ];
    let expectedEnergy = ctx.ctrl.state.player.energy;
    let cur = ctx.ctrl.state.player.currentNodeId;
    for (const next of route) {
      expectedEnergy = clamp(expectedEnergy - getNodeTravelCost(catalogs.region, cur, next).energyCost, 0, 100);
      cur = next;
    }

    let hungerBeforeEat = 0;

    await expectFlow(ctx, [
      ...route.map((id) => steps.travel(id)),
      steps.saveLoadRoundtrip(),
      steps.expect('бодрость уменьшилась на сумму переходов', (c) =>
        Math.abs(c.ctrl.state.player.energy - expectedEnergy) < 0.001,
      ),
      steps.travel('home_cabin'),
      steps.sleep('cabin', 8),
      steps.expect('после сна в доме бодрость 100%', (c) => c.ctrl.state.player.energy === 100),
      steps.custom('запомнить сытость до еды', (c) => {
        hungerBeforeEat = c.ctrl.state.player.hunger;
      }),
      steps.eat('food_bread_tea'),
      steps.expect('после еды сытость выросла', (c) => c.ctrl.state.player.hunger > hungerBeforeEat),
    ]);
  });
});
