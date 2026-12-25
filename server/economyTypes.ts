/**
 * Server-side authoritative economy types (wallet, inventory, cabin upgrades, keepnet, transactions).
 */

export type ServerItemCategory =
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

export interface ServerInventoryItem {
  instanceId: string;
  itemId: string;
  category: ServerItemCategory;
  quantity: number;
  durability: number;
  storedIn: 'backpack' | 'cabin_chest';
  expiresAtHours?: number;
}

export interface ServerKeepnetFish {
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

export interface ServerEconomyState {
  money: number;
  lastDailyKitDay: number;
  nextItemSeq: number;
  nextFishSeq: number;
  cabinUpgrades: Record<string, boolean>;
  inventory: ServerInventoryItem[];
  keepnet: ServerKeepnetFish[];
  bountyProgress?: Record<string, Record<string, number>>;
}

export type EconomyTxType =
  | 'shop_buy'
  | 'cabin_upgrade'
  | 'sell_fish'
  | 'sell_all'
  | 'fulfill_bounty'
  | 'smoke_fish'
  | 'live_bait'
  | 'release_fish'
  | 'daily_kit'
  | 'catch_register'
  | 'admin_grant';

export interface EconomyTxLogInput {
  readonly txType: EconomyTxType;
  readonly moneyDelta: number;
  readonly moneyAfter: number;
  readonly itemId?: string | null;
  readonly category?: string | null;
  readonly details?: Record<string, unknown> | null;
}

export interface RegisterCatchInput {
  readonly fishId?: number;
  readonly speciesId: string;
  readonly weightKg: number;
  readonly lengthCm?: number;
  readonly caughtDay?: number;
  readonly caughtWaterbodyId: string;
  readonly trackedFishId?: string | null;
  readonly nickname?: string | null;
}

export type EconomyOpResult<T extends object = object> =
  | ({ readonly ok: true; readonly economy: ServerEconomyState } & T)
  | { readonly ok: false; readonly error: string; readonly economy?: ServerEconomyState };
