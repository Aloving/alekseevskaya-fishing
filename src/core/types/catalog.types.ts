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
  readonly role: FishRole;
  readonly predatorFear: number;
  readonly canBeLiveBait: boolean;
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
  readonly dragPowerKg: number;
  readonly retrieveSpeedMps: number;
  readonly price: number;
}

export interface LineDef {
  readonly id: string;
  readonly name: string;
  readonly breakLoadKg: number;
  readonly diameterMm: number;
  readonly lengthMeters: number;
  readonly price: number;
}

export interface LeaderDef {
  readonly id: string;
  readonly name: string;
  readonly breakLoadKg: number;
  readonly diameterMm: number;
  readonly antiBiteOff: boolean;
  readonly price: number;
}

export interface HookOrToolDef {
  readonly id: string;
  readonly name: string;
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
  readonly category: BaitCategory;
  readonly isOrganic: boolean;
  readonly packQty: number;
  readonly price: number;
}

export interface GroundbaitDef {
  readonly id: string;
  readonly name: string;
  readonly radiusNorm: number;
  readonly durationGameHours: number;
  readonly baseBonus: number;
  readonly targetSpecies: readonly string[];
  readonly price: number;
}

export interface FoodOrCampDef {
  readonly id: string;
  readonly name: string;
  readonly hungerRestore?: number;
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
  readonly campingAndFood: readonly FoodOrCampDef[];
  readonly cabinUpgrades: readonly CabinUpgradeDef[];
}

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

export interface WaterbodyConfig {
  readonly id: string;
  readonly name: string;
  readonly visualTheme: WaterbodyVisualTheme;
  readonly areaHa: number;
  readonly trophicClass: 'oligotrophic' | 'mesotrophic' | 'eutrophic';
  readonly carryingCapacityKgPerHa: number;
  readonly spawningQuality: number;
  readonly npcFishingPressure: number;
  readonly winterkillRisk: number;
  readonly baseShoreSlopeMeters: number;
  readonly defaultSubstrate: SubstrateType;
  readonly currentStrength: number;
  readonly features: readonly BottomFeature[];
  readonly snags: readonly Snag3D[];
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
}

export interface RegionMapConfig {
  readonly id: string;
  readonly name: string;
  readonly center: { readonly lat: number; readonly lon: number };
  readonly bounds: GeoBounds;
  readonly nodes: readonly WorldNode[];
  readonly roads: readonly (readonly [string, string])[];
}
