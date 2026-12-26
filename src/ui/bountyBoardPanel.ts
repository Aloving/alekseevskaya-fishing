/**
 * Hunter's Cabin Weekly Bounty Board ("Доска объявлений недели").
 * Renders the 5 rotating weekly fish contracts with limits, +20% completion bonuses,
 * and one-click delivery of eligible fresh fish directly from the player's keepnet.
 */
import {
  getBountyDeliveredCount,
  getGameWeekIndex,
  getWeekDayRange,
  getWeeklyBounties,
} from '../core/bounties';
import type { GameCatalogs, GameState, KeepnetFish } from '../core/types';
import { enqueueAssetPreload, hydrateArtFrames } from '../renderer/assetPreloader';
import type { EconomyPort } from '../session/economyPort';
import { formatEconomyErrorRu } from '../session/economyService';
import { renderFishVisual } from './fishArt';

function formatWeightRu(kg: number): string {
  return kg < 1 ? `${Math.round(kg * 1000)} г` : `${kg.toFixed(2)} кг`;
}

export function buildWeeklyBountyBoard(params: {
  readonly state: GameState;
  readonly catalogs: GameCatalogs;
  readonly economy: EconomyPort;
  readonly canDeliver: boolean;
  readonly busy: boolean;
  readonly setBusy: (v: boolean) => void;
  readonly onStatus: (msg: string) => void;
  readonly onChange: () => void;
  readonly onRedraw: () => void;
}): HTMLElement {
  const { state, catalogs, economy, canDeliver, busy, setBusy, onStatus, onChange, onRedraw } = params;
  const weekIndex = getGameWeekIndex(state.player.simDay);
  const range = getWeekDayRange(weekIndex);
  const orders = getWeeklyBounties(state.player.simDay);

  enqueueAssetPreload(
    orders.map((o) => catalogs.speciesMap[o.speciesId]?.image),
    { priority: 'high' },
  );

  const card = document.createElement('div');
  card.className = 'rr-panel';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <h4 style="margin:0;">📋 Доска объявлений — Неделя ${weekIndex} (Дни ${range.startDay}–${range.endDay})</h4>
      <span style="font-size:11px;color:#d9f99d;">Свежая рыба по заказам · премия +20% за закрытие</span>
    </div>
    <div style="font-size:11px;color:#ecfccb;opacity:0.9;">
      ${canDeliver
        ? 'Сдавайте подходящие трофеи и зачётную рыбу прямо здесь. Всю остальную и копчёную рыбу выгодно продавать в окне «Садок и копчение».'
        : 'Вы на водоёме — здесь показаны заказы недели. Для сдачи рыбы вернитесь на базу в Дом охотника.'}
    </div>
  `;

  const list = document.createElement('div');
  list.className = 'rr-bounty-grid';

  for (const order of orders) {
    const sp = catalogs.speciesMap[order.speciesId];
    const delivered = getBountyDeliveredCount(state.bountyProgress, order.weekIndex, order.id);
    const remaining = Math.max(0, order.maxCount - delivered);
    const done = remaining <= 0;

    // Fresh fish in keepnet matching this order (smallest eligible first so player keeps PBs unless needed)
    const matchingFish: KeepnetFish[] = state.keepnet
      .filter((f) => !f.smoked && f.speciesId === order.speciesId && f.weightKg + 1e-6 >= order.minWeightKg)
      .sort((a, b) => a.weightKg - b.weightKg);

    const item = document.createElement('div');
    item.className = done ? 'rr-bounty-card is-done' : 'rr-bounty-card';
    const previewHtml = renderFishVisual(sp, order.speciesId, 86);

    item.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <span style="font-size:10px;font-weight:800;text-transform:uppercase;color:#fde047;background:rgba(0,0,0,0.35);padding:1px 6px;border-radius:99px;">${order.tierLabel}</span>
        <span style="font-size:11px;font-weight:800;color:${done ? '#86efac' : '#fef9c3'};">${done ? '✓ Закрыто' : `${delivered} / ${order.maxCount} шт`}</span>
      </div>
      <div class="rr-bounty-hero">
        <div class="rr-bounty-thumb">${previewHtml}</div>
        <div class="rr-bounty-heading">
          <div class="rr-bounty-species">${sp?.name ?? order.speciesId}</div>
          <div class="rr-bounty-weight">≥ ${formatWeightRu(order.minWeightKg)}</div>
        </div>
      </div>
      <div style="font-size:11px;color:#e7e5e4;line-height:1.3;">${order.customerNote}</div>
      <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-top:auto;padding-top:3px;border-top:1px dashed rgba(255,255,255,0.16);">
        <span style="color:#bbf7d0;">Оплата: <b>${order.rewardPerFish} ₽/шт</b></span>
        <span style="color:#fde047;" title="Бонус за полное выполнение лимита">Бонус: +${order.completionBonus} ₽</span>
      </div>
    `;

    if (!done) {
      const btn = document.createElement('button');
      btn.className = matchingFish.length > 0 && canDeliver ? 'rr-green-btn' : 'af-wood-btn';
      btn.style.cssText = 'font-size:11.5px;padding:4px 8px;margin-top:2px;';
      const nextFish = matchingFish[0];
      btn.disabled = busy || !canDeliver || !nextFish;
      if (!canDeliver) {
        btn.textContent = matchingFish.length > 0
          ? `В садке подходит: ${matchingFish.length} шт (сдать на базе)`
          : 'Подходящей рыбы нет';
      } else if (nextFish) {
        btn.textContent = `Сдать ${formatWeightRu(nextFish.weightKg)} (+${order.rewardPerFish} ₽) · есть ${matchingFish.length}`;
        btn.onclick = async () => {
          if (busy) return;
          setBusy(true);
          onRedraw();
          const res = await economy.fulfillBounty(state, nextFish.id, order.id);
          setBusy(false);
          if (res.ok) {
            onStatus(
              res.completed
                ? `🎉 Заказ «${sp?.name ?? order.speciesId}» закрыт! Получено +${res.earned} ₽ (вкл. премию +${res.bonus} ₽)!`
                : `📋 Сдано по объявлению: ${sp?.name ?? order.speciesId} ${formatWeightRu(nextFish.weightKg)} → +${res.earned} ₽!`,
            );
          } else {
            onStatus(formatEconomyErrorRu(res.reason));
          }
          onChange();
          onRedraw();
        };
      } else {
        btn.textContent = 'Нет свежей рыбы нужного веса';
      }
      item.appendChild(btn);
    }

    list.appendChild(item);
  }

  card.appendChild(list);
  hydrateArtFrames(card);
  return card;
}
