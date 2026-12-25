/**
 * Player gameplay, rig slots, fighting state, events, root GameState, and StorageAdapter contract.
 */
import type {
  BaitCategory,
  BiteAlarmDef,
  BiteSignature,
  FeederGumDef,
  FeederMountType,
  FeederWeightDef,
  FloatDef,
  ItemCategory,
  RegionMapConfig,
  RigType,
  RodAction,
  ShopCatalog,
  SpeciesDef,
  WaterbodyConfig,
} from './catalog.types';
import type { SunkenJunkCatch, SunkenJunkKind, WaterbodyEcosystem, WeatherState } from './world.types';
export type { SunkenJunkCatch, SunkenJunkKind };

export interface InventoryItem {
  instanceId: string;
  itemId: string;
  category: ItemCategory;
  quantity: number;
  durability: number;
  storedIn: 'backpack' | 'cabin_chest';
  expiresAtHours?: number;
}

export interface PreparedGroundbait {
  id: string;
  name: string;
  baseItemId: string;
  additiveBaitId: string | null;
  flavorId: string | null;
  portions: number;
  radiusNorm: number;
  durationGameHours: number;
  baseBonus: number;
  targetSpecies: string[];
}

export interface RigSlot {
  slotIndex: 0 | 1 | 2;
  rodInstanceId: string | null;
  reelInstanceId: string | null;
  lineInstanceId: string | null;
  leaderInstanceId: string | null;
  hookInstanceId: string | null;
  baitItemId: string | null;
  rigMode?: RigType;
  floatInstanceId?: string | null;
  feederWeightInstanceId?: string | null;
  biteAlarmInstanceId?: string | null;
  feederGumInstanceId?: string | null;
  feederMount?: FeederMountType;
  floatDepthMeters: number;
  dragLevel: number;
  retrieveSpeedLevel?: number;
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
  readonly supportedRigs: readonly RigType[];
  readonly rodAction: RodAction;
  readonly shockAbsorption: number;
  readonly sensitivity: number;
  readonly castAccuracy: number;
  readonly wearResistance: number;
  readonly dragSmoothness: number;
  readonly lineStretch: number;
  readonly lineVisibilityMult: number;
  readonly floatDef: FloatDef | null;
  readonly feederWeightDef: FeederWeightDef | null;
  readonly biteAlarmDef: BiteAlarmDef | null;
  readonly feederGumDef: FeederGumDef | null;
  readonly feederMount: FeederMountType;
  readonly hasReel: boolean;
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
  isJunk?: boolean;
  junkKind?: SunkenJunkKind;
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
  overloadSec?: number;
  distanceMeters: number;
  initialDistanceMeters: number;
  headingX: number;
  headingY: number;
  embeddedGearFound: string[];
}

export type RodPhase = 'idle' | 'waiting' | 'nibble' | 'strike' | 'fighting' | 'snagged';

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
  source?: 'snag' | 'shore' | 'tire';
  label?: string;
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
  thirst: number;
  energy: number;
  currentNodeId: string;
  simDay: number;
  simHour: number;
  lastDailyKitDay: number;
  nextItemSeq: number;
  nextFishSeq: number;
  nextPinSeq: number;
  totalCaughtCount: number;
  junkCleanedCount?: number;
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
    | 'bell_ring'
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
    | 'junk_caught'
    | 'gear_recovered';
  readonly message: string;
  readonly slotIndex?: 0 | 1 | 2;
  readonly rigType?: RigType;
  readonly alarmStyle?: 'single_bell' | 'twin_bell' | 'electronic';
  readonly fish?: KeepnetFish;
  readonly junk?: SunkenJunkCatch;
  readonly recoveredGear?: readonly string[];
}

export interface GameState {
  version: number;
  seed: number;
  player: PlayerProfile;
  cabinUpgrades: Record<string, boolean>;
  inventory: InventoryItem[];
  preparedGroundbaits: PreparedGroundbait[];
  selectedGroundbaitId: string | null;
  rigSlots: [RigSlot, RigSlot, RigSlot];
  rodStates: [RodRuntimeState, RodRuntimeState, RodRuntimeState];
  activeSlotIndex: 0 | 1 | 2;
  keepnet: KeepnetFish[];
  bountyProgress?: Record<string, Record<string, number>>;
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
