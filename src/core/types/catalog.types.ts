/**
 * Static data-driven catalog domain types (fish species, shop, waterbodies, region map).
 */

export type SubstrateType = 'sand' | 'silt' | 'shell' | 'pebble';
export type FishRole = 'predator' | 'opportunist' | 'prey';
export type BiteSignature = 'sharp_sink' | 'dip_and_pull' | 'lift_lay';
export type WeatherCondition = 'clear' | 'cloudy' | 'rain' | 'storm';
export type RigType = 'float' | 'feeder' | 'spin';
export type BaitCategory =
  | 'dough'
  | 'worm'
  | 'larva'
  | 'insect'
  | 'boilie'
  | 'live_bait'
  | 'lure';

export type ItemCategory =
  | 'rod'
  | 'reel'
  | 'line'
  | 'leader'
  | 'hook'
  | 'tool'
  | 'bait'
  | 'groundbait'
  | 'food'
  | 'camp';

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

export interface RodDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly type: RigType;
  readonly maxLoadKg: number;
  readonly lengthMeters: number;
  readonly castRangeMeters: number;
  readonly durability?: number;
  readonly price: number;
}

export interface ReelDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly dragPowerKg: number;
  readonly retrieveSpeedMps: number;
  readonly price: number;
}

export interface LineDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly breakLoadKg: number;
  readonly diameterMm: number;
  readonly lengthMeters: number;
  readonly price: number;
}

export interface LeaderDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly breakLoadKg: number;
  readonly diameterMm: number;
  readonly antiBiteOff: boolean;
  readonly price: number;
}

export interface HookOrToolDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly size?: number;
  readonly weedless?: boolean;
  readonly snagFactor?: number;
  readonly hookupPenalty?: number;
  readonly snagEscapeBonus?: number;
  readonly revealRadiusNorm?: number;
  readonly showsSnags?: boolean;
  readonly price: number;
}

export interface BaitDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly category: BaitCategory;
  readonly isOrganic: boolean;
  readonly packQty: number;
  readonly shelfLifeGameHours?: number;
  readonly price: number;
}

export interface GroundbaitDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly radiusNorm: number;
  readonly durationGameHours: number;
  readonly baseBonus: number;
  readonly targetSpecies: readonly string[];
  readonly price: number;
}

export interface GroundbaitFlavorDef {
  readonly id: string;
  readonly name: string;
  readonly bonusAdd: number;
  readonly radiusAdd: number;
  readonly durationAddHours: number;
  readonly targetSpecies: readonly string[];
}

export interface FoodOrCampDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly hungerRestore?: number;
  readonly thirstRestore?: number;
  readonly energyRestore?: number;
  readonly requiresFishKg?: number;
  readonly permanentTool?: boolean;
  readonly maxSleepEnergy?: number;
  readonly rainProtection?: number;
  readonly price: number;
}

export interface CabinUpgradeDef {
  readonly id: string;
  readonly name: string;
  readonly effect: string;
  readonly price: number;
  readonly ownedByDefault?: boolean;
}

export interface DailyStarterKitDef {
  readonly cooldownMode: string;
  readonly description: string;
  readonly grantRodIfNoneWorking: RodDef;
  readonly guaranteedItems: readonly {
    readonly category: ItemCategory;
    readonly id: string;
    readonly qty: number;
  }[];
}

export interface ShopCatalog {
  readonly dailyStarterKit: DailyStarterKitDef;
  readonly rods: readonly RodDef[];
  readonly reels: readonly ReelDef[];
  readonly lines: readonly LineDef[];
  readonly leaders: readonly LeaderDef[];
  readonly hooksAndTools: readonly HookOrToolDef[];
  readonly baits: readonly BaitDef[];
  readonly groundbaits: readonly GroundbaitDef[];
  readonly groundbaitFlavors?: readonly GroundbaitFlavorDef[];
  readonly campingAndFood: readonly FoodOrCampDef[];
  readonly cabinUpgrades: readonly CabinUpgradeDef[];
}

export * from './map.types';
