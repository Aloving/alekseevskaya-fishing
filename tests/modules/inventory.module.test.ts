import { describe, expect, it } from 'vitest';
import { computeRigStrengths, transferInventoryLocation } from '../../src/core/inventory';
import { loadGameData } from '../../src/data/catalogs';
import {
  buildPresetState,
  equipRig,
  findLabPreset,
  GameStateBuilder,
  grantItem,
} from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;

describe('Module: Inventory & Rig Assembly', () => {
  it('grants arbitrary items to backpack or chest and rejects unknown item ids', () => {
    const state = GameStateBuilder.create(data).cabinUpgrades(['cabin_chest']).build();

    const okBp = grantItem(state, catalogs, 'bait', 'may_beetle', 15, { storedIn: 'backpack' });
    expect(okBp.ok).toBe(true);
    if (okBp.ok) expect(okBp.item.quantity).toBe(15);

    const okChest = grantItem(state, catalogs, 'rod', 'rod_carp_ataman_390', 1, { storedIn: 'cabin_chest' });
    expect(okChest.ok).toBe(true);
    if (okChest.ok) expect(okChest.item.storedIn).toBe('cabin_chest');

    const bad = grantItem(state, catalogs, 'rod', 'nonexistent_rod_999', 1);
    expect(bad).toEqual({ ok: false, reason: 'UNKNOWN_ITEM' });
  });

  it('equips every rod in shop.rods with compatible rig parts and yields valid computeRigStrengths', () => {
    for (const rod of catalogs.shop.rods) {
      const rigMode = rod.supportedRigs?.[0] ?? rod.type;
      const state = GameStateBuilder.create(data).clearInventory().build();
      const spec =
        rigMode === 'float'
          ? {
              rigMode,
              rod: rod.id,
              reel: 'reel_volgar_2500',
              line: 'line_mono_025',
              hook: 'hook_universal_6',
              float: 'float_classic',
              bait: 'maggot',
            }
          : rigMode === 'feeder'
            ? {
                rigMode,
                rod: rod.id,
                reel: 'reel_feeder_4000',
                line: 'line_braid_014',
                hook: 'hook_feeder_8',
                feederWeight: 'feeder_cage_60',
                bait: 'worm',
              }
            : {
                rigMode,
                rod: rod.id,
                reel: 'reel_spin_pro_3000',
                line: 'line_braid_018',
                leader: 'leader_steel_12',
                hook: 'hook_offset_weedless',
                bait: 'wobbler_crank',
              };
      const res = equipRig(state, catalogs, 0, spec);
      expect(res.ok, `${rod.id}: ${res.errors.join(', ')}`).toBe(true);
      const strengths = computeRigStrengths(state.rigSlots[0], state.inventory, catalogs.shop);
      expect(strengths, `strengths for ${rod.id}`).not.toBeNull();
      expect(strengths!.rigType).toBe(rigMode);
    }
  });

  it('super_inventory preset mounts working float, feeder, and spin rigs in slots 0/1/2', () => {
    const preset = findLabPreset('super_inventory')!;
    const state = buildPresetState(preset, data);
    const expected = ['float', 'feeder', 'spin'] as const;
    for (const idx of [0, 1, 2] as const) {
      const s = computeRigStrengths(state.rigSlots[idx], state.inventory, catalogs.shop);
      expect(s).not.toBeNull();
      expect(s!.rigType).toBe(expected[idx]);
    }
  });

  it('transferInventoryLocation enforces chest unlock and roundtrips items back to backpack', () => {
    const locked = GameStateBuilder.create(data).cabinUpgrades([]).build();
    const rodId = locked.inventory.find((i) => i.category === 'rod')!.instanceId;
    expect(transferInventoryLocation(locked, rodId, 'cabin_chest')).toEqual({
      ok: false,
      reason: 'CHEST_NOT_UNLOCKED',
    });

    const unlocked = GameStateBuilder.create(data).cabinUpgrades(['cabin_chest']).build();
    const unlockedRodId = unlocked.inventory.find((i) => i.category === 'rod')!.instanceId;
    expect(transferInventoryLocation(unlocked, unlockedRodId, 'cabin_chest')).toEqual({ ok: true });
    expect(unlocked.inventory.find((i) => i.instanceId === unlockedRodId)?.storedIn).toBe('cabin_chest');
    expect(transferInventoryLocation(unlocked, unlockedRodId, 'backpack')).toEqual({ ok: true });
    expect(unlocked.inventory.find((i) => i.instanceId === unlockedRodId)?.storedIn).toBe('backpack');
    expect(transferInventoryLocation(unlocked, 'missing_id', 'backpack')).toEqual({
      ok: false,
      reason: 'ITEM_NOT_FOUND',
    });
  });
});
