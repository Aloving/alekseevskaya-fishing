/**
 * 2D world map navigation and travel cost calculation between Stanitsa Alexeyevskaya nodes.
 * Pure TypeScript — zero DOM, zero Math.random, zero Date.now.
 */
import { advanceEcosystemDays } from './ecosystem';
import { pruneExpiredInventory } from './inventory';
import { retrieveToIdle } from './simulation';
import { clamp, type RngFn } from './rng';
import type { GameCatalogs, GameState, RegionMapConfig, WorldNode } from './types';
import { advanceWeather } from './weather';

export interface TravelCost {
  readonly minutes: number;
  readonly energyCost: number;
  readonly hungerCost: number;
}

export function findWorldNode(region: RegionMapConfig, nodeId: string): WorldNode | null {
  return region.nodes.find((n) => n.id === nodeId) ?? null;
}

export function getNodeTravelCost(
  region: RegionMapConfig,
  fromId: string,
  toId: string,
): TravelCost {
  if (fromId === toId) {
    return { minutes: 0, energyCost: 0, hungerCost: 0 };
  }
  const from = findWorldNode(region, fromId);
  const to = findWorldNode(region, toId);
  if (!from || !to) {
    return { minutes: 20, energyCost: 8, hungerCost: 6 };
  }

  // Approximate travel cost via base delta + geographic distance
  const dLat = (to.lat - from.lat) * 111;
  const dLon = (to.lon - from.lon) * 111 * Math.cos(((to.lat + from.lat) * 0.5 * Math.PI) / 180);
  const distKm = Math.hypot(dLat, dLon);
  const baseMinutes = Math.max(8, Math.round(distKm * 12));
  const avgDiff = Math.abs(to.travelMinutesFromBase - from.travelMinutesFromBase);
  const minutes = Math.max(8, Math.min(65, Math.round((baseMinutes + avgDiff) * 0.6)));
  const energyCost = Math.max(2, Math.round(minutes * 0.32));
  const hungerCost = Math.max(1, Math.round(minutes * 0.24));

  return { minutes, energyCost, hungerCost };
}

export function travelToNode(
  state: GameState,
  targetNodeId: string,
  catalogs: GameCatalogs,
  rng: RngFn,
): { ok: true; node: WorldNode; cost: TravelCost; message: string } | { ok: false; reason: string } {
  const target = findWorldNode(catalogs.region, targetNodeId);
  if (!target) return { ok: false, reason: 'NODE_NOT_FOUND' };
  if (target.locked) return { ok: false, reason: 'NODE_LOCKED' };
  if (state.player.currentNodeId === targetNodeId) {
    return {
      ok: true,
      node: target,
      cost: { minutes: 0, energyCost: 0, hungerCost: 0 },
      message: `Вы уже здесь: ${target.name}.`,
    };
  }

  const cost = getNodeTravelCost(catalogs.region, state.player.currentNodeId, targetNodeId);

  // Reel in all active casts before moving
  for (const idx of [0, 1, 2] as const) {
    retrieveToIdle(state, idx);
  }

  state.player.currentNodeId = targetNodeId;
  state.player.energy = clamp(state.player.energy - cost.energyCost, 0, 100);
  state.player.hunger = clamp(state.player.hunger - cost.hungerCost, 0, 100);
  state.player.thirst = clamp(state.player.thirst - Math.round(cost.hungerCost * 1.15), 0, 100);

  const dtHours = cost.minutes / 60;
  const totalHours = state.player.simHour + dtHours;
  const dayDelta = Math.floor(totalHours / 24);
  state.player.simHour = totalHours - dayDelta * 24;
  state.player.simDay += dayDelta;

  state.weather = advanceWeather(state.weather, dtHours, state.player.simHour, rng);
  for (const eco of Object.values(state.ecosystems)) {
    advanceEcosystemDays(eco, dtHours / 24, catalogs.speciesMap);
  }
  pruneExpiredInventory(state, catalogs.shop);

  const message = `Переход: ${target.name} (${cost.minutes} мин, -${cost.energyCost}% бодрости, -${cost.hungerCost}% сытости).`;
  state.eventFeed.unshift(message);
  if (state.eventFeed.length > 40) state.eventFeed.length = 40;

  return { ok: true, node: target, cost, message };
}

export function formatSimClock(simHour: number): string {
  const norm = ((simHour % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
