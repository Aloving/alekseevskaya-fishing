/**
 * Region map, world nodes, bathymetry features, 3D snags, and waterbody config types.
 */
import type { SubstrateType, WaterbodyVisualTheme, WeatherCondition } from './catalog.types';

export interface BottomFeature {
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

export interface Snag3D {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radiusNorm: number;
  readonly heightAboveBottomMeters: number;
  readonly density: number;
  readonly shelterRadiusNorm: number;
  readonly trophyWeightBonus: number;
}

export interface StarterTrophySpec {
  readonly speciesId: string;
  readonly weightKg: number;
  readonly nickname: string;
  readonly x: number;
  readonly y: number;
}

export type NormPoint = readonly [number, number];

export interface BackdropFraming {
  readonly zoom?: number;
  readonly anchorX?: number;
  readonly anchorY?: number;
}

export interface RodAnchorSpec {
  readonly x: number;
  readonly bottomRatio?: number;
}

export interface SpeciesZone {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly speciesBoosts: Readonly<Record<string, number>>;
}

export interface NicheKeyDef {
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
  readonly weatherConditions?: readonly WeatherCondition[];
  readonly rateMultiplier: number;
  readonly trophyBiasBonus: number;
  readonly rumorText: string;
  readonly rumorSource: string;
}

export interface DistanceSizeProfile {
  readonly nearWeightMult: number;
  readonly farWeightMult: number;
}

export interface WaterbodyConfig {
  readonly id: string;
  readonly name: string;
  readonly visualTheme: WaterbodyVisualTheme;
  readonly backgroundImage?: string;
  readonly backdropFraming?: BackdropFraming;
  readonly farBankLine?: readonly NormPoint[];
  readonly nearShoreLine?: readonly NormPoint[];
  readonly blockedCastPolygons?: readonly (readonly NormPoint[])[];
  readonly rodAnchors?: readonly RodAnchorSpec[];
  readonly waterHorizonRatio?: number;
  readonly waterSpanMeters?: number;
  readonly areaHa: number;
  readonly trophicClass: 'oligotrophic' | 'mesotrophic' | 'eutrophic';
  readonly carryingCapacityKgPerHa: number;
  readonly spawningQuality: number;
  readonly npcFishingPressure: number;
  readonly winterkillRisk: number;
  readonly baseShoreSlopeMeters: number;
  readonly shoreDropPower?: number;
  readonly defaultSubstrate: SubstrateType;
  readonly currentStrength: number;
  readonly features: readonly BottomFeature[];
  readonly snags: readonly Snag3D[];
  readonly speciesZones?: readonly SpeciesZone[];
  readonly nicheKeys?: readonly NicheKeyDef[];
  readonly distanceSizeProfile?: DistanceSizeProfile;
  readonly initialSpeciesMix: Readonly<Record<string, number>>;
  readonly starterTrophies: readonly StarterTrophySpec[];
}

export interface GeoBounds {
  readonly minLat: number;
  readonly maxLat: number;
  readonly minLon: number;
  readonly maxLon: number;
}

export interface WorldNode {
  readonly id: string;
  readonly type: 'cabin' | 'shop' | 'fishing_spot';
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  readonly travelMinutesFromBase: number;
  readonly energyCost: number;
  readonly hungerCost: number;
  readonly description: string;
  readonly waterbodyId?: string;
  readonly knownSpecies?: readonly string[];
  readonly locked?: boolean;
  readonly lockedReason?: string;
}

export interface RegionMapConfig {
  readonly id: string;
  readonly name: string;
  readonly center: { readonly lat: number; readonly lon: number };
  readonly bounds: GeoBounds;
  readonly nodes: readonly WorldNode[];
  readonly roads: readonly (readonly [string, string])[];
}
