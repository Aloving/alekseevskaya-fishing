/**
 * Offline EconomyPort implementation backed by pure core functions.
 * Used exclusively by the dev-only Lab and automated modular/chain tests.
 */
import { fulfillBountyLocal } from '../core/bounties';
import { buyCabinUpgrade as buyCabinUpgradeCore, smokeKeepnetFish } from '../core/camping';
import {
  buyShopItem as buyShopItemCore,
  claimDailyStarterKit,
  convertFishToLiveBait,
  releaseKeepnetFish,
  sellAllKeepnetFish,
  sellKeepnetFish,
} from '../core/inventory';
import { createRng, type RngFn } from '../core/rng';
import type { DailyStarterKitId, GameCatalogs, GameState, ItemCategory, KeepnetFish } from '../core/types';
import type {
  BuyCabinUpgradeResult,
  BuyShopItemResult,
  ClaimDailyKitResult,
  ConvertToLiveBaitResult,
  EconomyPort,
  FulfillBountyResult,
  RegisterCatchResult,
  ReleaseFishResult,
  SellAllFishResult,
  SellFishResult,
  SmokeFishResult,
} from '../session/economyPort';

export class LocalEconomyService implements EconomyPort {
  private readonly catalogs: GameCatalogs;
  private readonly saveLocalState?: (state: GameState) => void;
  private readonly rng: RngFn;

  constructor(opts: {
    readonly catalogs: GameCatalogs;
    readonly saveLocalState?: (state: GameState) => void;
    readonly seed?: number;
  }) {
    this.catalogs = opts.catalogs;
    this.saveLocalState = opts.saveLocalState;
    this.rng = createRng(opts.seed ?? 20261223);
  }

  private persist(state: GameState): void {
    this.saveLocalState?.(state);
  }

  async buyShopItem(
    state: GameState,
    category: ItemCategory,
    itemId: string,
  ): Promise<BuyShopItemResult> {
    const res = buyShopItemCore(state, this.catalogs.shop, category, itemId);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.persist(state);
    return { ok: true, spent: res.spent, name: res.name };
  }

  async buyCabinUpgrade(state: GameState, upgradeId: string): Promise<BuyCabinUpgradeResult> {
    const def = this.catalogs.shop.cabinUpgrades.find((u) => u.id === upgradeId);
    const res = buyCabinUpgradeCore(state, upgradeId, this.catalogs.shop);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.persist(state);
    return { ok: true, spent: def?.price ?? 0, name: res.name };
  }

  async sellFish(state: GameState, fishId: number): Promise<SellFishResult> {
    const res = sellKeepnetFish(state, fishId, this.catalogs);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.persist(state);
    return { ok: true, earned: res.earned };
  }

  async sellAllFish(
    state: GameState,
    opts?: { readonly skipBountyMatches?: boolean },
  ): Promise<SellAllFishResult> {
    const res = sellAllKeepnetFish(state, this.catalogs, opts);
    this.persist(state);
    return { ok: true, count: res.count, earned: res.earned, skippedBountyCount: res.skippedBountyCount };
  }

  async fulfillBounty(
    state: GameState,
    fishId: number,
    orderId: string,
  ): Promise<FulfillBountyResult> {
    const res = fulfillBountyLocal(state, fishId, orderId);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.persist(state);
    return { ok: true, earned: res.earned, bonus: res.bonus, completed: res.completed };
  }

  async smokeFish(state: GameState, fishId: number): Promise<SmokeFishResult> {
    const res = smokeKeepnetFish(state, fishId);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.persist(state);
    return { ok: true };
  }

  async convertToLiveBait(state: GameState, fishId: number): Promise<ConvertToLiveBaitResult> {
    const res = convertFishToLiveBait(state, fishId, this.catalogs);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.persist(state);
    return { ok: true, baitId: res.baitId, baitName: res.baitName };
  }

  async releaseFish(state: GameState, fishId: number): Promise<ReleaseFishResult> {
    const res = releaseKeepnetFish(state, fishId, this.catalogs, this.rng);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.persist(state);
    return { ok: true };
  }

  async claimDailyKit(
    state: GameState,
    kitId?: DailyStarterKitId,
  ): Promise<ClaimDailyKitResult> {
    const res = claimDailyStarterKit(state, this.catalogs.shop, kitId);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.persist(state);
    return { ok: true, kitId: res.kitId, grantedRod: res.grantedRod, summary: res.summary };
  }

  async registerCatch(state: GameState, fish: KeepnetFish): Promise<RegisterCatchResult> {
    // Simulation already appends caught fish into state.keepnet locally.
    this.persist(state);
    return { ok: true, fish };
  }
}
