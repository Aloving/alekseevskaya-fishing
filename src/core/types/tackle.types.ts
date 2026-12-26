/**
 * Modular tackle, rod action, float/feeder/spinning rig parts, and shop catalog types.
 */
export type RigType = 'float' | 'feeder' | 'spin';
export type RodAction = 'stiff_bamboo' | 'slow' | 'medium' | 'fast';
export type FeederMountType = 'sliding' | 'paternoster' | 'inline' | 'method';
export type LureSubType = 'silicone' | 'metal' | 'wobbler';

export type BaitSize = 'small' | 'medium' | 'large' | 'xlarge';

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
  | 'float'
  | 'feeder_weight'
  | 'bite_alarm'
  | 'feeder_gum'
  | 'bait'
  | 'groundbait'
  | 'food'
  | 'camp';

export interface RodDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly type: RigType;
  readonly supportedRigs?: readonly RigType[];
  readonly maxLoadKg: number;
  readonly lengthMeters: number;
  readonly castRangeMeters: number;
  readonly durability?: number;
  readonly action?: RodAction;
  readonly shockAbsorption?: number;
  readonly sensitivity?: number;
  readonly castAccuracy?: number;
  readonly wearResistance?: number;
  readonly price: number;
}

export interface ReelDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly dragPowerKg: number;
  readonly retrieveSpeedMps: number;
  readonly dragSmoothness?: number;
  readonly price: number;
}

export interface LineDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly breakLoadKg: number;
  readonly diameterMm: number;
  readonly lengthMeters: number;
  readonly material?: 'mono' | 'fluoro' | 'braid';
  readonly stretch?: number;
  readonly visibilityMult?: number;
  readonly price: number;
}

export interface LeaderDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly breakLoadKg: number;
  readonly diameterMm: number;
  readonly antiBiteOff: boolean;
  readonly material?: 'mono' | 'fluoro' | 'steel' | 'titanium';
  readonly visibilityMult?: number;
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
  readonly hookupBonus?: number;
  readonly escapeReduction?: number;
  readonly snagEscapeBonus?: number;
  readonly revealRadiusNorm?: number;
  readonly showsSnags?: boolean;
  readonly price: number;
}

export interface FloatDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly visualStyle: 'quill' | 'classic' | 'needle' | 'glow' | 'bolognese' | 'waggler';
  readonly windStability: number;
  readonly nightVisibility: number;
  readonly biteWindowBonusSec: number;
  readonly shynessReduction: number;
  readonly castRangeBonus: number;
  readonly currentBonus: number;
  readonly desc: string;
  readonly price: number;
}

export interface FeederWeightDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly weightGrams: number;
  readonly isCage: boolean;
  readonly allowsMethod?: boolean;
  readonly castRangeBonus: number;
  readonly currentHoldBonus: number;
  readonly chumBonusMult: number;
  readonly trophyBias: number;
  readonly visualStyle: 'spoon' | 'spring' | 'cage' | 'bullet' | 'flat';
  readonly desc: string;
  readonly price: number;
}

export interface BiteAlarmDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly soundStyle: 'single_bell' | 'twin_bell' | 'electronic';
  readonly alertsOnNibble: boolean;
  readonly nightGlow: boolean;
  readonly biteWindowBonusSec: number;
  readonly desc: string;
  readonly price: number;
}

export interface FeederGumDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly shockAbsorptionBonus: number;
  readonly escapeReduction: number;
  readonly desc: string;
  readonly price: number;
}

export interface BaitDef {
  readonly id: string;
  readonly name: string;
  readonly image?: string;
  readonly category: BaitCategory;
  readonly baitSize?: BaitSize;
  readonly isOrganic: boolean;
  readonly packQty: number;
  readonly shelfLifeGameHours?: number;
  readonly lureSubType?: LureSubType;
  readonly runningDepthMeters?: number;
  readonly castRangeMult?: number;
  readonly snagFactor?: number;
  readonly speciesBonus?: Readonly<Record<string, number>>;
  readonly trophyBias?: number;
  readonly speciesTrophyBias?: Readonly<Record<string, number>>;
  readonly desc?: string;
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
  readonly synergyBaits?: readonly string[];
  readonly trophyBiasAdd?: number;
  readonly desc?: string;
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

export type DailyStarterKitId = 'float' | 'feeder';

export interface DailyStarterKitItemEntry {
  readonly category: ItemCategory;
  readonly id: string;
  readonly qty: number;
}

export interface DailyStarterKitPresetDef {
  readonly id: DailyStarterKitId;
  readonly name: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly grantRodIfNoneWorking: RodDef;
  readonly guaranteedItems: readonly DailyStarterKitItemEntry[];
}

export interface DailyStarterKitDef {
  readonly cooldownMode: string;
  readonly defaultKitId?: DailyStarterKitId;
  readonly description: string;
  readonly grantRodIfNoneWorking: RodDef;
  readonly guaranteedItems: readonly DailyStarterKitItemEntry[];
  readonly kits?: readonly DailyStarterKitPresetDef[];
}

export interface ShopCatalog {
  readonly dailyStarterKit: DailyStarterKitDef;
  readonly rods: readonly RodDef[];
  readonly reels: readonly ReelDef[];
  readonly lines: readonly LineDef[];
  readonly leaders: readonly LeaderDef[];
  readonly hooksAndTools: readonly HookOrToolDef[];
  readonly floats?: readonly FloatDef[];
  readonly feederWeights?: readonly FeederWeightDef[];
  readonly biteAlarms?: readonly BiteAlarmDef[];
  readonly feederGums?: readonly FeederGumDef[];
  readonly baits: readonly BaitDef[];
  readonly groundbaits: readonly GroundbaitDef[];
  readonly groundbaitFlavors?: readonly GroundbaitFlavorDef[];
  readonly campingAndFood: readonly FoodOrCampDef[];
  readonly cabinUpgrades: readonly CabinUpgradeDef[];
}
