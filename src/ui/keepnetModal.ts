/**
 * Keepnet (Садок) Modal: view caught fish, release (promotes to tracked_fish!),
 * convert to live bait (canBeLiveBait species), smoke (in cabin with smoker), or sell.
 */
import { smokeKeepnetFish } from '../core/camping';
import {
  convertFishToLiveBait,
  getFishSellPrice,
  releaseKeepnetFish,
  sellKeepnetFish,
} from '../core/inventory';
import { createRng } from '../core/rng';
import type { GameCatalogs, GameState } from '../core/types';

export function openKeepnetModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, onChange, onClose } = params;
  let statusMsg = '';
  let rngTick = 1;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = '🐟 Садок (Улов, живец, отпускание и копчение)';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'af-btn';
  closeBtn.textContent = 'Закрыть [Esc]';
  header.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function render(): void {
    body.innerHTML = '';
    const totalKg = state.keepnet.reduce((acc, f) => acc + f.weightKg, 0);
    const totalVal = state.keepnet.reduce((acc, f) => acc + getFishSellPrice(f, catalogs), 0);

    const summary = document.createElement('div');
    summary.className = 'af-row';
    summary.innerHTML = `
      <span class="af-pill">Рыб в садке: <b>${state.keepnet.length} шт</b></span>
      <span class="af-pill">Общий вес: <b>${totalKg.toFixed(2)} кг</b></span>
      <span class="af-pill money">Оценка улова: <b>${totalVal} монет</b></span>
      <span class="af-pill">Рекорд: <b>${state.player.personalBestWeightKg.toFixed(2)} кг</b></span>
    `;
    body.appendChild(summary);

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.borderColor = '#38bdf8';
      note.textContent = statusMsg;
      body.appendChild(note);
    }

    if (state.keepnet.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'af-card';
      empty.textContent = 'Садок пока пуст. Забросьте удочку на водоёме!';
      body.appendChild(empty);
      return;
    }

    const canSmoke = Boolean(state.cabinUpgrades['cabin_smoker']);
    const table = document.createElement('table');
    table.className = 'af-table';
    table.innerHTML =
      '<thead><tr><th>Вид</th><th>Вес</th><th>Длина</th><th>Статус</th><th>Цена</th><th>Действия</th></tr></thead>';
    const tbody = document.createElement('tbody');

    for (const fish of [...state.keepnet].reverse()) {
      const sp = catalogs.speciesMap[fish.speciesId];
      const tr = document.createElement('tr');
      const badges = [
        fish.isTrophy ? '<span class="af-tag trophy">Трофей</span>' : '',
        fish.smoked ? '<span class="af-tag smoked">Копчёная +35%</span>' : '',
      ]
        .filter(Boolean)
        .join(' ');
      tr.innerHTML = `
        <td><b>${sp?.name ?? fish.speciesId}</b>${fish.nickname ? ` <small style="color:#93a7ba">«${fish.nickname}»</small>` : ''}</td>
        <td>${fish.weightKg.toFixed(2)} кг</td>
        <td>${fish.lengthCm.toFixed(1)} см</td>
        <td>${badges || 'Живая'}</td>
        <td>${getFishSellPrice(fish, catalogs)} м.</td>
      `;
      const td = document.createElement('td');
      const actions = document.createElement('div');
      actions.className = 'af-row';

      const relBtn = document.createElement('button');
      relBtn.className = 'af-btn';
      relBtn.textContent = 'Отпустить';
      relBtn.onclick = () => {
        const res = releaseKeepnetFish(
          state,
          fish.id,
          catalogs,
          createRng(state.seed + fish.id + rngTick++),
        );
        statusMsg = res.ok ? 'Рыба отпущена и теперь отслеживается в водоёме (tracked_fish)!' : 'Ошибка.';
        onChange();
        render();
      };
      actions.appendChild(relBtn);

      if (sp?.canBeLiveBait && !fish.smoked) {
        const lbBtn = document.createElement('button');
        lbBtn.className = 'af-btn';
        lbBtn.textContent = 'На живца';
        lbBtn.onclick = () => {
          const res = convertFishToLiveBait(state, fish.id, catalogs);
          statusMsg = res.ok ? `Подготовлен живец: ${res.baitName}` : 'Нельзя сделать живца.';
          onChange();
          render();
        };
        actions.appendChild(lbBtn);
      }

      if (canSmoke && !fish.smoked) {
        const smBtn = document.createElement('button');
        smBtn.className = 'af-btn amber';
        smBtn.textContent = 'Закоптить';
        smBtn.onclick = () => {
          const res = smokeKeepnetFish(state, fish.id);
          statusMsg = res.ok ? 'Рыба закопчена во дворе! Цена продажи выросла на +35%.' : 'Ошибка.';
          onChange();
          render();
        };
        actions.appendChild(smBtn);
      }

      const sellBtn = document.createElement('button');
      sellBtn.className = 'af-btn primary';
      sellBtn.textContent = 'Продать';
      sellBtn.onclick = () => {
        const res = sellKeepnetFish(state, fish.id, catalogs);
        statusMsg = res.ok ? `Продано за +${res.earned} монет.` : 'Ошибка.';
        onChange();
        render();
      };
      actions.appendChild(sellBtn);

      td.appendChild(actions);
      tr.appendChild(td);
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    body.appendChild(table);
  }

  closeBtn.onclick = () => {
    backdrop.remove();
    onClose();
  };
  backdrop.onclick = (e) => {
    if (e.target === backdrop) {
      backdrop.remove();
      onClose();
    }
  };

  render();
  return () => backdrop.remove();
}
