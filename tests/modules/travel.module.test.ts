import { describe, expect, it } from 'vitest';
import { bakeBathymetry } from '../../src/core/bathymetry';
import { clamp, createRng } from '../../src/core/rng';
import { castRig } from '../../src/core/simulation';
import { getNodeTravelCost, travelToNode } from '../../src/core/worldMap';
import { loadGameData } from '../../src/data/catalogs';
import { GameStateBuilder } from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;

describe('Module: World Map Travel', () => {
  it('travels between every ordered pair of distinct nodes with exact time, energy cost, and idle rods', () => {
    const nodes = catalogs.region.nodes;
    for (const from of nodes) {
      for (const to of nodes) {
        if (from.id === to.id) continue;
        const state = GameStateBuilder.create(data)
          .atNode(from.id)
          .time(2, 23.8)
          .needs({ energy: 80, hunger: 80, thirst: 80 })
          .build();

        if (from.type === 'fishing_spot' && from.waterbodyId) {
          const wb = state.waterbodyConfigs[from.waterbodyId]!;
          castRig(state, 0, 0.5, 0.58, bakeBathymetry(wb), catalogs, createRng(7));
        }

        const expectedCost = getNodeTravelCost(catalogs.region, from.id, to.id);
        const startTotalHours = state.player.simDay * 24 + state.player.simHour;
        const startEnergy = state.player.energy;

        const res = travelToNode(state, to.id, catalogs, createRng(13));
        expect(res.ok, `${from.id} -> ${to.id}`).toBe(true);
        expect(state.player.currentNodeId).toBe(to.id);

        const endTotalHours = state.player.simDay * 24 + state.player.simHour;
        expect(endTotalHours - startTotalHours).toBeCloseTo(expectedCost.minutes / 60, 4);
        expect(state.player.energy).toBe(clamp(startEnergy - expectedCost.energyCost, 0, 100));
        expect(state.rodStates.every((r) => r.phase === 'idle')).toBe(true);
      }
    }
  });

  it('returns zero cost for same node, NODE_NOT_FOUND for unknown, NODE_LOCKED for locked', () => {
    const state = GameStateBuilder.create(data).atNode('spot_chiganak').build();
    const same = travelToNode(state, 'spot_chiganak', catalogs, createRng(1));
    expect(same.ok).toBe(true);
    if (same.ok) expect(same.cost).toEqual({ minutes: 0, energyCost: 0, hungerCost: 0 });

    expect(travelToNode(state, 'does_not_exist', catalogs, createRng(1))).toEqual({
      ok: false,
      reason: 'NODE_NOT_FOUND',
    });

    const lockedCatalogs = {
      ...catalogs,
      region: {
        ...catalogs.region,
        nodes: catalogs.region.nodes.map((n) =>
          n.id === 'spot_mokhovets_deep' ? { ...n, locked: true } : n,
        ),
      },
    };
    expect(travelToNode(state, 'spot_mokhovets_deep', lockedCatalogs, createRng(1))).toEqual({
      ok: false,
      reason: 'NODE_LOCKED',
    });
  });
});
