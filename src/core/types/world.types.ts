/**
 * Runtime world simulation types: bathymetry, weather, chum, cohorts, tracked fish, ecosystem.
 */
import type {
  BaitCategory,
  BottomFeature,
  DistanceSizeProfile,
  NicheKeyDef,
  Snag3D,
  SpeciesZone,
  SubstrateType,
  WeatherCondition,
} from './catalog.types';

export type SunkenJunkKind = 'old_boot' | 'old_tire';

export interface SunkenJunkCatch {
  readonly kind: SunkenJunkKind;
  readonly name: string;
  readonly weightKg: number;
  readonly flavorText: string;
  readonly waterbodyId: string;
  readonly caughtDay: number;
}

export interface BakedBathymetry {
  readonly waterbodyId: string;
  readonly width: number;
  readonly height: number;
  readonly waterSpanMeters: number;
  readonly depthGrid: Float32Array;
  readonly substrateGrid: Uint8Array;
  readonly dropOffGrid: Float32Array;
  readonly coverGrid: Float32Array;
  readonly shoreDistGrid: Float32Array;
  readonly features: readonly BottomFeature[];
  readonly snags: readonly Snag3D[];
  readonly speciesZones: readonly SpeciesZone[];
  readonly nicheKeys?: readonly NicheKeyDef[];
  readonly distanceSizeProfile?: DistanceSizeProfile;
  readonly currentStrength: number;
}

export interface BathymetrySample {
  readonly x: number;
  readonly y: number;
  readonly depthMeters: number;
  readonly shoreDistanceNorm: number;
  readonly substrate: SubstrateType;
  readonly dropOff: number;
  readonly coverBonus: number;
  readonly nearSnag: Snag3D | null;
  readonly snagDistanceNorm: number;
  readonly inShelter: boolean;
  readonly shelterBonus: number;
  readonly zoneSpeciesMultipliers?: Readonly<Record<string, number>>;
  readonly activeNicheKeys?: readonly NicheKeyDef[];
  readonly tactileLog: string;
}

export interface WeatherState {
  condition: WeatherCondition;
  pressureMmHg: number;
  pressureHistory: number[];
  pressureDelta6h: number;
  windSpeedMps: number;
  windDirDeg: number;
  airTempC: number;
  waterTempC: number;
  hoursUntilShift: number;
}

export interface WeatherForecastPoint {
  readonly hoursAhead: number;
  readonly simHour: number;
  readonly condition: WeatherCondition;
  readonly pressureMmHg: number;
  readonly windSpeedMps: number;
  readonly airTempC: number;
}

export interface ChumPatch {
  id: string;
  waterbodyId: string;
  groundbaitId: string;
  x: number;
  y: number;
  radiusNorm: number;
  createdAtHours: number;
  durationGameHours: number;
  baseBonus: number;
  targetSpecies: readonly string[];
  flavorId?: string | null;
  additiveBaitId?: string | null;
}

export interface CohortState {
  speciesId: string;
  ageYears: number;
  count: number;
  avgWeightKg: number;
}

export interface TrackedFish {
  id: string;
  waterbodyId: string;
  speciesId: string;
  nickname: string;
  ageYears: number;
  lengthCm: number;
  weightKg: number;
  geneticCeiling: number;
  caution: number;
  aggression: number;
  homeX: number;
  homeY: number;
  roamRadiusNorm: number;
  hunger: number;
  stressHoursLeft: number;
  escapeCount: number;
  crCount: number;
  baitTrauma: Partial<Record<BaitCategory, number>>;
  lineTrauma: number;
  embeddedGear: string[];
  alive: boolean;
}

export interface WaterbodyEcosystem {
  waterbodyId: string;
  simDay: number;
  areaHa: number;
  carryingCapacityKgHa: number;
  spawningQuality: number;
  npcFishingPressure: number;
  winterkillRisk: number;
  cohorts: CohortState[];
  trackedFish: TrackedFish[];
  chumPatches: ChumPatch[];
  fogMask: Uint8Array;
  nextEntitySeq: number;
}
