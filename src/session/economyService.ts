/**
 * High-level server-authoritative economy service used by Shop, Cabin, Keepnet, Base, and Catch UIs.
 * Every purchase, upgrade, fish sale, smoking, live-bait conversion, daily kit claim, and catch registration
 * executes on the backend and reconciles local GameState to the server's authoritative snapshot.
 * Never falls back to unverified client-side money/item minting when the server rejects or is unreachable.
 */
import { equipGrantedStarterRod, getSimHours } from '../core/inventory';
import type { DailyStarterKitId, GameState, ItemCategory, KeepnetFish } from '../core/types';
import {
  applyAuthoritativeEconomy,
  EconomyApiClient,
  type EconomyAuthCredentials,
} from './economyApiClient';
import type { EconomyPort } from './economyPort';
import type { FetchLike } from './sessionApiClient';

export interface EconomyContextProvider {
  readonly getSessionId: () => string;
  readonly getCredentials: () => EconomyAuthCredentials;
  readonly saveLocalState: (state: GameState) => void;
  readonly onReconciled?: () => void;
}

export class EconomyService implements EconomyPort {
  private readonly api: EconomyApiClient;

  constructor(
    private readonly ctx: EconomyContextProvider,
    opts?: { readonly apiBaseUrl?: string; readonly fetchFn?: FetchLike },
  ) {
    this.api = new EconomyApiClient(opts?.apiBaseUrl, opts?.fetchFn);
  }

  private reconcile(state: GameState, economy: Parameters<typeof applyAuthoritativeEconomy>[1] | undefined): void {
    if (!economy) return;
    applyAuthoritativeEconomy(state, economy);
    this.ctx.saveLocalState(state);
    this.ctx.onReconciled?.();
  }

  async buyShopItem(
    state: GameState,
    category: ItemCategory,
    itemId: string,
  ): Promise<{ readonly ok: true; readonly spent: number; readonly name: string } | { readonly ok: false; readonly reason: string }> {
    const res = await this.api.buyShopItem(
      this.ctx.getSessionId(),
      category,
      itemId,
      this.ctx.getCredentials(),
      getSimHours(state.player),
    );
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true, spent: res.spent, name: res.name };
  }

  async buyCabinUpgrade(
    state: GameState,
    upgradeId: string,
  ): Promise<{ readonly ok: true; readonly spent: number; readonly name: string } | { readonly ok: false; readonly reason: string }> {
    const res = await this.api.buyCabinUpgrade(this.ctx.getSessionId(), upgradeId, this.ctx.getCredentials());
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true, spent: res.spent, name: res.name };
  }

  async sellFish(
    state: GameState,
    fishId: number,
  ): Promise<{ readonly ok: true; readonly earned: number } | { readonly ok: false; readonly reason: string }> {
    const res = await this.api.sellFish(this.ctx.getSessionId(), fishId, this.ctx.getCredentials());
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true, earned: res.earned };
  }

  async sellAllFish(
    state: GameState,
    opts?: { readonly skipBountyMatches?: boolean },
  ): Promise<
    | { readonly ok: true; readonly count: number; readonly earned: number; readonly skippedBountyCount: number }
    | { readonly ok: false; readonly reason: string }
  > {
    const res = await this.api.sellAllFish(
      this.ctx.getSessionId(),
      this.ctx.getCredentials(),
      opts?.skipBountyMatches ? state.player.simDay : undefined,
    );
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true, count: res.count, earned: res.earned, skippedBountyCount: res.skippedBountyCount ?? 0 };
  }

  async fulfillBounty(
    state: GameState,
    fishId: number,
    orderId: string,
  ): Promise<
    | { readonly ok: true; readonly earned: number; readonly bonus: number; readonly completed: boolean }
    | { readonly ok: false; readonly reason: string }
  > {
    const res = await this.api.fulfillBounty(
      this.ctx.getSessionId(),
      fishId,
      orderId,
      state.player.simDay,
      this.ctx.getCredentials(),
    );
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true, earned: res.earned, bonus: res.bonus, completed: res.completed };
  }

  async smokeFish(
    state: GameState,
    fishId: number,
  ): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }> {
    const res = await this.api.smokeFish(this.ctx.getSessionId(), fishId, this.ctx.getCredentials());
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true };
  }

  async convertToLiveBait(
    state: GameState,
    fishId: number,
  ): Promise<{ readonly ok: true; readonly baitId: string; readonly baitName: string } | { readonly ok: false; readonly reason: string }> {
    const res = await this.api.convertToLiveBait(
      this.ctx.getSessionId(),
      fishId,
      this.ctx.getCredentials(),
      getSimHours(state.player),
    );
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true, baitId: res.baitId, baitName: res.baitName };
  }

  async releaseFish(
    state: GameState,
    fishId: number,
  ): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }> {
    const res = await this.api.releaseFish(this.ctx.getSessionId(), fishId, this.ctx.getCredentials());
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true };
  }

  async claimDailyKit(
    state: GameState,
    kitId?: DailyStarterKitId,
  ): Promise<
    | { readonly ok: true; readonly kitId: DailyStarterKitId; readonly grantedRod: boolean; readonly summary: string }
    | { readonly ok: false; readonly reason: string }
  > {
    const res = await this.api.claimDailyKit(
      this.ctx.getSessionId(),
      state.player.simDay,
      this.ctx.getCredentials(),
      kitId,
    );
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    const resolvedKitId: DailyStarterKitId = res.kitId ?? kitId ?? 'float';
    if (res.grantedRod && res.grantedRodItemId) {
      if (equipGrantedStarterRod(state, res.grantedRodItemId, resolvedKitId)) {
        this.ctx.saveLocalState(state);
      }
    }
    return { ok: true, kitId: resolvedKitId, grantedRod: res.grantedRod, summary: res.summary };
  }

  async registerCatch(
    state: GameState,
    fish: KeepnetFish,
  ): Promise<{ readonly ok: true; readonly fish: KeepnetFish } | { readonly ok: false; readonly reason: string }> {
    const res = await this.api.registerCatch(this.ctx.getSessionId(), fish, this.ctx.getCredentials());
    this.reconcile(state, res.economy);
    if (!res.ok) return { ok: false, reason: res.error };
    return { ok: true, fish: res.fish };
  }
}

export function formatEconomyErrorRu(reason: string): string {
  switch (reason) {
    case 'NOT_ENOUGH_MONEY': return 'Недостаточно монет на серверном счёте!';
    case 'ALREADY_OWNED': return 'Этот предмет или улучшение уже куплено.';
    case 'COOLDOWN_ACTIVE': return 'Бесплатный набор сегодня уже получен (доступен 1 набор в день).';
    case 'INVALID_KIT': return 'Выбран неизвестный базовый набор.';
    case 'FISH_NOT_FOUND': return 'Рыба не найдена в серверном садке.';
    case 'SMOKER_REQUIRED': return 'Сначала постройте коптильню в домике.';
    case 'ALREADY_SMOKED': return 'Эта рыба уже закопчена.';
    case 'NOT_LIVE_BAIT_SPECIES': return 'Из этой рыбы нельзя сделать живца.';
    case 'FISH_TOO_LARGE_FOR_LIVE_BAIT': return 'Эта рыба слишком крупная для живца — подходят только мелкие экземпляры.';
    case 'BOUNTY_FRESH_ONLY': return 'По объявлению принимают только свежую рыбу (копчёную продавайте через Садок).';
    case 'BOUNTY_NOT_FOUND': return 'Объявление устарело или не найдено на этой неделе.';
    case 'BOUNTY_FISH_MISMATCH': return 'Эта рыба не подходит по виду или весу к выбранному объявлению.';
    case 'BOUNTY_LIMIT_REACHED': return 'Лимит по этому объявлению на этой неделе уже закрыт!';
    case 'SERVER_UNAVAILABLE': return 'Нет связи с сервером — операции с магазином и деньгами недоступны оффлайн.';
    case 'AUTH_TOKEN_REQUIRED':
    case 'SESSION_SECRET_REQUIRED': return 'Ошибка авторизации сессии — обновите страницу или войдите в аккаунт.';
    default: return 'Сервер отклонил операцию.';
  }
}
