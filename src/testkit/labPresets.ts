/**
 * Data-driven Lab preset loader, validator, and state builder.
 */
import presetsJson from '../../data/lab/lab_presets.json';
import type { GameCatalogs, GameState, ItemCategory } from '../core/types';
import { findWorldNode } from '../core/worldMap';
import type { LoadedGameData } from '../data/catalogs';
import { findCatalogItem } from './catalogIndex';
import { GameStateBuilder } from './stateBuilder';
import type { LabRigSpec } from './stateMutations';

export interface LabPresetItemEntry {
  readonly category: ItemCategory;
  readonly itemId: string;
  readonly qty: number;
  readonly storedIn?: 'backpack' | 'cabin_chest';
}

export interface LabPresetRigEntry extends LabRigSpec {
  readonly slot: 0 | 1 | 2;
}

export interface LabPresetFishEntry {
  readonly speciesId: string;
  readonly weightKg: number;
  readonly waterbodyId?: string;
  readonly smoked?: boolean;
}

export interface LabPresetDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly seed?: number;
  readonly nodeId?: string;
  readonly money?: number;
  readonly time?: { readonly day: number; readonly hour: number };
  readonly needs?: { readonly hunger?: number; readonly energy?: number; readonly thirst?: number };
  readonly clearInventory?: boolean;
  readonly clearKeepnet?: boolean;
  readonly superInventory?: { readonly gearQty?: number; readonly stackQty?: number };
  readonly items?: readonly LabPresetItemEntry[];
  readonly rigs?: readonly LabPresetRigEntry[];
  readonly keepnet?: readonly LabPresetFishEntry[];
  readonly cabinUpgrades?: 'all' | readonly string[];
  readonly dailyKitAvailable?: boolean;
}

interface RawPresetFile {
  readonly version: number;
  readonly presets: readonly LabPresetDef[];
}

export function loadLabPresets(): readonly LabPresetDef[] {
  return (presetsJson as unknown as RawPresetFile).presets;
}

export function findLabPreset(presetId: string): LabPresetDef | null {
  return loadLabPresets().find((p) => p.id === presetId) ?? null;
}

export function validateLabPreset(preset: LabPresetDef, catalogs: GameCatalogs): string[] {
  const errors: string[] = [];
  if (preset.nodeId && !findWorldNode(catalogs.region, preset.nodeId)) {
    errors.push(`Unknown nodeId: ${preset.nodeId}`);
  }
  for (const item of preset.items ?? []) {
    if (!findCatalogItem(catalogs, item.category, item.itemId)) {
      errors.push(`Unknown item: ${item.category}:${item.itemId}`);
    }
  }
  for (const rig of preset.rigs ?? []) {
    const checks: readonly [ItemCategory, string | undefined][] = [
      ['rod', rig.rod],
      ['reel', rig.reel],
      ['line', rig.line],
      ['leader', rig.leader],
      ['hook', rig.hook],
      ['float', rig.float],
      ['feeder_weight', rig.feederWeight],
      ['bite_alarm', rig.biteAlarm],
      ['feeder_gum', rig.feederGum],
      ['bait', rig.bait],
    ];
    for (const [cat, id] of checks) {
      if (id && !findCatalogItem(catalogs, cat, id)) {
        errors.push(`Rig slot ${rig.slot}: unknown ${cat}:${id}`);
      }
    }
  }
  for (const fish of preset.keepnet ?? []) {
    if (!catalogs.speciesMap[fish.speciesId]) {
      errors.push(`Unknown speciesId: ${fish.speciesId}`);
    }
  }
  if (Array.isArray(preset.cabinUpgrades)) {
    const valid = new Set(catalogs.shop.cabinUpgrades.map((u) => u.id));
    for (const id of preset.cabinUpgrades) {
      if (!valid.has(id)) errors.push(`Unknown cabin upgrade: ${id}`);
    }
  }
  return errors;
}

export function buildPresetState(
  preset: LabPresetDef,
  data: LoadedGameData,
  seedOverride?: number,
): GameState {
  const b = GameStateBuilder.create(data, seedOverride ?? preset.seed ?? 20261223);
  if (preset.clearInventory) b.clearInventory();
  if (preset.clearKeepnet) b.clearKeepnet();
  if (preset.superInventory) b.superInventory(preset.superInventory);
  for (const item of preset.items ?? []) {
    b.item(item.category, item.itemId, item.qty, { storedIn: item.storedIn });
  }
  if (preset.cabinUpgrades) b.cabinUpgrades(preset.cabinUpgrades);
  if (preset.money !== undefined) b.money(preset.money);
  if (preset.time) b.time(preset.time.day, preset.time.hour);
  if (preset.needs) b.needs(preset.needs);
  if (preset.dailyKitAvailable) b.dailyKitAvailable();
  for (const fish of preset.keepnet ?? []) {
    b.keepnetFish(fish);
  }
  for (const rig of preset.rigs ?? []) {
    const { slot, ...spec } = rig;
    b.rig(slot, spec);
  }
  if (preset.nodeId) b.atNode(preset.nodeId);
  return b.build();
}
