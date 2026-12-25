/**
 * Russian Fishing 1.6 Classic Keepnet / Trophies Modal (ref: lendex.ru/_si/0/31455781.png):
 * Olive-green frame, large top fish showcase photo, classic white scrollable listbox
 * with blue selection highlight, total catch weight, Release / Live Bait / Smoke / Sell,
 * and iconic green "Выход ▸" button.
 */
import { findMatchingBountyForFish } from '../core/bounties';
import { checkLiveBaitEligibility, evaluateKeepnetFishPrice, getFishSellPrice, releaseKeepnetFish } from '../core/inventory';
import { createRng } from '../core/rng';
import type { GameCatalogs, GameState, KeepnetFish } from '../core/types';
import type { EconomyPort } from '../session/economyPort';
import { formatEconomyErrorRu } from '../session/economyService';
import { renderFishVisual } from './fishArt';

export function openKeepnetModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  economy: EconomyPort;
  onChange: () => void;
  onReleaseFish?: (fish: KeepnetFish) => void;
  onOpenLeaderboard?: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, economy, onChange, onClose } = params;
  let statusMsg = '';
  let rngTick = 1;
  let busy = false;
  let selectedFishId: number | null = state.keepnet.length > 0 ? state.keepnet[state.keepnet.length - 1]!.id : null;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal rr-modal';
  modal.style.width = 'min(760px, 100%)';
  modal.style.height = 'min(560px, 100%)';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = '🐟 Садок, копчение и продажа';
  const headExit = document.createElement('button');
  headExit.className = 'rr-green-btn';
  headExit.textContent = 'Выход ▸';
  const headActions = document.createElement('div');
  headActions.className = 'af-row';
  if (params.onOpenLeaderboard) {
    const lbBtn = document.createElement('button');
    lbBtn.className = 'af-wood-btn';
    lbBtn.textContent = '🏆 Рекорды';
    lbBtn.onclick = () => { backdrop.remove(); params.onOpenLeaderboard?.(); };
    headActions.appendChild(lbBtn);
  }
  headActions.appendChild(headExit);
  header.append(title, headActions);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function render(): void {
    body.innerHTML = '';
    const reversed = [...state.keepnet].reverse();
    if (reversed.length > 0 && !reversed.some((f) => f.id === selectedFishId)) {
      selectedFishId = reversed[0]!.id;
    } else if (reversed.length === 0) {
      selectedFishId = null;
    }
    const selFish = reversed.find((f) => f.id === selectedFishId) ?? null;
    const selSp = selFish ? catalogs.speciesMap[selFish.speciesId] : undefined;
    const selLiveElig = selFish ? checkLiveBaitEligibility(selFish, selSp) : null;

    // Top white/studio fish showcase (exact RR 1.6 keepnet top window)
    const showcase = document.createElement('div');
    showcase.className = 'rr-showcase';
    showcase.style.height = '188px';
    if (selFish) {
      showcase.innerHTML = renderFishVisual(selSp, selFish.speciesId, 280);
    } else {
      showcase.innerHTML =
        '<div style="color:#475569;font-weight:700;font-size:13px;">Садок пока пуст — забросьте удочку на водоёме!</div>';
    }
    body.appendChild(showcase);

    // Selected fish headline
    const headline = document.createElement('div');
    headline.style.cssText =
      'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;';
    if (selFish) {
      const val = evaluateKeepnetFishPrice(selFish, selSp);
      const bounty = findMatchingBountyForFish(selFish, state.player.simDay, state.bountyProgress);
      const badges = [
        val.grade === 'trophy' ? '<span class="af-tag trophy">ТРОФЕЙ</span>' : val.grade === 'keeper' ? '<span class="af-tag" style="background:#15803d;color:#fef9c3;">ЗАЧЁТ</span>' : '',
        bounty ? `<span class="af-tag" style="background:#b45309;color:#fef9c3;">📋 ЗАКАЗ ${bounty.rewardPerFish}₽</span>` : '',
        selFish.smoked ? '<span class="af-tag smoked">КОПЧЁНАЯ +35%</span>' : '',
        selLiveElig?.ok ? '<span class="af-tag">ЖИВЕЦ</span>' : '',
      ].filter(Boolean).join(' ');
      headline.innerHTML = `<div style="font-size:15px;font-weight:900;color:#111a08;text-shadow:0 1px 0 rgba(255,255,255,0.35);">${selSp?.name ?? selFish.speciesId} ${selFish.weightKg.toFixed(3)} кг <span style="font-size:12px;font-weight:700;color:#253512;">(${selFish.lengthCm.toFixed(1)} см · ~${val.finalPrice} ₽)</span> ${selFish.nickname ? `<span style="font-size:12px;color:#fef9c3;">«${selFish.nickname}»</span>` : ''} ${badges}</div>`;
    } else {
      headline.innerHTML = '<div style="font-size:13px;font-weight:800;color:#1e2b0d;">Нет выбранной рыбы</div>';
    }
    body.appendChild(headline);

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.cssText = 'border-color:#fde047;background:rgba(36,48,20,0.9);color:#fef9c3;';
      note.textContent = statusMsg;
      body.appendChild(note);
    }

    // Bottom split: Left classic white listbox | Right stats + action buttons
    const split = document.createElement('div');
    split.className = 'rr-keepnet-split';

    const listbox = document.createElement('div');
    listbox.className = 'rr-listbox';
    listbox.style.minHeight = '160px';
    for (const fish of reversed) {
      const sp = catalogs.speciesMap[fish.speciesId];
      const row = document.createElement('div');
      row.className = fish.id === selectedFishId ? 'rr-list-item selected' : 'rr-list-item';
      const star = fish.isTrophy ? '★ ' : '';
      const smk = fish.smoked ? ' 🔥' : '';
      const bnt = findMatchingBountyForFish(fish, state.player.simDay, state.bountyProgress) ? ' 📋' : '';
      row.innerHTML = `<span>${star}${sp?.name ?? fish.speciesId}${smk}${bnt}</span><span>${fish.weightKg.toFixed(3)} кг</span>`;
      row.onclick = () => { selectedFishId = fish.id; render(); };
      listbox.appendChild(row);
    }
    if (reversed.length === 0) {
      listbox.innerHTML = '<div style="padding:10px;color:#64748b;font-weight:700;font-size:13px;">Список пуст</div>';
    }

    const rightCol = document.createElement('div');
    rightCol.style.cssText = 'display:flex;flex-direction:column;justify-content:space-between;gap:8px;';

    const totalKg = state.keepnet.reduce((acc, f) => acc + f.weightKg, 0);
    const nonBountyFish = state.keepnet.filter((f) => !findMatchingBountyForFish(f, state.player.simDay, state.bountyProgress));
    const nonBountyVal = nonBountyFish.reduce((acc, f) => acc + getFishSellPrice(f, catalogs), 0);
    const bountyCount = state.keepnet.length - nonBountyFish.length;
    const totalVal = state.keepnet.reduce((acc, f) => acc + getFishSellPrice(f, catalogs), 0);

    const statsPanel = document.createElement('div');
    statsPanel.className = 'rr-panel';
    statsPanel.innerHTML = `
      <div style="display:flex;justify-content:space-between;font-size:13px;">
        <span>Общий вес улова:</span><b style="color:#fef08a;">${totalKg.toFixed(3)} кг</b>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:13px;">
        <span>Рыб в садке:</span><b>${state.keepnet.length} шт · ~${totalVal} ₽</b>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:13px;">
        <span>Личный рекорд:</span><b>${state.player.personalBestWeightKg.toFixed(3)} кг</b>
      </div>
    `;

    const actRow = document.createElement('div');
    actRow.className = 'af-row';
    const canSmoke = Boolean(state.cabinUpgrades['cabin_smoker']);

    if (selFish) {
      const relBtn = document.createElement('button');
      relBtn.className = 'af-wood-btn';
      relBtn.disabled = busy;
      relBtn.textContent = 'Выпустить';
      relBtn.onclick = async () => {
        if (busy) return;
        busy = true;
        render();
        const srv = await economy.releaseFish(state, selFish.id);
        busy = false;
        if (srv.ok) {
          releaseKeepnetFish(state, selFish.id, catalogs, createRng(state.seed + selFish.id + rngTick++));
          params.onReleaseFish?.(selFish);
          statusMsg = 'Рыба выпущена в водоём и запомнилась в экосистеме!';
        } else {
          statusMsg = formatEconomyErrorRu(srv.reason);
        }
        onChange();
        render();
      };
      actRow.appendChild(relBtn);

      if (selSp?.canBeLiveBait && !selFish.smoked && selLiveElig) {
        const lbBtn = document.createElement('button');
        lbBtn.className = 'af-wood-btn';
        const maxG = Math.round((selLiveElig.maxWeightKg ?? 0.1) * 1000);
        lbBtn.disabled = busy || !selLiveElig.ok;
        lbBtn.textContent = selLiveElig.ok ? 'На живца' : `На живца (≤${maxG} г)`;
        lbBtn.title = selLiveElig.ok
          ? `Сделать живца (подходят мелкие экземпляры до ${maxG} г)`
          : `Слишком крупная для живца: подходят экземпляры до ${maxG} г`;
        lbBtn.onclick = async () => {
          if (busy || !selLiveElig.ok) return;
          busy = true;
          render();
          const res = await economy.convertToLiveBait(state, selFish.id);
          busy = false;
          statusMsg = res.ok ? `Подготовлен живец: ${res.baitName}` : formatEconomyErrorRu(res.reason);
          onChange();
          render();
        };
        actRow.appendChild(lbBtn);
      }

      if (canSmoke && !selFish.smoked) {
        const smBtn = document.createElement('button');
        smBtn.className = 'af-wood-btn';
        smBtn.disabled = busy;
        smBtn.textContent = 'Закоптить (+35%)';
        smBtn.onclick = async () => {
          if (busy) return;
          busy = true;
          render();
          const res = await economy.smokeFish(state, selFish.id);
          busy = false;
          statusMsg = res.ok ? 'Рыба закопчена во дворе (+35% к цене)!' : formatEconomyErrorRu(res.reason);
          onChange();
          render();
        };
        actRow.appendChild(smBtn);
      }

      const sellBtn = document.createElement('button');
      sellBtn.className = 'rr-green-btn';
      sellBtn.disabled = busy;
      sellBtn.textContent = `Продать (${getFishSellPrice(selFish, catalogs)} ₽)`;
      sellBtn.onclick = async () => {
        if (busy) return;
        busy = true;
        render();
        const res = await economy.sellFish(state, selFish.id);
        busy = false;
        statusMsg = res.ok ? `Продано за +${res.earned} ₽.` : formatEconomyErrorRu(res.reason);
        onChange();
        render();
      };
      actRow.appendChild(sellBtn);
    }

    const footerRow = document.createElement('div');
    footerRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px 12px;';
    const sellAllBtn = document.createElement('button');
    sellAllBtn.className = 'af-wood-btn';
    sellAllBtn.disabled = busy || nonBountyFish.length === 0;
    sellAllBtn.textContent = bountyCount > 0
      ? `Продать обычную (${nonBountyVal} ₽, 📋${bountyCount} сохр.)`
      : `Продать всё (${totalVal} ₽)`;
    sellAllBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      render();
      const res = await economy.sellAllFish(state, { skipBountyMatches: true });
      busy = false;
      statusMsg = res.ok
        ? `Продано ${res.count} шт (+${res.earned} ₽)${res.skippedBountyCount > 0 ? `. Сохранено для Доски объявлений: ${res.skippedBountyCount} шт!` : '!'}`
        : formatEconomyErrorRu(res.reason);
      onChange();
      render();
    };
    const exitBtn = document.createElement('button');
    exitBtn.className = 'rr-green-btn';
    exitBtn.textContent = 'Выход ▸';
    exitBtn.onclick = close;
    footerRow.append(sellAllBtn, exitBtn);

    rightCol.append(statsPanel, actRow, footerRow);
    split.append(listbox, rightCol);
    body.appendChild(split);
  }

  function close(): void {
    backdrop.remove();
    onClose();
  }

  headExit.onclick = close;
  backdrop.onclick = (e) => { if (e.target === backdrop) close(); };

  render();
  return () => backdrop.remove();
}
