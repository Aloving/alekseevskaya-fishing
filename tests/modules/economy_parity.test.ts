import { describe, expect, it } from 'vitest';
import {
  applyServerBuyShopItem,
  computeServerFishPrice,
  createInitialServerEconomy,
  loadServerEconomyCatalogs,
} from '../../server/economyLogic';
import type { ServerKeepnetFish } from '../../server/economyTypes';
import { getFishSellPrice } from '../../src/core/inventory';
import { loadGameData } from '../../src/data/catalogs';
import {
  buildPresetState,
  findLabPreset,
  GameStateBuilder,
  listCatalogItems,
  LocalEconomyService,
} from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;
const serverCatalogs = loadServerEconomyCatalogs();

describe('Module: Client/Lab vs Server Economy Parity', () => {
  it('matches purchase price and quantity across sampled items from every category', async () => {
    const seen = new Set<string>();
    const samples = listCatalogItems(catalogs).filter((ref) => {
      if (ref.price <= 0) return false;
      if (seen.has(ref.category)) return false;
      seen.add(ref.category);
      return true;
    });
    expect(samples.length).toBeGreaterThanOrEqual(10);

    const clientState = GameStateBuilder.create(data).clearInventory().money(100_000).build();
    const clientEco = new LocalEconomyService({ catalogs });
    const serverEco = createInitialServerEconomy(serverCatalogs);
    serverEco.money = 100_000;
    serverEco.inventory = [];

    for (const ref of samples) {
      const cRes = await clientEco.buyShopItem(clientState, ref.category, ref.itemId);
      const sRes = applyServerBuyShopItem(serverEco, ref.category, ref.itemId, serverCatalogs, 5.5);

      expect(cRes.ok, `client ${ref.category}:${ref.itemId}`).toBe(true);
      expect(sRes.ok, `server ${ref.category}:${ref.itemId}`).toBe(true);
      if (cRes.ok && sRes.ok) {
        expect(cRes.spent, `price ${ref.category}:${ref.itemId}`).toBe(sRes.spent);
        const clientQty = clientState.inventory
          .filter((i) => i.category === ref.category && i.itemId === ref.itemId)
          .reduce((sum, i) => sum + i.quantity, 0);
        const serverQty = sRes.economy.inventory
          .filter((i) => i.category === ref.category && i.itemId === ref.itemId)
          .reduce((sum, i) => sum + i.quantity, 0);
        expect(clientQty, `qty ${ref.category}:${ref.itemId}`).toBe(serverQty);
      }
    }
  });

  it('matches sell prices for every fish in full_keepnet preset', () => {
    const state = buildPresetState(findLabPreset('full_keepnet')!, data);
    for (const fish of state.keepnet) {
      const clientPrice = getFishSellPrice(fish, catalogs);
      const serverPrice = computeServerFishPrice(fish as ServerKeepnetFish, serverCatalogs);
      expect(clientPrice, `${fish.speciesId} ${fish.weightKg}kg smoked=${fish.smoked}`).toBe(serverPrice);
    }
  });
});
