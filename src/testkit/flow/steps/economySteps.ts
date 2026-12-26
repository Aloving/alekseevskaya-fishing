/**
 * Economy steps (shop, starter kit, cabin upgrades, keepnet ops) for flow chains.
 */
import type { DailyStarterKitId, ItemCategory, KeepnetFish } from '../../../core/types';
import type { FlowContext } from '../flowContext';
import type { FlowStep } from '../flowRunner';

export type FishSelector = number | ((fish: KeepnetFish) => boolean);

function resolveFishId(ctx: FlowContext, selector: FishSelector): number {
  if (typeof selector === 'number') return selector;
  const match = ctx.ctrl.state.keepnet.find(selector);
  if (!match) throw new Error('keepnet selector matched no fish');
  return match.id;
}

function assertOutcome(
  op: string,
  res: { readonly ok: boolean; readonly reason?: string },
  expectReason?: string,
): void {
  if (expectReason) {
    if (res.ok) throw new Error(`${op}: expected failure "${expectReason}", but succeeded`);
    if (res.reason !== expectReason) {
      throw new Error(`${op}: expected reason "${expectReason}", got "${res.reason}"`);
    }
    return;
  }
  if (!res.ok) throw new Error(`${op} failed: ${res.reason}`);
}

export const economySteps = {
  buy(
    category: ItemCategory,
    itemId: string,
    times = 1,
    opts?: { readonly expectReason?: string },
  ): FlowStep {
    return {
      label: `купить ${category}:${itemId} ×${times}`,
      run: async (ctx) => {
        for (let i = 0; i < times; i++) {
          const res = await ctx.economy.buyShopItem(ctx.ctrl.state, category, itemId);
          assertOutcome(`buy(${category}:${itemId})`, res, opts?.expectReason);
        }
      },
    };
  },

  claimKit(kitId?: DailyStarterKitId, opts?: { readonly expectReason?: string }): FlowStep {
    return {
      label: `получить стартовый набор (${kitId ?? 'default'})`,
      run: async (ctx) => {
        const res = await ctx.economy.claimDailyKit(ctx.ctrl.state, kitId);
        assertOutcome(`claimKit(${kitId ?? 'default'})`, res, opts?.expectReason);
      },
    };
  },

  buyCabinUpgrade(upgradeId: string, opts?: { readonly expectReason?: string }): FlowStep {
    return {
      label: `купить улучшение дома: ${upgradeId}`,
      run: async (ctx) => {
        const res = await ctx.economy.buyCabinUpgrade(ctx.ctrl.state, upgradeId);
        assertOutcome(`buyCabinUpgrade(${upgradeId})`, res, opts?.expectReason);
      },
    };
  },

  sellAll(opts?: { readonly skipBountyMatches?: boolean }): FlowStep {
    return {
      label: 'продать всю рыбу из садка',
      run: async (ctx) => {
        const res = await ctx.economy.sellAllFish(ctx.ctrl.state, opts);
        assertOutcome('sellAll', res);
      },
    };
  },

  sellFish(selector: FishSelector, opts?: { readonly expectReason?: string }): FlowStep {
    return {
      label: 'продать выбранную рыбу',
      run: async (ctx) => {
        const fishId = resolveFishId(ctx, selector);
        const res = await ctx.economy.sellFish(ctx.ctrl.state, fishId);
        assertOutcome(`sellFish(${fishId})`, res, opts?.expectReason);
      },
    };
  },

  smokeFish(selector: FishSelector, opts?: { readonly expectReason?: string }): FlowStep {
    return {
      label: 'закоптить рыбу',
      run: async (ctx) => {
        const fishId = resolveFishId(ctx, selector);
        const res = await ctx.economy.smokeFish(ctx.ctrl.state, fishId);
        assertOutcome(`smokeFish(${fishId})`, res, opts?.expectReason);
      },
    };
  },

  convertToLiveBait(selector: FishSelector, opts?: { readonly expectReason?: string }): FlowStep {
    return {
      label: 'сделать живца из рыбы',
      run: async (ctx) => {
        const fishId = resolveFishId(ctx, selector);
        const res = await ctx.economy.convertToLiveBait(ctx.ctrl.state, fishId);
        assertOutcome(`convertToLiveBait(${fishId})`, res, opts?.expectReason);
      },
    };
  },

  releaseFish(selector: FishSelector, opts?: { readonly expectReason?: string }): FlowStep {
    return {
      label: 'отпустить рыбу',
      run: async (ctx) => {
        const fishId = resolveFishId(ctx, selector);
        const res = await ctx.economy.releaseFish(ctx.ctrl.state, fishId);
        assertOutcome(`releaseFish(${fishId})`, res, opts?.expectReason);
      },
    };
  },

  fulfillBounty(
    selector: FishSelector,
    orderId: string,
    opts?: { readonly expectReason?: string },
  ): FlowStep {
    return {
      label: `сдать рыбу по заказу ${orderId}`,
      run: async (ctx) => {
        const fishId = resolveFishId(ctx, selector);
        const res = await ctx.economy.fulfillBounty(ctx.ctrl.state, fishId, orderId);
        assertOutcome(`fulfillBounty(${orderId})`, res, opts?.expectReason);
      },
    };
  },
};
