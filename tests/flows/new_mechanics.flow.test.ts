import { describe, expect, it } from 'vitest';
import { getWeeklyBounties } from '../../src/core/bounties';
import { computeRigStrengths, setSlotRigMode } from '../../src/core/inventory';
import { DEFAULT_PHOTO_DIMS, isScreenPointInWater } from '../../src/core/shoreline';
import { loadGameData } from '../../src/data/catalogs';
import {
  createFlowContext,
  expectFlow,
  steps,
  triggerHookedFish,
} from '../../src/testkit';
import { collectWaterbodyRumors } from '../../src/ui/rumorBoardPanel';

const data = loadGameData();
const { catalogs } = data;

describe('New Mechanics Flows (Fighting, Snags, Feeder, Bounties, Floats & Rumors)', () => {
  it('Flow 1 — Fighting physics: flexible Mikado Feeder + smooth reel cushions surges & tires fish faster than stiff bamboo + Nevskaya', async () => {
    const ctxBamboo = createFlowContext({ data, presetId: 'feeder_and_snags', seed: 1001 });
    const ctxFeeder = createFlowContext({ data, presetId: 'feeder_and_snags', seed: 1001 });

    ctxBamboo.ctrl.selectSlot(0); // rod_bamboo_old + reel_nevskaya + line 0.18
    ctxFeeder.ctrl.selectSlot(1); // rod_mikado_feeder_360 + reel_feeder_4000 + gum_pro_08
    ctxBamboo.ctrl.state.rigSlots[0].dragLevel = 6;
    ctxFeeder.ctrl.state.rigSlots[1].dragLevel = 6;

    triggerHookedFish(ctxBamboo.ctrl.state, catalogs, 0, { speciesId: 'burbot', weightKg: 2.0, distanceMeters: 18 });
    triggerHookedFish(ctxFeeder.ctrl.state, catalogs, 1, { speciesId: 'burbot', weightKg: 2.0, distanceMeters: 18 });

    let bambooPeakLine = 0;
    let feederPeakLine = 0;
    for (let i = 0; i < 40; i++) {
      ctxBamboo.simMs += 100;
      ctxFeeder.simMs += 100;
      ctxBamboo.ctrl.stepFrame({ reeling: true, pulling: false }, 0.1, ctxBamboo.simMs);
      ctxFeeder.ctrl.stepFrame({ reeling: true, pulling: false }, 0.1, ctxFeeder.simMs);
      bambooPeakLine = Math.max(bambooPeakLine, ctxBamboo.ctrl.state.rodStates[0].lineLoadRatio);
      feederPeakLine = Math.max(feederPeakLine, ctxFeeder.ctrl.state.rodStates[1].lineLoadRatio);
    }

    expect(feederPeakLine).toBeLessThan(bambooPeakLine);
    expect(ctxFeeder.ctrl.state.rodStates[1].phase).toBe('fighting');
    // Both rods remain intact (Weakest Link never snaps rod when line/leader is weaker)
    const bambooRod = ctxBamboo.ctrl.state.inventory.find((i) => i.instanceId === ctxBamboo.ctrl.state.rigSlots[0].rodInstanceId);
    const feederRod = ctxFeeder.ctrl.state.inventory.find((i) => i.instanceId === ctxFeeder.ctrl.state.rigSlots[1].rodInstanceId);
    expect(bambooRod?.durability).toBeGreaterThan(0.5);
    expect(feederRod?.durability).toBeGreaterThan(0.5);
  });

  it('Flow 2 — Snags, weakest-link break, junk release & cast scatter boundary guard on Tsaplino', async () => {
    const ctx = createFlowContext({ data, presetId: 'feeder_and_snags', seed: 2026 });
    const tsWb = ctx.ctrl.state.waterbodyConfigs['tsaplino_lake']!;
    const topRatio = tsWb.waterHorizonRatio ?? 0.465;

    await expectFlow(ctx, [
      steps.selectSlot(1),
      // Repeatedly cast right along the left edge of the fallen birch snag — scatter must never land inside blockedCastPolygons
      steps.custom('20 забросов у кромки коряги не попадают в запретный полигон', (c) => {
        for (let i = 0; i < 20; i++) {
          c.ctrl.castAt(0.495, 0.25);
          const rs = c.ctrl.state.rodStates[1];
          const sx = rs.castX * 1000;
          const sy = (topRatio + rs.castY * (1 - topRatio)) * 640;
          expect(isScreenPointInWater(sx, sy, 1000, 640, tsWb, DEFAULT_PHOTO_DIMS, topRatio)).toBe(true);
        }
      }),
      // Trigger snag and test forced break -> leader breaks (weakest link), feeder rod stays intact
      steps.triggerSnag('snag'),
      steps.expect('слот 2 в фазе snagged', (c) => c.ctrl.state.rodStates[1].phase === 'snagged'),
      steps.snagAction('break'),
      steps.expect('после обрыва слот idle, поводок потерян, бланк цел', (c) => {
        const s2 = c.ctrl.state.rigSlots[1];
        const rod = c.ctrl.state.inventory.find((i) => i.instanceId === s2.rodInstanceId);
        return c.ctrl.state.rodStates[1].phase === 'idle' && s2.leaderInstanceId === null && Boolean(rod && rod.durability > 0.5);
      }),
      // Trigger sunken junk (boot) -> release cleanly on slack line
      steps.triggerJunk('old_boot'),
      steps.expect('подцеплен донный мусор', (c) => Boolean(c.ctrl.state.rodStates[1].hooked?.isJunk)),
      steps.custom('отцепить мусор на слабой натяжке', (c) => {
        c.ctrl.state.rodStates[1].lineLoadRatio = 0.1;
        c.ctrl.retrieveActive();
      }),
      steps.expect('мусор отпущен, снасть свободна', (c) => c.ctrl.state.rodStates[1].phase === 'idle'),
    ]);
  });

  it('Flow 3 — Feeder Starter Kit auto-assembly, flavored auto-chum consumption & non-silent cast errors', async () => {
    const ctx = createFlowContext({ data, presetId: 'kit_available', seed: 3030 });

    await expectFlow(ctx, [
      steps.claimKit('feeder'),
      steps.saveLoadRoundtrip(),
      steps.expect('слот 1 автособран в фидер (удилище + леска + кормушка + колокольчик + крючок + наживка)', (c) => {
        const s = c.ctrl.state.rigSlots[0];
        const st = computeRigStrengths(s, c.ctrl.state.inventory, catalogs.shop);
        return Boolean(st && st.rigType === 'feeder' && st.feederWeightDef && st.biteAlarmDef && s.hookInstanceId && s.baitItemId);
      }),
      steps.travel('spot_buzuluk_bridge'),
      steps.selectSlot(0),
      steps.craftGroundbait('gb_breadcrumbs', 'flavor_coriander', 'maggot'),
      steps.custom('проверить списание порций и flavorId кормушкой', (c) => {
        const before = c.ctrl.state.preparedGroundbaits[0]!.portions;
        c.ctrl.castAt(0.55, 0.45);
        expect(c.ctrl.state.rodStates[0].phase).toBe('waiting');
        expect(c.ctrl.state.preparedGroundbaits[0]!.portions).toBe(before - 1);
        const patch = c.ctrl.state.ecosystems['buzuluk_bridge']!.chumPatches.at(-1)!;
        expect(patch.flavorId).toBe('flavor_coriander');
      }),
      // Verify removing feeder weight produces a visible eventFeed message (not silent!)
      steps.custom('заброс донки без кормушки пишет ошибку в eventFeed', (c) => {
        c.ctrl.retrieveActive();
        c.ctrl.state.rigSlots[0].feederWeightInstanceId = null;
        setSlotRigMode(c.ctrl.state, 0, 'feeder');
        const beforeLen = c.ctrl.state.eventFeed.length;
        c.ctrl.castAt(0.55, 0.45);
        expect(c.ctrl.state.rodStates[0].phase).toBe('idle');
        expect(c.ctrl.state.eventFeed.length).toBeGreaterThan(beforeLen);
        expect(c.ctrl.state.eventFeed[0]).toContain('кормушку');
      }),
    ]);
  });

  it('Flow 4 — Weekly Bounty Board trophies, fresh-only guard, skipBountyMatches & Rumor Board coverage', async () => {
    const ctx = createFlowContext({ data, presetId: 'trophy_bounty_ready', seed: 4040 });
    const week1 = getWeeklyBounties(ctx.ctrl.state.player.simDay);
    const ruddOrder = week1.find((o) => o.speciesId === 'rudd')!;
    const zanderOrder = week1.find((o) => o.speciesId === 'zander')!;
    let moneyBeforeTrophy = 0;

    await expectFlow(ctx, [
      // Smoked rudd must be rejected on Bounty Board
      steps.fulfillBounty((f) => f.speciesId === 'rudd' && f.smoked, ruddOrder.id, {
        expectReason: 'BOUNTY_FRESH_ONLY',
      }),
      // Mass-sell with skipBountyMatches keeps all 5 fresh bounty fish and sells smoked rudd + non-bounty trophy crucian
      steps.sellAll({ skipBountyMatches: true }),
      steps.expect('в садке остались ровно 5 свежих рыб под заказы недели', (c) =>
        c.ctrl.state.keepnet.length === 5 && c.ctrl.state.keepnet.every((f) => !f.smoked),
      ),
      steps.custom('запомнить баланс до сдачи трофея недели', (c) => {
        moneyBeforeTrophy = c.ctrl.state.player.money;
      }),
      steps.fulfillBounty((f) => f.speciesId === 'zander', zanderOrder.id),
      steps.saveLoadRoundtrip(),
      steps.expect('начислена оплата + 20% бонус за закрытие Трофея недели', (c) =>
        c.ctrl.state.player.money - moneyBeforeTrophy === zanderOrder.rewardPerFish + zanderOrder.completionBonus,
      ),
      // Rumor board exposes every configured nicheKey across all waterbodies
      steps.expect('доска слухов покрывает все нишевые точки карты', (c) => {
        const rumors = collectWaterbodyRumors(c.ctrl.state, catalogs);
        const totalKeys = Object.values(c.ctrl.state.waterbodyConfigs).reduce(
          (sum, wb) => sum + (wb.nicheKeys?.length ?? 0),
          0,
        );
        return totalKeys >= 6 && rumors.length === totalKeys;
      }),
    ]);
  });

  it('Flow 5 — All 6 floats have distinct tactical stats and cast cleanly on Buzuluk Under Bridge', async () => {
    const ctx = createFlowContext({ data, presetId: 'floats_showcase', seed: 5050 });
    const floatIds = [
      'float_quill',
      'float_classic',
      'float_needle_sport',
      'float_glow_night',
      'float_bolognese_river',
      'float_waggler_match',
    ] as const;

    const rangeByFloat: Record<string, number> = {};
    let boloCurrent = 0;
    let glowNight = 0;

    for (const floatId of floatIds) {
      await expectFlow(ctx, [
        steps.equipRig(0, {
          rigMode: 'float',
          rod: 'rod_volzhanka_500',
          reel: 'reel_cobra_240',
          line: 'line_klinskaya_022',
          hook: 'hook_universal_6',
          float: floatId,
          bait: 'bark_beetle_larva',
        }),
        steps.selectSlot(0),
        steps.castAt(0.58, 0.45),
        steps.expect(`поплавок ${floatId} успешно заброшен`, (c) => {
          const st = computeRigStrengths(c.ctrl.state.rigSlots[0], c.ctrl.state.inventory, catalogs.shop)!;
          rangeByFloat[floatId] = st.castRangeMeters;
          if (floatId === 'float_bolognese_river') boloCurrent = st.floatDef?.currentBonus ?? 0;
          if (floatId === 'float_glow_night') glowNight = st.floatDef?.nightVisibility ?? 0;
          return c.ctrl.state.rodStates[0].phase === 'waiting' && st.floatDef?.id === floatId;
        }),
      ]);
      ctx.ctrl.retrieveActive();
    }

    expect(rangeByFloat['float_waggler_match']!).toBeGreaterThan(rangeByFloat['float_quill']!);
    expect(boloCurrent).toBeGreaterThan(0);
    expect(glowNight).toBeGreaterThanOrEqual(0.85);
  });
});
