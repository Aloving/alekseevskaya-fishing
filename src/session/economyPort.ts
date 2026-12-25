/**
 * Dependency-inversion port for economy operations used by UI modals and screens.
 * Production uses server-authoritative EconomyService; offline Lab and tests use LocalEconomyService.
 */
import type { DailyStarterKitId, GameState, ItemCategory, KeepnetFish } from '../core/types';

export type EconomyFailure = { readonly ok: false; readonly reason: string };

export type BuyShopItemResult =
  | { readonly ok: true; readonly spent: number; readonly name: string }
  | EconomyFailure;

export type BuyCabinUpgradeResult =
  | { readonly ok: true; readonly spent: number; readonly name: string }
  | EconomyFailure;

export type SellFishResult =
  | { readonly ok: true; readonly earned: number }
  | EconomyFailure;

export type SellAllFishResult =
  | {
      readonly ok: true;
      readonly count: number;
      readonly earned: number;
      readonly skippedBountyCount: number;
    }
  | EconomyFailure;

export type FulfillBountyResult =
  | {
      readonly ok: true;
      readonly earned: number;
      readonly bonus: number;
      readonly completed: boolean;
    }
  | EconomyFailure;

export type SmokeFishResult = { readonly ok: true } | EconomyFailure;

export type ConvertToLiveBaitResult =
  | { readonly ok: true; readonly baitId: string; readonly baitName: string }
  | EconomyFailure;

export type ReleaseFishResult = { readonly ok: true } | EconomyFailure;

export type ClaimDailyKitResult =
  | {
      readonly ok: true;
      readonly kitId: DailyStarterKitId;
      readonly grantedRod: boolean;
      readonly summary: string;
    }
  | EconomyFailure;

export type RegisterCatchResult =
  | { readonly ok: true; readonly fish: KeepnetFish }
  | EconomyFailure;

export interface EconomyPort {
  buyShopItem(state: GameState, category: ItemCategory, itemId: string): Promise<BuyShopItemResult>;
  buyCabinUpgrade(state: GameState, upgradeId: string): Promise<BuyCabinUpgradeResult>;
  sellFish(state: GameState, fishId: number): Promise<SellFishResult>;
  sellAllFish(
    state: GameState,
    opts?: { readonly skipBountyMatches?: boolean },
  ): Promise<SellAllFishResult>;
  fulfillBounty(state: GameState, fishId: number, orderId: string): Promise<FulfillBountyResult>;
  smokeFish(state: GameState, fishId: number): Promise<SmokeFishResult>;
  convertToLiveBait(state: GameState, fishId: number): Promise<ConvertToLiveBaitResult>;
  releaseFish(state: GameState, fishId: number): Promise<ReleaseFishResult>;
  claimDailyKit(state: GameState, kitId?: DailyStarterKitId): Promise<ClaimDailyKitResult>;
  registerCatch(state: GameState, fish: KeepnetFish): Promise<RegisterCatchResult>;
}
