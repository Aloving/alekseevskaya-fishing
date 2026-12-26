import { describe, expect, it } from 'vitest';
import { getWeeklyBounties } from '../../src/core/bounties';
import { getFishSellPrice } from '../../src/core/inventory';
import { expectFlow, steps } from '../../src/testkit';
import { createBackendTestBox } from '../helpers/backendBox';

describe('Isolated Backend Test Boxes (Client ↔ Real HTTP Server ↔ Economy & Pools)', () => {
  it('Box 1 — Trophy Bounty Delivery & Reload Hydration (stale sync before reload never wipes server fish)', async () => {
    const box = await createBackendTestBox();
    try {
      const client = await box.spawnClient({ initialNodeId: 'home_cabin' });
      const sid = client.getSessionId();
      const startMoney = client.ctrl.state.player.money;

      // Seed two trophy fish directly on the authoritative server
      await box.seedServerCatch(sid, {
        speciesId: 'zander',
        weightKg: 4.65,
        lengthCm: 76,
        caughtDay: 1,
        caughtWaterbodyId: 'buzuluk_bridge',
      });
      await box.seedServerCatch(sid, {
        speciesId: 'crucian',
        weightKg: 1.45,
        lengthCm: 42,
        caughtDay: 1,
        caughtWaterbodyId: 'tsaplino_lake',
      });

      // Simulate real browser reload where stale localStorage fires /sync right before reload
      await client.reload({ sendStaleSyncBeforeReload: true });

      expect(client.ctrl.state.keepnet.length).toBe(2);
      expect(client.ctrl.state.keepnet.some((f) => f.speciesId === 'zander' && f.isTrophy)).toBe(true);
      expect(client.ctrl.state.keepnet.some((f) => f.speciesId === 'crucian' && f.isTrophy)).toBe(true);

      const zanderOrder = getWeeklyBounties(client.ctrl.state.player.simDay).find(
        (o) => o.speciesId === 'zander',
      )!;
      const crucianFish = client.ctrl.state.keepnet.find((f) => f.speciesId === 'crucian')!;
      const expectedCrucianPrice = getFishSellPrice(crucianFish, box.data.catalogs);

      // Run the exact same FlowSteps over REAL HTTP EconomyService!
      const ctx = client.toFlowContext();
      await expectFlow(ctx, [
        steps.fulfillBounty((f) => f.speciesId === 'zander', zanderOrder.id),
        steps.sellFish((f) => f.speciesId === 'crucian'),
      ]);

      const expectedTotal =
        startMoney + zanderOrder.rewardPerFish + zanderOrder.completionBonus + expectedCrucianPrice;
      expect(client.ctrl.state.player.money).toBe(expectedTotal);
      expect(client.ctrl.state.keepnet.length).toBe(0);

      // Reload once more and confirm client <-> server exact parity
      await client.reload();
      const serverEco = await box.getServerEconomy(sid);
      expect(serverEco?.money).toBe(expectedTotal);
      expect(client.ctrl.state.player.money).toBe(expectedTotal);
      expect(serverEco?.keepnet.length).toBe(0);
    } finally {
      await box.close();
    }
  });

  it('Box 2 — Feeder Starter Kit + Float Purchase + Real Catch Persistence across reload over HTTP', async () => {
    const box = await createBackendTestBox();
    try {
      const client = await box.spawnClient({ initialNodeId: 'spot_buzuluk_bridge' });
      const ctx = client.toFlowContext();

      await expectFlow(ctx, [
        steps.claimKit('feeder'),
        steps.buy('float', 'float_classic'),
        steps.selectSlot(1),
        steps.autoFish({ targetCatches: 1, maxTicks: 6000 }),
      ]);

      await client.waitForPendingCatches();
      expect(client.ctrl.state.keepnet.length).toBeGreaterThanOrEqual(1);
      const caughtCountBeforeReload = client.ctrl.state.keepnet.length;
      const moneyBeforeReload = client.ctrl.state.player.money;

      await client.reload({ sendStaleSyncBeforeReload: true });

      const serverEco = await box.getServerEconomy(client.getSessionId());
      expect(serverEco?.keepnet.length).toBe(caughtCountBeforeReload);
      expect(client.ctrl.state.keepnet.length).toBe(caughtCountBeforeReload);
      expect(client.ctrl.state.player.money).toBe(moneyBeforeReload);
      expect(client.ctrl.state.inventory.some((i) => i.itemId === 'float_classic')).toBe(true);
      expect(client.ctrl.state.inventory.some((i) => i.itemId === 'rod_feeder_free')).toBe(true);
    } finally {
      await box.close();
    }
  });

  it('Box 3 — Orphaned guest sessionSecret auto-recovers on reload instead of looping 401 SESSION_SECRET_REQUIRED', async () => {
    const box = await createBackendTestBox();
    try {
      const client = await box.spawnClient({ initialNodeId: 'local_shop' });
      const oldSessionId = client.getSessionId();

      // Corrupt local sessionSecret while server still has the original secret stored
      client.corruptGuestSecret();
      await client.reload();

      // Client automatically rotated to a fresh valid guest session with a real sessionSecret
      expect(client.getSessionId()).not.toBe(oldSessionId);
      expect(client.manager.meta.sessionSecret).toBeTruthy();

      const ctx = client.toFlowContext();
      await expectFlow(ctx, [
        steps.buy('bait', 'bread'),
        steps.expect('покупка прошла без 401', (c) => c.ctrl.state.player.money === 330),
      ]);
    } finally {
      await box.close();
    }
  });

  it('Box 4 — Shared waterbody pools match catalog species (tsaplino_lake = 3 species) & isolate sibling client economies', async () => {
    const box = await createBackendTestBox();
    try {
      const [clientA, clientB] = await Promise.all([
        box.spawnClient({ initialNodeId: 'spot_tsaplino_lake' }),
        box.spawnClient({ initialNodeId: 'spot_tsaplino_lake' }),
      ]);

      // Verify /api/waterbodies/pools serves exact 3 species for tsaplino_lake
      const poolRes = await fetch(`${box.baseUrl}/api/waterbodies/pools`);
      expect(poolRes.status).toBe(200);
      const poolJson = (await poolRes.json()) as {
        pools: Array<{ waterbodyId: string; cohorts: Array<{ speciesId: string }> }>;
      };
      const tsPool = poolJson.pools.find((p) => p.waterbodyId === 'tsaplino_lake');
      expect(tsPool).toBeDefined();
      const tsSpecies = Array.from(new Set(tsPool!.cohorts.map((c) => c.speciesId))).sort();
      expect(tsSpecies).toEqual(['crucian', 'pike', 'roach']);

      // Client A spends money; Client B's server economy remains completely isolated
      await box.grantServerMoney(clientA.getSessionId(), 2000);
      await clientA.reload();
      await expectFlow(clientA.toFlowContext(), [steps.buy('rod', 'rod_volzhanka_500')]);

      const ecoA = await box.getServerEconomy(clientA.getSessionId());
      const ecoB = await box.getServerEconomy(clientB.getSessionId());
      expect(ecoA?.inventory.some((i) => i.itemId === 'rod_volzhanka_500')).toBe(true);
      expect(ecoB?.inventory.some((i) => i.itemId === 'rod_volzhanka_500')).toBe(false);
      expect(ecoB?.money).toBe(350);
    } finally {
      await box.close();
    }
  });
});
