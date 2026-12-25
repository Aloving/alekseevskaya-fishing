/**
 * HTTP client for the server-authoritative economy API (/api/economy/:sessionId/*)
 * and deterministic client-state reconciler that snaps local wallet/inventory/upgrades/keepnet
 * to the backend's source of truth.
 */
import type { DailyStarterKitId, GameState, InventoryItem, ItemCategory, KeepnetFish } from '../core/types';
import type { FetchLike } from './sessionApiClient';

export interface AuthoritativeEconomySnapshot {
  readonly money: number;
  readonly lastDailyKitDay: number;
  readonly nextItemSeq: number;
  readonly nextFishSeq: number;
  readonly cabinUpgrades: Readonly<Record<string, boolean>>;
  readonly inventory: readonly InventoryItem[];
  readonly keepnet: readonly KeepnetFish[];
  readonly bountyProgress?: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

export interface EconomyAuthCredentials {
  readonly authToken?: string | null;
  readonly sessionSecret?: string | null;
}

export type EconomyApiResponse<T extends object = object> =
  | ({ readonly ok: true; readonly economy: AuthoritativeEconomySnapshot } & T)
  | { readonly ok: false; readonly error: string; readonly economy?: AuthoritativeEconomySnapshot };

function resolveDefaultApiBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (env?.['VITE_API_BASE_URL']) return env['VITE_API_BASE_URL'].replace(/\/+$/, '');
  } catch {
    // Ignore outside Vite
  }
  return '';
}

export function isAuthoritativeEconomySnapshot(raw: unknown): raw is AuthoritativeEconomySnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const o = raw as Record<string, unknown>;
  return (
    typeof o['money'] === 'number' &&
    Array.isArray(o['inventory']) &&
    Array.isArray(o['keepnet']) &&
    Boolean(o['cabinUpgrades']) &&
    typeof o['cabinUpgrades'] === 'object'
  );
}

/**
 * Overwrites economy-sensitive fields in client GameState with the backend's authoritative snapshot
 * and clears any rigSlot references pointing to non-existent/tampered items.
 */
export function applyAuthoritativeEconomy(state: GameState, eco: AuthoritativeEconomySnapshot): void {
  state.player.money = Math.max(0, Math.round(eco.money));
  state.player.lastDailyKitDay = Math.max(0, Math.floor(eco.lastDailyKitDay));
  state.player.nextItemSeq = Math.max(state.player.nextItemSeq, Math.floor(eco.nextItemSeq));
  state.player.nextFishSeq = Math.max(state.player.nextFishSeq, Math.floor(eco.nextFishSeq));

  state.cabinUpgrades = { ...eco.cabinUpgrades };
  state.inventory = eco.inventory.map((i) => ({ ...i }));
  state.keepnet = eco.keepnet.map((f) => ({ ...f }));
  if (eco.bountyProgress) {
    const copy: Record<string, Record<string, number>> = {};
    for (const [wk, ord] of Object.entries(eco.bountyProgress)) {
      copy[wk] = { ...ord };
    }
    state.bountyProgress = copy;
  }

  const validIds = new Set(state.inventory.map((i) => i.instanceId));
  for (const slot of state.rigSlots) {
    if (slot.rodInstanceId && !validIds.has(slot.rodInstanceId)) slot.rodInstanceId = null;
    if (slot.reelInstanceId && !validIds.has(slot.reelInstanceId)) slot.reelInstanceId = null;
    if (slot.lineInstanceId && !validIds.has(slot.lineInstanceId)) slot.lineInstanceId = null;
    if (slot.leaderInstanceId && !validIds.has(slot.leaderInstanceId)) slot.leaderInstanceId = null;
    if (slot.hookInstanceId && !validIds.has(slot.hookInstanceId)) slot.hookInstanceId = null;
    if (slot.floatInstanceId && !validIds.has(slot.floatInstanceId)) slot.floatInstanceId = null;
    if (slot.feederWeightInstanceId && !validIds.has(slot.feederWeightInstanceId)) slot.feederWeightInstanceId = null;
    if (slot.biteAlarmInstanceId && !validIds.has(slot.biteAlarmInstanceId)) slot.biteAlarmInstanceId = null;
    if (slot.feederGumInstanceId && !validIds.has(slot.feederGumInstanceId)) slot.feederGumInstanceId = null;
  }
}

export class EconomyApiClient {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike | null;

  constructor(apiBaseUrl?: string, fetchFn?: FetchLike) {
    this.baseUrl = (apiBaseUrl ?? resolveDefaultApiBase()).replace(/\/+$/, '');
    this.fetchFn = fetchFn ?? (typeof fetch === 'function' ? (u, init) => fetch(u, init) : null);
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  private headers(creds: EconomyAuthCredentials): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (creds.authToken) h['Authorization'] = `Bearer ${creds.authToken}`;
    if (creds.sessionSecret) h['X-Session-Secret'] = creds.sessionSecret;
    return h;
  }

  private async post<T extends object>(
    sessionId: string,
    action: string,
    payload: Record<string, unknown>,
    creds: EconomyAuthCredentials,
  ): Promise<EconomyApiResponse<T>> {
    if (!this.fetchFn) return { ok: false, error: 'SERVER_UNAVAILABLE' };
    try {
      const res = await this.fetchFn(
        this.url(`/api/economy/${encodeURIComponent(sessionId)}/${action}`),
        {
          method: 'POST',
          headers: this.headers(creds),
          body: JSON.stringify(payload),
        },
      );
      const json = (await res.json()) as Record<string, unknown>;
      const economy = isAuthoritativeEconomySnapshot(json['economy']) ? json['economy'] : undefined;
      if (!res.ok || !json['ok']) {
        return {
          ok: false,
          error: typeof json['error'] === 'string' ? json['error'] : `HTTP_${res.status}`,
          economy,
        };
      }
      if (!economy) {
        return { ok: false, error: 'INVALID_SERVER_RESPONSE' };
      }
      return json as unknown as EconomyApiResponse<T>;
    } catch {
      return { ok: false, error: 'SERVER_UNAVAILABLE' };
    }
  }

  async buyShopItem(
    sessionId: string,
    category: ItemCategory,
    itemId: string,
    creds: EconomyAuthCredentials,
    currentSimHours?: number,
  ): Promise<EconomyApiResponse<{ readonly spent: number; readonly name: string; readonly item: InventoryItem }>> {
    return this.post(
      sessionId,
      'buy',
      currentSimHours !== undefined ? { category, itemId, currentSimHours } : { category, itemId },
      creds,
    );
  }

  async buyCabinUpgrade(
    sessionId: string,
    upgradeId: string,
    creds: EconomyAuthCredentials,
  ): Promise<EconomyApiResponse<{ readonly spent: number; readonly name: string }>> {
    return this.post(sessionId, 'cabin-upgrade', { upgradeId }, creds);
  }

  async sellFish(
    sessionId: string,
    fishId: number,
    creds: EconomyAuthCredentials,
  ): Promise<EconomyApiResponse<{ readonly earned: number }>> {
    return this.post(sessionId, 'sell-fish', { fishId }, creds);
  }

  async sellAllFish(
    sessionId: string,
    creds: EconomyAuthCredentials,
    skipBountyForSimDay?: number,
  ): Promise<EconomyApiResponse<{ readonly count: number; readonly earned: number; readonly skippedBountyCount?: number }>> {
    return this.post(
      sessionId,
      'sell-all',
      skipBountyForSimDay !== undefined ? { skipBountyForSimDay } : {},
      creds,
    );
  }

  async fulfillBounty(
    sessionId: string,
    fishId: number,
    orderId: string,
    simDay: number,
    creds: EconomyAuthCredentials,
  ): Promise<
    EconomyApiResponse<{
      readonly earned: number;
      readonly bonus: number;
      readonly completed: boolean;
      readonly delivered: number;
      readonly maxCount: number;
    }>
  > {
    return this.post(sessionId, 'fulfill-bounty', { fishId, orderId, simDay }, creds);
  }

  async smokeFish(
    sessionId: string,
    fishId: number,
    creds: EconomyAuthCredentials,
  ): Promise<EconomyApiResponse> {
    return this.post(sessionId, 'smoke-fish', { fishId }, creds);
  }

  async convertToLiveBait(
    sessionId: string,
    fishId: number,
    creds: EconomyAuthCredentials,
    currentSimHours?: number,
  ): Promise<EconomyApiResponse<{ readonly baitId: string; readonly baitName: string }>> {
    return this.post(
      sessionId,
      'live-bait',
      currentSimHours !== undefined ? { fishId, currentSimHours } : { fishId },
      creds,
    );
  }

  async releaseFish(
    sessionId: string,
    fishId: number,
    creds: EconomyAuthCredentials,
  ): Promise<EconomyApiResponse<{ readonly released: boolean }>> {
    return this.post(sessionId, 'release-fish', { fishId }, creds);
  }

  async claimDailyKit(
    sessionId: string,
    simDay: number,
    creds: EconomyAuthCredentials,
    kitId?: DailyStarterKitId,
  ): Promise<
    EconomyApiResponse<{
      readonly kitId?: DailyStarterKitId;
      readonly grantedRod: boolean;
      readonly grantedRodItemId?: string | null;
      readonly summary: string;
    }>
  > {
    return this.post(sessionId, 'daily-kit', kitId ? { simDay, kitId } : { simDay }, creds);
  }

  async registerCatch(
    sessionId: string,
    fish: KeepnetFish,
    creds: EconomyAuthCredentials,
  ): Promise<EconomyApiResponse<{ readonly fish: KeepnetFish }>> {
    return this.post(
      sessionId,
      'catch',
      {
        fishId: fish.id,
        speciesId: fish.speciesId,
        weightKg: fish.weightKg,
        lengthCm: fish.lengthCm,
        caughtDay: fish.caughtDay,
        caughtWaterbodyId: fish.caughtWaterbodyId,
        trackedFishId: fish.trackedFishId ?? null,
        nickname: fish.nickname ?? null,
      },
      creds,
    );
  }
}
