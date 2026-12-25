/**
 * Static data-driven catalog domain types (fish species, shop, waterbodies, region map).
 */
import type { BaitCategory } from './tackle.types';

export * from './tackle.types';
export * from './map.types';

export type SubstrateType = 'sand' | 'silt' | 'shell' | 'pebble';
export type FishRole = 'predator' | 'opportunist' | 'prey';
export type BiteSignature = 'sharp_sink' | 'dip_and_pull' | 'lift_lay';
export type WeatherCondition = 'clear' | 'cloudy' | 'rain' | 'storm';

export type WaterbodyVisualTheme =
  | 'lake_reeds'
  | 'river_bridge'
  | 'deep_oxbow'
  | 'wild_backwater';

export interface SpeciesDepthProfile {
  readonly waterDepthRange: readonly [number, number];
  readonly preferredHookDepth: number;
  readonly depthSigmaMeters: number;
  readonly nightDepthShiftMeters: number;
  readonly bottomOnly: boolean;
}

export interface SpeciesBaitProfile {
  readonly categoryAffinity: Readonly<Partial<Record<BaitCategory, number>>>;
  readonly baitOverrides: Readonly<Record<string, number>>;
  readonly organicFallback: number;
}

export interface SpeciesGrowthParams {
  readonly lInfCm: number;
  readonly kPerYear: number;
  readonly t0Years: number;
  readonly weightA: number;
  readonly weightB: number;
  readonly maturityAgeYears: number;
  readonly maxAgeYears: number;
  readonly promoteWeightKg: number;
}

export interface SpeciesDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly role: FishRole;
  readonly predatorFear: number;
  readonly canBeLiveBait: boolean;
  readonly liveBaitMaxWeightKg?: number;
  readonly minWeightKg: number;
  readonly maxWeightKg: number;
  readonly trophyWeightKg: number;
  readonly baseRatePerMin: number;
  readonly depthProfile: SpeciesDepthProfile;
  readonly baitProfile: SpeciesBaitProfile;
  readonly substrates: Readonly<Record<SubstrateType, number>>;
  readonly nightRaidSubstrates: Readonly<Partial<Record<SubstrateType, number>>>;
  readonly likesSnagShelter: number;
  readonly likesCurrent: number;
  readonly hourlyActivity: readonly number[];
  readonly weatherAffinity: Readonly<Record<WeatherCondition, number>>;
  readonly idealPressureMmHg: number;
  readonly pressureSensitivity: number;
  readonly winterkillResistance: number;
  readonly biteSignature: BiteSignature;
  readonly fightPowerFactor: number;
  readonly staminaFactor: number;
  readonly lineShyness: number;
  readonly pricePerKg: number;
  readonly growth: SpeciesGrowthParams;
}
