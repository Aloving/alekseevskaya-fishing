/**
 * Server-side aggregator for the Admin Hotspots Table & Interactive Location Depth/Population Map.
 * Reads data-driven JSON catalogs directly and combines baked bathymetry with live ecosystem pools.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  WaterbodyAdminReport,
  WaterbodyCatchLogEntry,
  WaterbodyPoolSummary,
} from './multiplayerTypes';

type NormPoint = readonly [number, number];
type SubstrateType = 'sand' | 'silt' | 'shell' | 'pebble';

interface RawFeature {
  readonly id: string;
  readonly type: 'reed_belt' | 'sandbar' | 'pit' | 'channel';
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly depthOffset: number;
  readonly edgeSharpness?: number;
  readonly substrate: SubstrateType;
  readonly coverBonus: number;
}

interface RawSnag {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radiusNorm: number;
  readonly heightAboveBottomMeters: number;
  readonly density: number;
  readonly shelterRadiusNorm: number;
  readonly trophyWeightBonus: number;
}

interface RawSpeciesZone {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly speciesBoosts: Readonly<Record<string, number>>;
}

interface RawNicheKey {
  readonly id: string;
  readonly title: string;
  readonly speciesId: string;
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly hookDepthRange: readonly [number, number];
  readonly preferredBaits: readonly string[];
  readonly synergyFlavors?: readonly string[];
  readonly timeWindow?: readonly [number, number];
  readonly weatherConditions?: readonly string[];
  readonly rateMultiplier: number;
  readonly trophyBiasBonus: number;
  readonly rumorText: string;
  readonly rumorSource: string;
}

interface RawWaterbodyFull {
  readonly id: string;
  readonly name: string;
  readonly backgroundImage?: string;
  readonly backdropFraming?: { readonly zoom?: number; readonly anchorX?: number; readonly anchorY?: number };
  readonly farBankLine?: readonly NormPoint[];
  readonly nearShoreLine?: readonly NormPoint[];
  readonly blockedCastPolygons?: readonly (readonly NormPoint[])[];
  readonly waterHorizonRatio?: number;
  readonly waterSpanMeters?: number;
  readonly areaHa: number;
  readonly baseShoreSlopeMeters: number;
  readonly shoreDropPower?: number;
  readonly defaultSubstrate: SubstrateType;
  readonly currentStrength: number;
  readonly features: readonly RawFeature[];
  readonly snags: readonly RawSnag[];
  readonly speciesZones?: readonly RawSpeciesZone[];
  readonly nicheKeys?: readonly RawNicheKey[];
}

interface RawCatalogCache {
  readonly waterbodies: readonly RawWaterbodyFull[];
  readonly speciesNames: Readonly<Record<string, string>>;
  readonly baitMeta: Readonly<Record<string, { readonly name: string; readonly baitSize?: string }>>;
  readonly flavorNames: Readonly<Record<string, string>>;
  readonly bakedGrids: ReadonlyMap<string, BakedAdminGrid>;
}

const GRID_W = 48;
const GRID_H = 28;
const SUB_TO_CODE: Readonly<Record<SubstrateType, number>> = { sand: 0, silt: 1, shell: 2, pebble: 3 };
const CODE_TO_SUB: readonly SubstrateType[] = ['sand', 'silt', 'shell', 'pebble'];

let cache: RawCatalogCache | null = null;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function resolveDataFile(cwd: string, ...segments: string[]): string {
  const direct = join(cwd, 'data', ...segments);
  return existsSync(direct) ? direct : join(cwd, '..', 'data', ...segments);
}

function loadRawCache(cwd = process.cwd()): RawCatalogCache {
  if (cache) return cache;
  const mapRaw = JSON.parse(readFileSync(resolveDataFile(cwd, 'maps', 'alekseevskaya_region.json'), 'utf8')) as {
    waterbodies: RawWaterbodyFull[];
  };
  const spRaw = JSON.parse(readFileSync(resolveDataFile(cwd, 'fish', 'species_14_catalog.json'), 'utf8')) as {
    species: Array<{ id: string; name: string }>;
  };
  const shopRaw = JSON.parse(readFileSync(resolveDataFile(cwd, 'shop', 'shop_and_camping.json'), 'utf8')) as {
    baits: Array<{ id: string; name: string; baitSize?: string }>;
    groundbaitFlavors?: Array<{ id: string; name: string }>;
  };

  const speciesNames: Record<string, string> = {};
  for (const s of spRaw.species) speciesNames[s.id] = s.name;
  const baitMeta: Record<string, { name: string; baitSize?: string }> = {};
  for (const b of shopRaw.baits) baitMeta[b.id] = { name: b.name, baitSize: b.baitSize };
  const flavorNames: Record<string, string> = {};
  for (const f of shopRaw.groundbaitFlavors ?? []) flavorNames[f.id] = f.name;

  const bakedGrids = new Map<string, BakedAdminGrid>();
  for (const wb of mapRaw.waterbodies) {
    bakedGrids.set(wb.id, bakeGrid(wb));
  }

  cache = { waterbodies: mapRaw.waterbodies, speciesNames, baitMeta, flavorNames, bakedGrids };
  return cache;
}

function samplePolylineY(points: readonly NormPoint[] | undefined, x: number, fallbackY: number): number {
  if (!points || points.length === 0) return fallbackY;
  const first = points[0]!;
  if (points.length === 1 || x <= first[0]) return first[1];
  const last = points[points.length - 1]!;
  if (x >= last[0]) return last[1];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (x >= a[0] && x <= b[0]) {
      const t = (x - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return last[1];
}

function getNearShoreNormY(nx: number, wb: RawWaterbodyFull): number {
  if (!wb.nearShoreLine || wb.nearShoreLine.length === 0) return 1;
  const topRatio = wb.waterHorizonRatio ?? 0.34;
  const nearPhotoY = samplePolylineY(wb.nearShoreLine, nx, 1);
  return clamp((nearPhotoY - topRatio) / Math.max(0.15, 1 - topRatio), 0.2, 1);
}

interface BakedAdminGrid {
  readonly depths: number[];
  readonly substrates: number[];
  readonly dropOffs: number[];
  readonly minDepth: number;
  readonly maxDepth: number;
}

function bakeGrid(wb: RawWaterbodyFull): BakedAdminGrid {
  const depths = new Array<number>(GRID_W * GRID_H);
  const substrates = new Array<number>(GRID_W * GRID_H);
  const dropOffs = new Array<number>(GRID_W * GRID_H);
  const defaultCode = SUB_TO_CODE[wb.defaultSubstrate] ?? 0;
  const shorePower = wb.shoreDropPower ?? 0.88;
  let minDepth = 99;
  let maxDepth = 0;

  for (let gy = 0; gy < GRID_H; gy++) {
    const ny = gy / (GRID_H - 1);
    for (let gx = 0; gx < GRID_W; gx++) {
      const nx = gx / (GRID_W - 1);
      const idx = gy * GRID_W + gx;
      const nearNy = getNearShoreNormY(nx, wb);
      const shoreDist = clamp((nearNy - ny) / Math.max(0.15, nearNy), 0, 1);
      let depth = 0.55 + Math.pow(shoreDist, shorePower) * wb.baseShoreSlopeMeters;
      let sub = defaultCode;

      for (const feat of wb.features) {
        const dx = (nx - feat.x) / Math.max(0.01, feat.rx);
        const dy = (ny - feat.y) / Math.max(0.01, feat.ry);
        const dist = Math.hypot(dx, dy);
        if (dist >= 1) continue;
        const t = 1 - dist;
        const power = feat.edgeSharpness ?? 2.0;
        const smooth = power <= 2
          ? t * t * (3 - 2 * t)
          : Math.pow(clamp(t * 1.15, 0, 1), 1 / Math.max(1.2, power * 0.55));
        depth += feat.depthOffset * smooth;
        if (t > 0.28) sub = SUB_TO_CODE[feat.substrate] ?? defaultCode;
      }

      const d = Math.max(0.3, Math.round(depth * 100) / 100);
      depths[idx] = d;
      substrates[idx] = sub;
      if (d < minDepth) minDepth = d;
      if (d > maxDepth) maxDepth = d;
    }
  }

  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const idx = gy * GRID_W + gx;
      const dL = depths[gy * GRID_W + Math.max(0, gx - 1)] ?? 0;
      const dR = depths[gy * GRID_W + Math.min(GRID_W - 1, gx + 1)] ?? 0;
      const dU = depths[Math.max(0, gy - 1) * GRID_W + gx] ?? 0;
      const dD = depths[Math.min(GRID_H - 1, gy + 1) * GRID_W + gx] ?? 0;
      dropOffs[idx] = Math.round(Math.hypot((dR - dL) * 0.5, (dD - dU) * 0.5) * 100) / 100;
    }
  }

  return { depths, substrates, dropOffs, minDepth, maxDepth };
}

function sampleGridAt(grid: BakedAdminGrid, nx: number, ny: number): { depth: number; substrate: SubstrateType } {
  const gx = clamp(Math.round(nx * (GRID_W - 1)), 0, GRID_W - 1);
  const gy = clamp(Math.round(ny * (GRID_H - 1)), 0, GRID_H - 1);
  const idx = gy * GRID_W + gx;
  return {
    depth: grid.depths[idx] ?? 1.5,
    substrate: CODE_TO_SUB[grid.substrates[idx] ?? 0] ?? 'sand',
  };
}

export interface AdminHotspotRow {
  readonly id: string;
  readonly title: string;
  readonly waterbodyId: string;
  readonly waterbodyName: string;
  readonly speciesId: string;
  readonly speciesName: string;
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly waterDepthMeters: number;
  readonly substrate: SubstrateType;
  readonly hookDepthRange: readonly [number, number];
  readonly preferredBaits: ReadonlyArray<{ readonly id: string; readonly name: string; readonly baitSize?: string }>;
  readonly synergyFlavors: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly timeWindow: readonly [number, number] | null;
  readonly weatherConditions: readonly string[];
  readonly rateMultiplier: number;
  readonly trophyBiasBonus: number;
  readonly rumorText: string;
  readonly rumorSource: string;
  readonly speciesCount: number;
  readonly speciesBiomassKg: number;
  readonly speciesDeltaPct: number;
  readonly aliveTrophiesOfSpecies: number;
}

export interface AdminLocationInspector {
  readonly id: string;
  readonly name: string;
  readonly backgroundImage: string | null;
  readonly backdropFraming: RawWaterbodyFull['backdropFraming'] | null;
  readonly farBankLine: readonly NormPoint[];
  readonly nearShoreLine: readonly NormPoint[];
  readonly blockedCastPolygons: readonly (readonly NormPoint[])[];
  readonly waterHorizonRatio: number;
  readonly waterSpanMeters: number;
  readonly currentStrength: number;
  readonly areaHa: number;
  readonly gridW: number;
  readonly gridH: number;
  readonly depths: readonly number[];
  readonly substrates: readonly number[];
  readonly dropOffs: readonly number[];
  readonly minDepth: number;
  readonly maxDepth: number;
  readonly features: readonly RawFeature[];
  readonly snags: readonly RawSnag[];
  readonly speciesZones: readonly RawSpeciesZone[];
  readonly nicheKeys: readonly AdminHotspotRow[];
  readonly pool: WaterbodyPoolSummary | null;
  readonly recentCatchLog: readonly WaterbodyCatchLogEntry[];
}

export interface AdminHotspotsReport {
  readonly generatedAt: string;
  readonly hotspotsTable: readonly AdminHotspotRow[];
  readonly locations: readonly AdminLocationInspector[];
}

export function buildAdminHotspotsReport(ecoReport: WaterbodyAdminReport, cwd = process.cwd()): AdminHotspotsReport {
  const data = loadRawCache(cwd);
  const poolById = new Map<string, WaterbodyPoolSummary>();
  for (const p of ecoReport.pools) poolById.set(p.waterbodyId, p);

  const hotspotsTable: AdminHotspotRow[] = [];
  const locations: AdminLocationInspector[] = [];

  for (const wb of data.waterbodies) {
    const grid = data.bakedGrids.get(wb.id) ?? bakeGrid(wb);
    const pool = poolById.get(wb.id) ?? null;
    const locKeys: AdminHotspotRow[] = [];

    for (const nk of wb.nicheKeys ?? []) {
      const pt = sampleGridAt(grid, nk.x, nk.y);
      const spPool = pool?.species.find((s) => s.speciesId === nk.speciesId);
      const aliveTrophies = (pool?.trackedFish ?? []).filter((t) => t.alive && t.speciesId === nk.speciesId).length;
      const row: AdminHotspotRow = {
        id: nk.id,
        title: nk.title,
        waterbodyId: wb.id,
        waterbodyName: wb.name,
        speciesId: nk.speciesId,
        speciesName: data.speciesNames[nk.speciesId] ?? nk.speciesId,
        x: nk.x,
        y: nk.y,
        rx: nk.rx,
        ry: nk.ry,
        waterDepthMeters: pt.depth,
        substrate: pt.substrate,
        hookDepthRange: nk.hookDepthRange,
        preferredBaits: nk.preferredBaits.map((id) => ({
          id,
          name: data.baitMeta[id]?.name ?? id,
          baitSize: data.baitMeta[id]?.baitSize,
        })),
        synergyFlavors: (nk.synergyFlavors ?? []).map((id) => ({
          id,
          name: data.flavorNames[id] ?? id,
        })),
        timeWindow: nk.timeWindow ?? null,
        weatherConditions: nk.weatherConditions ?? [],
        rateMultiplier: nk.rateMultiplier,
        trophyBiasBonus: nk.trophyBiasBonus,
        rumorText: nk.rumorText,
        rumorSource: nk.rumorSource,
        speciesCount: spPool?.count ?? 0,
        speciesBiomassKg: spPool?.biomassKg ?? 0,
        speciesDeltaPct: spPool?.deltaPct ?? 0,
        aliveTrophiesOfSpecies: aliveTrophies,
      };
      locKeys.push(row);
      hotspotsTable.push(row);
    }

    locations.push({
      id: wb.id,
      name: wb.name,
      backgroundImage: wb.backgroundImage ? wb.backgroundImage.replace(/^\.\//, '/') : null,
      backdropFraming: wb.backdropFraming ?? null,
      farBankLine: wb.farBankLine ?? [],
      nearShoreLine: wb.nearShoreLine ?? [],
      blockedCastPolygons: wb.blockedCastPolygons ?? [],
      waterHorizonRatio: wb.waterHorizonRatio ?? 0.36,
      waterSpanMeters: wb.waterSpanMeters ?? 34,
      currentStrength: wb.currentStrength,
      areaHa: wb.areaHa,
      gridW: GRID_W,
      gridH: GRID_H,
      depths: grid.depths,
      substrates: grid.substrates,
      dropOffs: grid.dropOffs,
      minDepth: grid.minDepth,
      maxDepth: grid.maxDepth,
      features: wb.features,
      snags: wb.snags,
      speciesZones: wb.speciesZones ?? [],
      nicheKeys: locKeys,
      pool,
      recentCatchLog: ecoReport.recentCatchLog.filter((l) => l.waterbodyId === wb.id).slice(0, 15),
    });
  }

  return {
    generatedAt: ecoReport.generatedAt,
    hotspotsTable,
    locations,
  };
}
