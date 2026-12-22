/**
 * Strict domain types for Local Fishing × Stanitsa Alexeyevskaya.
 * Zero DOM, zero Canvas, zero `any`.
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

export interface BakedBathymetry {
  readonly waterbodyId: string;
  readonly width: number;
  readonly height: number;
  readonly depthGrid: Float32Array;
  readonly substrateGrid: Uint8Array;
  readonly dropOffGrid: Float32Array;
  readonly coverGrid: Float32Array;
  readonly features: readonly BottomFeature[];
  readonly snags: readonly Snag3D[];
  readonly currentStrength: number;
}

export interface BathymetrySample {
  readonly x: number;
  readonly y: number;
  readonly depthMeters: number;
  readonly substrate: SubstrateType;
  readonly dropOff: number;
  readonly coverBonus: number;
  readonly nearSnag: Snag3D | null;
  readonly snagDistanceNorm: number;
  readonly inShelter: boolean;
  readonly shelterBonus: number;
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

export interface InventoryItem {
  instanceId: string;
  itemId: string;
  category: ItemCategory;
  quantity: number;
  durability: number;
  storedIn: 'backpack' | 'cabin_chest';
}

export interface RigSlot {
  slotIndex: 0 | 1 | 2;
  rodInstanceId: string | null;
  reelInstanceId: string | null;
  lineInstanceId: string | null;
  leaderInstanceId: string | null;
  hookInstanceId: string | null;
  baitItemId: string | null;
  floatDepthMeters: number;
  dragLevel: number;
}

export interface RigEffectiveStrengths {
  readonly rodMaxLoadKg: number;
  readonly reelDragMaxKg: number;
  readonly lineBreakLoadKg: number;
  readonly leaderBreakLoadKg: number | null;
  readonly lineDiameterMm: number;
  readonly effectiveLineBreakKg: number;
  readonly hasAntiBiteOff: boolean;
  readonly weakestLink: 'leader' | 'line' | 'rod';
  readonly castRangeMeters: number;
  readonly rigType: RigType;
}

export interface KeepnetFish {
  id: number;
  speciesId: string;
  weightKg: number;
  lengthCm: number;
  caughtDay: number;
  caughtWaterbodyId: string;
  isTrophy: boolean;
  usedAsLiveBait: boolean;
  smoked: boolean;
  trackedFishId?: string;
  nickname?: string;
}

export interface HookedFish {
  speciesId: string;
  weightKg: number;
  lengthCm: number;
  isTrophy: boolean;
  trackedFishId: string | null;
  nickname: string;
  baitCategory: BaitCategory;
  baitItemId: string;
  fightPower: number;
  stamina: number;
  maxStamina: number;
  dashTimerSec: number;
  dashStrength: number;
  aggression: number;
  distanceMeters: number;
  initialDistanceMeters: number;
  headingX: number;
  headingY: number;
  embeddedGearFound: string[];
}

export type RodPhase =
  | 'idle'
  | 'waiting'
  | 'nibble'
  | 'strike'
  | 'fighting'
  | 'snagged';

export interface BiteState {
  speciesId: string;
  signature: BiteSignature;
  phaseElapsedSec: number;
  phaseDurationSec: number;
  floatOffsetY: number;
  floatTilt: number;
  candidateTrackedId: string | null;
  candidateWeightKg: number;
  candidateLengthCm: number;
  candidateNickname: string;
  candidateAggression: number;
}

export interface SnagState {
  snagId: string;
  twitchAttempts: number;
  maxTwitchAttempts: number;
}

export interface RodRuntimeState {
  slotIndex: 0 | 1 | 2;
  phase: RodPhase;
  castX: number;
  castY: number;
  waterDepthAtCast: number;
  effectiveHookDepth: number;
  lineOutMeters: number;
  rodLoadRatio: number;
  lineLoadRatio: number;
  bite: BiteState | null;
  hooked: HookedFish | null;
  snag: SnagState | null;
  elapsedWaitingSec: number;
  spinRetrieveProgress: number;
  lastOutcome: string | null;
}

export interface PlayerProfile {
  name: string;
  money: number;
  hunger: number;
  energy: number;
  currentNodeId: string;
  simDay: number;
  simHour: number;
  lastDailyKitDay: number;
  nextItemSeq: number;
  nextFishSeq: number;
  nextPinSeq: number;
  totalCaughtCount: number;
  personalBestWeightKg: number;
  personalBestSpeciesId: string | null;
}

export interface UserMapPin {
  id: number;
  waterbodyId: string;
  x: number;
  y: number;
  label: string;
  note: string;
}

export type EncounterOutcome = 'caught' | 'released' | 'escaped' | 'line_break' | 'rod_break';

export interface EncounterLogEntry {
  id: number;
  waterbodyId: string;
  fishId: string | null;
  speciesId: string;
  simDay: number;
  weightKg: number;
  outcome: EncounterOutcome;
  baitId: string;
  spotX: number;
  spotY: number;
  notes: string;
}

export interface GameEvent {
  readonly kind:
    | 'log'
    | 'cast'
    | 'plop'
    | 'nibble'
    | 'bite_strike'
    | 'hooked'
    | 'caught'
    | 'escaped'
    | 'line_break'
    | 'rod_break'
    | 'snagged'
    | 'snag_freed'
    | 'bite_off'
    | 'chum'
    | 'trophy'
    | 'gear_recovered';
  readonly message: string;
  readonly slotIndex?: 0 | 1 | 2;
  readonly fish?: KeepnetFish;
  readonly recoveredGear?: readonly string[];
}

export interface GameState {
  version: number;
  seed: number;
  player: PlayerProfile;
  cabinUpgrades: Record<string, boolean>;
  inventory: InventoryItem[];
  rigSlots: [RigSlot, RigSlot, RigSlot];
  rodStates: [RodRuntimeState, RodRuntimeState, RodRuntimeState];
  activeSlotIndex: 0 | 1 | 2;
  keepnet: KeepnetFish[];
  weather: WeatherState;
  waterbodyConfigs: Record<string, WaterbodyConfig>;
  ecosystems: Record<string, WaterbodyEcosystem>;
  userPins: UserMapPin[];
  encounterLog: EncounterLogEntry[];
  eventFeed: string[];
}

export interface GameCatalogs {
  readonly species: readonly SpeciesDef[];
  readonly speciesMap: Readonly<Record<string, SpeciesDef>>;
  readonly shop: ShopCatalog;
  readonly region: RegionMapConfig;
}

export interface StorageAdapter {
  load(): string | null;
  save(serialized: string): void;
  clear(): void;
}
