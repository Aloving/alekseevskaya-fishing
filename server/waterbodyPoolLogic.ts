/**
 * Pure server-side shared waterbody fish pool seeding, biomass calculations,
 * catch/release impact application, and Von Bertalanffy / logistic growth simulation.
 * Mirrors src/core/ecosystem.ts without importing outside server rootDir.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  PoolOutcomeInput,
  PoolSpeciesSummary,
  WaterbodyCohort,
  WaterbodyPoolRecord,
  WaterbodyPoolSummary,
  WaterbodyTrackedFish,
} from './multiplayerTypes';

export interface ServerSpeciesDef {
  readonly id: string;
  readonly name: string;
  readonly role: 'prey' | 'predator';
  readonly canBeLiveBait?: boolean;
  readonly liveBaitMaxWeightKg?: number;
  readonly minWeightKg: number;
  readonly maxWeightKg: number;
  readonly trophyWeightKg: number;
  readonly growth: {
    readonly lInfCm: number;
    readonly kPerYear: number;
    readonly weightA: number;
    readonly weightB: number;
    readonly maxAgeYears: number;
  };
}

interface RawWaterbodyConfig {
  readonly id: string;
  readonly name: string;
  readonly areaHa: number;
  readonly carryingCapacityKgPerHa: number;
  readonly spawningQuality: number;
  readonly npcFishingPressure: number;
  readonly initialSpeciesMix: Readonly<Record<string, number>>;
  readonly starterTrophies: ReadonlyArray<{
    readonly speciesId: string;
    readonly weightKg: number;
    readonly x: number;
    readonly y: number;
    readonly nickname: string;
  }>;
}

export interface ServerCatalogBundle {
  readonly species: readonly ServerSpeciesDef[];
  readonly speciesMap: Readonly<Record<string, ServerSpeciesDef>>;
  readonly waterbodies: readonly RawWaterbodyConfig[];
  readonly nodeToWaterbody: Readonly<Record<string, string>>;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngRange(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

function lengthFromWeightKg(sp: ServerSpeciesDef, weightKg: number): number {
  const g = sp.growth;
  return Math.round(Math.pow(Math.max(5, weightKg * 1000) / g.weightA, 1 / g.weightB) * 100) / 100;
}

function weightKgFromLengthCm(sp: ServerSpeciesDef, lengthCm: number): number {
  const g = sp.growth;
  return Math.round(((g.weightA * Math.pow(Math.max(1, lengthCm), g.weightB)) / 1000) * 1000) / 1000;
}

let cachedBundle: ServerCatalogBundle | null = null;
const baseSpeciesBiomassCache = new Map<string, ReadonlyMap<string, number>>();

export function loadServerCatalogBundle(cwd = process.cwd()): ServerCatalogBundle {
  if (cachedBundle) return cachedBundle;
  const spPath = existsSync(join(cwd, 'data', 'fish', 'species_14_catalog.json'))
    ? join(cwd, 'data', 'fish', 'species_14_catalog.json')
    : join(cwd, '..', 'data', 'fish', 'species_14_catalog.json');
  const wbPath = existsSync(join(cwd, 'data', 'maps', 'alekseevskaya_region.json'))
    ? join(cwd, 'data', 'maps', 'alekseevskaya_region.json')
    : join(cwd, '..', 'data', 'maps', 'alekseevskaya_region.json');

  const spRaw = JSON.parse(readFileSync(spPath, 'utf8')) as { species: ServerSpeciesDef[] };
  const wbRaw = JSON.parse(readFileSync(wbPath, 'utf8')) as {
    regionMap?: { nodes?: Array<{ id: string; waterbodyId?: string }> };
    waterbodies: RawWaterbodyConfig[];
  };
  const speciesMap: Record<string, ServerSpeciesDef> = {};
  for (const sp of spRaw.species) {
    speciesMap[sp.id] = sp;
  }
  const nodeToWaterbody: Record<string, string> = {};
  for (const node of wbRaw.regionMap?.nodes ?? []) {
    if (node.waterbodyId) nodeToWaterbody[node.id] = node.waterbodyId;
  }
  cachedBundle = { species: spRaw.species, speciesMap, waterbodies: wbRaw.waterbodies, nodeToWaterbody };
  return cachedBundle;
}

function computeRawBiomass(
  cohorts: readonly WaterbodyCohort[],
  trackedFish: readonly WaterbodyTrackedFish[],
  speciesMap: Readonly<Record<string, ServerSpeciesDef>>,
): { preyKg: number; predKg: number; totalKg: number; aliveTrackedCount: number } {
  let preyKg = 0;
  let predKg = 0;
  let aliveTrackedCount = 0;

  for (const c of cohorts) {
    if (c.count <= 0) continue;
    const b = c.count * c.avgWeightKg;
    if (speciesMap[c.speciesId]?.role === 'predator') predKg += b;
    else preyKg += b;
  }
  for (const tf of trackedFish) {
    if (!tf.alive) continue;
    aliveTrackedCount += 1;
    if (speciesMap[tf.speciesId]?.role === 'predator') predKg += tf.weightKg;
    else preyKg += tf.weightKg;
  }
  return { preyKg, predKg, totalKg: preyKg + predKg, aliveTrackedCount };
}

export function doesPoolMatchSeedSpecies(
  existingCohorts: readonly WaterbodyCohort[],
  seededCohorts: readonly WaterbodyCohort[],
): boolean {
  const existingSet = new Set(existingCohorts.map((c) => c.speciesId));
  const seededSet = new Set(seededCohorts.map((c) => c.speciesId));
  if (existingSet.size !== seededSet.size) return false;
  for (const id of seededSet) {
    if (!existingSet.has(id)) return false;
  }
  return true;
}

export function seedSingleWaterbodyPool(waterbodyId: string, bundle = loadServerCatalogBundle()): WaterbodyPoolRecord | null {
  const wb = bundle.waterbodies.find((w) => w.id === waterbodyId);
  if (!wb) return null;
  let hash = 20261223;
  for (let i = 0; i < wb.id.length; i += 1) {
    hash = ((hash << 5) - hash + wb.id.charCodeAt(i)) | 0;
  }
  const rng = createMulberry32(hash);
  const capacityKg = wb.areaHa * wb.carryingCapacityKgPerHa;
  const cohorts: WaterbodyCohort[] = [];
  const trackedFish: WaterbodyTrackedFish[] = [];
  let seq = 1;

  for (const sp of bundle.species) {
    const share = wb.initialSpeciesMix[sp.id] ?? 0;
    if (share <= 0) continue;
    const targetBiomass = capacityKg * 0.56 * share;
    const liveBaitCap = sp.canBeLiveBait ? sp.liveBaitMaxWeightKg : undefined;
    if (liveBaitCap !== undefined && liveBaitCap > sp.minWeightKg) {
      const fryAvgW = Math.max(
        sp.minWeightKg,
        Math.round((sp.minWeightKg + (liveBaitCap - sp.minWeightKg) * 0.55) * 1000) / 1000,
      );
      cohorts.push({
        speciesId: sp.id,
        ageYears: 0.5,
        count: Math.max(4, Math.round((targetBiomass * 0.14) / Math.max(0.015, fryAvgW))),
        avgWeightKg: fryAvgW,
      });
    }
    const tiers = liveBaitCap !== undefined
      ? [
          { age: 1, biomassShare: 0.22, wFactor: 0.22 },
          { age: 2, biomassShare: 0.38, wFactor: 0.46 },
          { age: 3, biomassShare: 0.26, wFactor: 0.76 },
        ]
      : [
          { age: 1, biomassShare: 0.28, wFactor: 0.22 },
          { age: 2, biomassShare: 0.42, wFactor: 0.46 },
          { age: 3, biomassShare: 0.3, wFactor: 0.76 },
        ];
    for (const aw of tiers) {
      const avgW = Math.max(
        sp.minWeightKg,
        Math.round((sp.minWeightKg + (sp.trophyWeightKg - sp.minWeightKg) * aw.wFactor) * 1000) / 1000,
      );
      cohorts.push({
        speciesId: sp.id,
        ageYears: aw.age,
        count: Math.max(2, Math.round((targetBiomass * aw.biomassShare) / Math.max(0.015, avgW))),
        avgWeightKg: avgW,
      });
    }
  }

  for (const tSpec of wb.starterTrophies) {
    const sp = bundle.speciesMap[tSpec.speciesId];
    if (!sp) continue;
    const g = sp.growth;
    const clampedW = clamp(tSpec.weightKg, sp.minWeightKg, sp.maxWeightKg);
    const lengthCm = lengthFromWeightKg(sp, clampedW);
    const geneticCeiling = rngRange(rng, 0.92, 1.24);
    const ageYears = clamp((lengthCm / Math.max(1, g.lInfCm)) * g.maxAgeYears * 0.65, 1.0, g.maxAgeYears * 0.78);
    trackedFish.push({
      id: `tf_${wb.id}_${seq++}`,
      waterbodyId: wb.id,
      speciesId: sp.id,
      nickname: tSpec.nickname || sp.name,
      ageYears: Math.round(ageYears * 100) / 100,
      lengthCm,
      weightKg: Math.round(clampedW * 100) / 100,
      geneticCeiling: Math.round(geneticCeiling * 1000) / 1000,
      caution: rngRange(rng, 0.25, 0.65),
      aggression: rngRange(rng, 0.25, 0.78),
      homeX: clamp(tSpec.x, 0.05, 0.95),
      homeY: clamp(tSpec.y, 0.05, 0.95),
      roamRadiusNorm: sp.role === 'predator' ? 0.16 : 0.11,
      hunger: 0.65,
      stressHoursLeft: 0,
      escapeCount: 0,
      crCount: 0,
      baitTrauma: {},
      lineTrauma: 0,
      embeddedGear: [],
      alive: true,
    });
  }

  const raw = computeRawBiomass(cohorts, trackedFish, bundle.speciesMap);
  return {
    waterbodyId: wb.id,
    name: wb.name,
    simDay: 1,
    areaHa: wb.areaHa,
    carryingCapacityKgHa: wb.carryingCapacityKgPerHa,
    spawningQuality: wb.spawningQuality,
    npcFishingPressure: wb.npcFishingPressure,
    initialBiomassKg: Math.round(raw.totalKg * 100) / 100,
    cohorts,
    trackedFish,
    totalCaughtCount: 0,
    totalCaughtKg: 0,
    totalReleasedCount: 0,
    nextEntitySeq: seq,
    updatedAt: new Date().toISOString(),
  };
}

export function seedAllWaterbodyPools(bundle = loadServerCatalogBundle()): WaterbodyPoolRecord[] {
  const out: WaterbodyPoolRecord[] = [];
  for (const wb of bundle.waterbodies) {
    const p = seedSingleWaterbodyPool(wb.id, bundle);
    if (p) out.push(p);
  }
  return out;
}

export function computePoolTotals(pool: WaterbodyPoolRecord, bundle = loadServerCatalogBundle()): WaterbodyPoolSummary {
  const raw = computeRawBiomass(pool.cohorts, pool.trackedFish, bundle.speciesMap);
  const capacityKg = Math.max(1, pool.areaHa * pool.carryingCapacityKgHa);
  const fillPct = Math.round((raw.totalKg / capacityKg) * 1000) / 10;
  const depletionPct =
    pool.initialBiomassKg > 0
      ? Math.round(((raw.totalKg - pool.initialBiomassKg) / pool.initialBiomassKg) * 1000) / 10
      : 0;
  const foodAvail = Math.round(clamp(1.15 - 0.55 * (raw.totalKg / capacityKg), 0.4, 1.18) * 1000) / 1000;
  const predatorSharePct = raw.totalKg > 0 ? Math.round((raw.predKg / raw.totalKg) * 1000) / 10 : 0;

  let baseBySpecies = baseSpeciesBiomassCache.get(pool.waterbodyId);
  if (!baseBySpecies) {
    const computed = new Map<string, number>();
    const wb = bundle.waterbodies.find((w) => w.id === pool.waterbodyId);
    if (wb) {
      const seedPool = seedSingleWaterbodyPool(wb.id, bundle);
      if (seedPool) {
        for (const c of seedPool.cohorts) {
          computed.set(c.speciesId, (computed.get(c.speciesId) ?? 0) + c.count * c.avgWeightKg);
        }
        for (const tf of seedPool.trackedFish) {
          computed.set(tf.speciesId, (computed.get(tf.speciesId) ?? 0) + tf.weightKg);
        }
      }
    }
    baseBySpecies = computed;
    baseSpeciesBiomassCache.set(pool.waterbodyId, computed);
  }

  const curBySpecies = new Map<string, { count: number; biomassKg: number }>();
  for (const c of pool.cohorts) {
    const prev = curBySpecies.get(c.speciesId) ?? { count: 0, biomassKg: 0 };
    prev.count += Math.max(0, c.count);
    prev.biomassKg += Math.max(0, c.count) * c.avgWeightKg;
    curBySpecies.set(c.speciesId, prev);
  }
  for (const tf of pool.trackedFish) {
    if (!tf.alive) continue;
    const prev = curBySpecies.get(tf.speciesId) ?? { count: 0, biomassKg: 0 };
    prev.count += 1;
    prev.biomassKg += tf.weightKg;
    curBySpecies.set(tf.speciesId, prev);
  }

  const species: PoolSpeciesSummary[] = [];
  const keys = new Set<string>([...baseBySpecies.keys(), ...curBySpecies.keys()]);
  for (const spId of keys) {
    const sp = bundle.speciesMap[spId];
    const cur = curBySpecies.get(spId) ?? { count: 0, biomassKg: 0 };
    const initKg = baseBySpecies.get(spId) ?? cur.biomassKg;
    const deltaPct = initKg > 0 ? Math.round(((cur.biomassKg - initKg) / initKg) * 1000) / 10 : 0;
    species.push({
      speciesId: spId,
      name: sp?.name ?? spId,
      role: sp?.role ?? 'prey',
      count: cur.count,
      biomassKg: Math.round(cur.biomassKg * 100) / 100,
      initialBiomassKg: Math.round(initKg * 100) / 100,
      deltaPct,
    });
  }
  species.sort((a, b) => b.biomassKg - a.biomassKg);

  return {
    waterbodyId: pool.waterbodyId,
    name: pool.name,
    simDay: Math.round(pool.simDay * 100) / 100,
    areaHa: pool.areaHa,
    carryingCapacityKgHa: pool.carryingCapacityKgHa,
    capacityKg: Math.round(capacityKg * 100) / 100,
    initialBiomassKg: Math.round(pool.initialBiomassKg * 100) / 100,
    totalBiomassKg: Math.round(raw.totalKg * 100) / 100,
    preyBiomassKg: Math.round(raw.preyKg * 100) / 100,
    predBiomassKg: Math.round(raw.predKg * 100) / 100,
    fillPct,
    depletionPct,
    foodAvail,
    predatorSharePct,
    totalCaughtCount: pool.totalCaughtCount,
    totalCaughtKg: Math.round(pool.totalCaughtKg * 1000) / 1000,
    totalReleasedCount: pool.totalReleasedCount,
    aliveTrackedCount: raw.aliveTrackedCount,
    totalTrackedCount: pool.trackedFish.length,
    species,
    trackedFish: pool.trackedFish,
    updatedAt: pool.updatedAt,
  };
}

export function applyCatchOutcomeToPool(
  pool: WaterbodyPoolRecord,
  input: PoolOutcomeInput,
  bundle = loadServerCatalogBundle(),
): { biomassBeforeKg: number; biomassAfterKg: number } {
  const before = computeRawBiomass(pool.cohorts, pool.trackedFish, bundle.speciesMap).totalKg;
  const sp = bundle.speciesMap[input.speciesId];
  const weightKg = Math.max(0.01, Math.min(100, input.weightKg || 0.25));

  const tracked = input.trackedFishId
    ? pool.trackedFish.find((f) => f.id === input.trackedFishId) ?? null
    : null;

  if (input.outcome === 'caught') {
    if (tracked && tracked.alive) {
      tracked.alive = false;
      tracked.embeddedGear = [];
    } else {
      let bestCohort: WaterbodyCohort | null = null;
      let bestDiff = Number.POSITIVE_INFINITY;
      for (const c of pool.cohorts) {
        if (c.speciesId !== input.speciesId || c.count <= 0) continue;
        const diff = Math.abs(c.avgWeightKg - weightKg);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestCohort = c;
        }
      }
      if (bestCohort) bestCohort.count = Math.max(0, bestCohort.count - 1);
    }
    pool.totalCaughtCount += 1;
    pool.totalCaughtKg = Math.round((pool.totalCaughtKg + weightKg) * 1000) / 1000;
  } else if (input.outcome === 'released') {
    pool.totalReleasedCount += 1;
    if (tracked) {
      tracked.alive = true;
      tracked.crCount += 1;
      tracked.stressHoursLeft = Math.max(tracked.stressHoursLeft, 6);
    } else if (sp) {
      let bestCohort: WaterbodyCohort | null = null;
      let bestDiff = Number.POSITIVE_INFINITY;
      for (const c of pool.cohorts) {
        if (c.speciesId !== input.speciesId) continue;
        const diff = Math.abs(c.avgWeightKg - weightKg);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestCohort = c;
        }
      }
      if (bestCohort) bestCohort.count += 1;
    }
  } else if (tracked) {
    tracked.alive = true;
    tracked.escapeCount += 1;
    tracked.stressHoursLeft = Math.max(tracked.stressHoursLeft, 14);
    tracked.lineTrauma = clamp(tracked.lineTrauma + 0.45, 0, 0.95);
  }

  pool.updatedAt = new Date().toISOString();
  const after = computeRawBiomass(pool.cohorts, pool.trackedFish, bundle.speciesMap).totalKg;
  return {
    biomassBeforeKg: Math.round(before * 100) / 100,
    biomassAfterKg: Math.round(after * 100) / 100,
  };
}

export function advancePoolDays(
  pool: WaterbodyPoolRecord,
  dtDays: number,
  bundle = loadServerCatalogBundle(),
): void {
  if (dtDays <= 0) return;
  const steps = Math.max(1, Math.min(90, Math.ceil(dtDays)));
  const stepDays = dtDays / steps;
  const dtHours = stepDays * 24;
  const capacityKg = Math.max(1, pool.areaHa * pool.carryingCapacityKgHa);

  for (let s = 0; s < steps; s += 1) {
    pool.simDay += stepDays;
    const raw = computeRawBiomass(pool.cohorts, pool.trackedFish, bundle.speciesMap);
    const foodAvail = clamp(1.15 - 0.55 * (raw.totalKg / capacityKg), 0.4, 1.18);
    const dtY = stepDays / 365;

    for (const c of pool.cohorts) {
      if (c.count <= 0) continue;
      const sp = bundle.speciesMap[c.speciesId];
      if (!sp) continue;
      const harvest = pool.npcFishingPressure * 0.32 * dtY;
      const rate =
        sp.role === 'predator'
          ? (0.3 * clamp(raw.preyKg / Math.max(1, raw.predKg * 6.5), 0.2, 1.45) - 0.2 - harvest) * dtY
          : (0.52 * pool.spawningQuality * (1 - raw.totalKg / capacityKg) -
              ((raw.predKg * 2.1) / Math.max(15, raw.preyKg)) * 0.35 -
              harvest) *
            dtY;
      c.count = Math.max(0, c.count + Math.round(c.count * rate));
    }

    const traumaDecay = Math.pow(0.93, stepDays);
    for (const tf of pool.trackedFish) {
      if (!tf.alive) continue;
      const sp = bundle.speciesMap[tf.speciesId];
      if (!sp) continue;
      const g = sp.growth;
      const maxL = g.lInfCm * tf.geneticCeiling;
      tf.ageYears += dtY;
      const dL = g.kPerYear * foodAvail * Math.max(0, maxL - tf.lengthCm) * dtY;
      tf.lengthCm = Math.min(maxL, Math.round((tf.lengthCm + dL) * 1000) / 1000);
      tf.weightKg = Math.round(weightKgFromLengthCm(sp, tf.lengthCm) * 100) / 100;
      for (const cat of Object.keys(tf.baitTrauma)) {
        const cur = tf.baitTrauma[cat];
        if (cur === undefined) continue;
        const next = cur * traumaDecay;
        if (next < 0.01) delete tf.baitTrauma[cat];
        else tf.baitTrauma[cat] = Math.round(next * 1000) / 1000;
      }
      tf.lineTrauma *= traumaDecay;
      if (tf.lineTrauma < 0.01) tf.lineTrauma = 0;
      tf.stressHoursLeft = Math.max(0, tf.stressHoursLeft - dtHours);
      tf.hunger = clamp(tf.hunger + 0.08 * stepDays, 0, 1);
      if (tf.ageYears > g.maxAgeYears * tf.geneticCeiling) tf.alive = false;
    }
  }
  pool.updatedAt = new Date().toISOString();
}
