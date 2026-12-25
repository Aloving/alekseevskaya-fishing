/**
 * Fluent deterministic GameState builder for modular tests, chain flows, and Lab presets.
 * Fails loudly on invalid catalog/species/node ids.
 */
import { createInitialGameState } from '../core/inventory';
import type { GameState, ItemCategory } from '../core/types';
import type { LoadedGameData } from '../data/catalogs';
import {
  clearInventory,
  clearKeepnet,
  equipRig,
  grantItem,
  grantSuperInventory,
  type LabRigSpec,
  makeKeepnetFish,
  type MakeKeepnetFishParams,
  resetDailyKit,
  setCabinUpgrades,
  setMoney,
  setNeeds,
  setSimTime,
  teleport,
} from './stateMutations';

export class GameStateBuilder {
  private readonly state: GameState;

  private constructor(
    private readonly data: LoadedGameData,
    seed: number,
  ) {
    this.state = createInitialGameState(data.catalogs, data.waterbodies, seed);
  }

  static create(data: LoadedGameData, seed = 20261223): GameStateBuilder {
    return new GameStateBuilder(data, seed);
  }

  atNode(nodeId: string): this {
    const res = teleport(this.state, this.data.catalogs, nodeId);
    if (!res.ok) throw new Error(`GameStateBuilder.atNode: unknown nodeId "${nodeId}"`);
    return this;
  }

  money(amount: number): this {
    setMoney(this.state, amount);
    return this;
  }

  time(day: number, hour: number): this {
    setSimTime(this.state, day, hour);
    return this;
  }

  needs(needs: { readonly hunger?: number; readonly energy?: number; readonly thirst?: number }): this {
    setNeeds(this.state, needs);
    return this;
  }

  clearInventory(): this {
    clearInventory(this.state);
    return this;
  }

  clearKeepnet(): this {
    clearKeepnet(this.state);
    return this;
  }

  item(
    category: ItemCategory,
    itemId: string,
    qty = 1,
    opts?: { readonly storedIn?: 'backpack' | 'cabin_chest'; readonly durability?: number },
  ): this {
    const res = grantItem(this.state, this.data.catalogs, category, itemId, qty, opts);
    if (!res.ok) {
      throw new Error(`GameStateBuilder.item: unknown item "${category}:${itemId}"`);
    }
    return this;
  }

  superInventory(opts?: { readonly gearQty?: number; readonly stackQty?: number }): this {
    grantSuperInventory(this.state, this.data.catalogs, opts);
    return this;
  }

  rig(slot: 0 | 1 | 2, spec: LabRigSpec): this {
    const res = equipRig(this.state, this.data.catalogs, slot, spec);
    if (!res.ok) {
      throw new Error(`GameStateBuilder.rig(${slot}): ${res.errors.join('; ')}`);
    }
    return this;
  }

  keepnetFish(params: MakeKeepnetFishParams): this {
    const res = makeKeepnetFish(this.state, this.data.catalogs, params);
    if (!res.ok) {
      throw new Error(`GameStateBuilder.keepnetFish: unknown speciesId "${params.speciesId}"`);
    }
    return this;
  }

  cabinUpgrades(spec: 'all' | readonly string[]): this {
    setCabinUpgrades(this.state, this.data.catalogs, spec);
    return this;
  }

  dailyKitAvailable(): this {
    resetDailyKit(this.state);
    return this;
  }

  build(): GameState {
    return this.state;
  }
}
