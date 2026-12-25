/**
 * Pure helpers to sync waterbody catalog upgrades/new spots into loaded saves and
 * apply authoritative shared waterbody pool updates from the server.
 * Zero DOM, zero Math.random, zero Date.now.
 */
import { initWaterbodyEcosystem } from './ecosystem';
import { createRng } from './rng';
import type {
  CohortState,
  GameCatalogs,
  GameState,
  TrackedFish,
  WaterbodyConfig,
  WaterbodyEcosystem,
} from './types';

const LEGACY_PLACEHOLDER_BG = './assets/spots/buzuluk_summer.jpg';

function hashWaterbodyId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function syncWaterbodyCatalogConfigs(
  state: GameState,
  waterbodies: readonly WaterbodyConfig[],
  catalogs: GameCatalogs,
): void {
  for (const wb of waterbodies) {
    const existing = state.waterbodyConfigs[wb.id];
    const upgradedFromLegacy =
      existing !== undefined &&
      (!existing.backgroundImage || existing.backgroundImage === LEGACY_PLACEHOLDER_BG) &&
      Boolean(wb.backgroundImage && wb.backgroundImage !== LEGACY_PLACEHOLDER_BG);

    state.waterbodyConfigs[wb.id] =
      !existing || upgradedFromLegacy
        ? wb
        : {
            ...existing,
            backgroundImage: wb.backgroundImage ?? existing.backgroundImage,
            backdropFraming: wb.backdropFraming ?? existing.backdropFraming,
            farBankLine: wb.farBankLine ?? existing.farBankLine,
            nearShoreLine: wb.nearShoreLine ?? existing.nearShoreLine,
            blockedCastPolygons: wb.blockedCastPolygons ?? existing.blockedCastPolygons,
            rodAnchors: wb.rodAnchors ?? existing.rodAnchors,
            waterHorizonRatio: wb.waterHorizonRatio ?? existing.waterHorizonRatio,
            waterSpanMeters: wb.waterSpanMeters ?? existing.waterSpanMeters,
            shoreDropPower: wb.shoreDropPower ?? existing.shoreDropPower,
            snags: wb.snags ?? existing.snags,
            speciesZones: wb.speciesZones ?? existing.speciesZones,
            nicheKeys: wb.nicheKeys ?? existing.nicheKeys,
            distanceSizeProfile: wb.distanceSizeProfile ?? existing.distanceSizeProfile,
          };

    if (!state.ecosystems[wb.id] || upgradedFromLegacy) {
      state.ecosystems[wb.id] = initWaterbodyEcosystem(
        wb,
        catalogs.species,
        catalogs.speciesMap,
        createRng(state.seed ^ hashWaterbodyId(wb.id)),
      );
    } else {
      const eco = state.ecosystems[wb.id]!;
      const capKg = eco.areaHa * eco.carryingCapacityKgHa;
      for (const sp of catalogs.species) {
        if (!sp.canBeLiveBait || !sp.liveBaitMaxWeightKg) continue;
        const hasSpecies = eco.cohorts.some((c) => c.speciesId === sp.id && c.count > 0);
        if (!hasSpecies) continue;
        const hasJuvenile = eco.cohorts.some(
          (c) => c.speciesId === sp.id && c.count > 0 && c.avgWeightKg <= sp.liveBaitMaxWeightKg!,
        );
        if (!hasJuvenile) {
          const share = wb.initialSpeciesMix[sp.id] ?? 0.05;
          const fryAvgW = Math.max(
            sp.minWeightKg,
            Math.round((sp.minWeightKg + (sp.liveBaitMaxWeightKg - sp.minWeightKg) * 0.55) * 1000) / 1000,
          );
          eco.cohorts.push({
            speciesId: sp.id,
            ageYears: 0.5,
            count: Math.max(4, Math.round((capKg * 0.56 * share * 0.14) / Math.max(0.015, fryAvgW))),
            avgWeightKg: fryAvgW,
          });
        }
      }
    }
  }

  const currentNode = catalogs.region.nodes.find((n) => n.id === state.player.currentNodeId);
  if (!currentNode || currentNode.locked) {
    const fallbackNode =
      catalogs.region.nodes.find((n) => n.type === 'fishing_spot' && !n.locked) ??
      catalogs.region.nodes.find((n) => !n.locked) ??
      catalogs.region.nodes[0];
    if (fallbackNode) {
      state.player.currentNodeId = fallbackNode.id;
    }
    for (const rs of state.rodStates) {
      if (rs.phase !== 'idle') {
        rs.phase = 'idle';
        rs.bite = null;
        rs.hooked = null;
        rs.snag = null;
        rs.rodLoadRatio = 0;
        rs.lineLoadRatio = 0;
        rs.lineOutMeters = 0;
        rs.spinRetrieveProgress = 0;
      }
    }
  }
}

export interface SharedWaterbodyPoolPayload {
  readonly waterbodyId: string;
  readonly simDay: number;
  readonly cohorts: readonly CohortState[];
  readonly trackedFish: readonly TrackedFish[];
}

export function applySharedWaterbodyPool(
  eco: WaterbodyEcosystem,
  pool: SharedWaterbodyPoolPayload,
): void {
  if (Number.isFinite(pool.simDay) && pool.simDay > 0) {
    eco.simDay = pool.simDay;
  }
  if (Array.isArray(pool.cohorts)) {
    eco.cohorts = pool.cohorts.map((c) => ({ ...c }));
  }
  if (Array.isArray(pool.trackedFish)) {
    eco.trackedFish = pool.trackedFish.map((tf) => ({
      ...tf,
      baitTrauma: { ...tf.baitTrauma },
      embeddedGear: [...tf.embeddedGear],
    }));
  }
}
