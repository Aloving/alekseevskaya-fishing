/**
 * Iconic Russian Fishing 1.6 Catch / Trophy Card Popup!
 * Displays species illustration, weight, length, ЗАЧЁТ / ТРОФЕЙ stamp, value,
 * recovered embeddedGear, and Keep / Release / Live Bait actions.
 */
import { checkLiveBaitEligibility, getFishSellPrice, releaseKeepnetFish } from '../core/inventory';
import { createRng } from '../core/rng';
import type { GameCatalogs, GameState, KeepnetFish } from '../core/types';
import type { EconomyPort } from '../session/economyPort';
import { formatEconomyErrorRu } from '../session/economyService';
import { hydrateArtFrames } from '../renderer/assetPreloader';
import { renderFishVisual } from './fishArt';

export function openCatchPopupModal(params: {
  root: HTMLElement;
  fish: KeepnetFish;
  recoveredGear?: readonly string[];
  state: GameState;
  catalogs: GameCatalogs;
  economy: EconomyPort;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, fish, recoveredGear, state, catalogs, economy, onChange, onClose } = params;
  const sp = catalogs.speciesMap[fish.speciesId];
  const price = getFishSellPrice(fish, catalogs);
  const isKeepable = fish.weightKg >= (sp?.minWeightKg ?? 0) * 1.35;
  const lbElig = checkLiveBaitEligibility(fish, sp);
  const weightLabel = fish.weightKg < 1 ? `${Math.round(fish.weightKg * 1000)} г` : `${fish.weightKg.toFixed(2)} кг`;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';

  const card = document.createElement('div');
  card.className = 'af-modal';
  card.style.cssText =
    'width:min(440px,92vw);border:3px solid #7c5228;background:linear-gradient(180deg,#2b2016,#19130d);';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.style.background = 'linear-gradient(180deg,#5b7436,#3f5224)';
  header.innerHTML = `
    <h3 style="color:#fef9c3;">${fish.isTrophy ? '🏆 ТРОФЕЙНЫЙ УЛОВ!' : '🎣 Поймана рыба!'}</h3>
    <span class="af-tag ${fish.isTrophy ? 'trophy' : ''}">${fish.isTrophy ? 'ТРОФЕЙ' : isKeepable ? 'ЗАЧЁТ' : 'МЕЛОЧЬ'}</span>
  `;

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  body.style.alignItems = 'center';
  body.style.textAlign = 'center';

  const artBox = document.createElement('div');
  artBox.style.cssText = sp?.image
    ? 'width:100%;border-radius:8px;overflow:hidden;background:#bac6d4;border:2px solid #8a5e32;'
    : 'width:100%;padding:14px;border-radius:8px;background:radial-gradient(circle,#e2e8f0,#94a3b8);border:2px solid #8a5e32;';
  artBox.innerHTML = renderFishVisual(sp, fish.speciesId, 240);
  hydrateArtFrames(artBox);

  const info = document.createElement('div');
  info.innerHTML = `
    <div style="font-size:20px;font-weight:900;color:#fef3c7;">${sp?.name ?? fish.speciesId}</div>
    ${fish.nickname ? `<div style="font-size:12px;color:#fde68a;">«${fish.nickname}»</div>` : ''}
    <div style="margin-top:6px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
      <span class="af-pill">Вес: <b>${weightLabel}</b></span>
      <span class="af-pill">Длина: <b>${fish.lengthCm.toFixed(1)} см</b></span>
      <span class="af-pill money">Цена: <b>~${price} ₽</b></span>
    </div>
  `;

  body.append(artBox, info);

  if (recoveredGear && recoveredGear.length > 0) {
    const rec = document.createElement('div');
    rec.className = 'af-pill';
    rec.style.borderColor = '#f59e0b';
    rec.style.color = '#fde68a';
    rec.textContent = `В пасти найдена ваша старая снасть: ${recoveredGear.join(', ')}!`;
    body.appendChild(rec);
  }

  const actions = document.createElement('div');
  actions.className = 'af-row';
  actions.style.justifyContent = 'center';
  actions.style.marginTop = '6px';

  const keepBtn = document.createElement('button');
  keepBtn.className = 'af-wood-btn';
  keepBtn.style.padding = '7px 16px';
  keepBtn.textContent = '✓ В садок [Space]';
  keepBtn.onclick = () => {
    cleanup();
    onClose();
  };

  const relBtn = document.createElement('button');
  relBtn.className = 'af-btn';
  relBtn.textContent = 'Отпустить в водоём';
  relBtn.onclick = async () => {
    relBtn.disabled = true;
    await economy.releaseFish(state, fish.id);
    releaseKeepnetFish(state, fish.id, catalogs, createRng(state.seed + fish.id));
    state.eventFeed.unshift(`Вы отпустили ${sp?.name ?? fish.speciesId} (${fish.weightKg.toFixed(2)} кг) — рыба запомнилась в водоёме!`);
    onChange();
    cleanup();
    onClose();
  };

  actions.append(keepBtn, relBtn);

  if (sp?.canBeLiveBait) {
    const maxG = Math.round((lbElig.maxWeightKg ?? 0.1) * 1000);
    const lbBtn = document.createElement('button');
    lbBtn.className = lbElig.ok ? 'af-btn amber' : 'af-btn';
    lbBtn.disabled = !lbElig.ok;
    lbBtn.textContent = lbElig.ok ? 'На живца' : `На живца (≤${maxG} г)`;
    lbBtn.title = lbElig.ok
      ? `Сделать живца (подходят мелкие экземпляры до ${maxG} г)`
      : `Для живца подходят только мелкие экземпляры до ${maxG} г`;
    lbBtn.onclick = async () => {
      if (!lbElig.ok) return;
      lbBtn.disabled = true;
      const res = await economy.convertToLiveBait(state, fish.id);
      if (res.ok) state.eventFeed.unshift(`Подготовлен живец: ${res.baitName}.`);
      else state.eventFeed.unshift(formatEconomyErrorRu(res.reason));
      onChange();
      cleanup();
      onClose();
    };
    actions.appendChild(lbBtn);
  }

  body.appendChild(actions);
  card.append(header, body);
  backdrop.appendChild(card);
  root.appendChild(backdrop);

  function cleanup(): void {
    backdrop.remove();
  }

  backdrop.onclick = (e) => {
    if (e.target === backdrop) {
      cleanup();
      onClose();
    }
  };

  return cleanup;
}
