/**
 * Camping & Home Cabin Modal:
 * Eat food, cook Ukha on campfire / stove, sleep (tent max 75% vs cabin 100%),
 * buy cabin upgrades, and view the 12-hour Barometer Weather Forecast.
 */
import {
  buyCabinUpgrade,
  computeHoursUntil,
  cookFish,
  eatFood,
  getNeedsDebuffs,
  sleep,
} from '../core/camping';
import { hasPermanentItem } from '../core/inventory';
import { createRng } from '../core/rng';
import type { GameCatalogs, GameState } from '../core/types';
import { forecastWeather, getWeatherEmoji, getWeatherLabelRu } from '../core/weather';
import { formatSimClock } from '../core/worldMap';

export function openCampingCabinModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, onChange, onClose } = params;
  const isAtCabin = state.player.currentNodeId === 'home_cabin';
  let statusMsg = '';
  let rngTick = 1;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = isAtCabin
    ? '🏡 Мой домик (ул. Набережная — База)'
    : '⛺ Кемпинг на берегу (Костёр, палатка, отдых)';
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
    const debuffs = getNeedsDebuffs(state.player.hunger, state.player.energy);

    // Needs & Clock summary
    const summary = document.createElement('div');
    summary.className = 'af-row';
    summary.innerHTML = `
      <span class="af-pill">📅 День ${state.player.simDay} · <b>${formatSimClock(state.player.simHour)}</b></span>
      <span class="af-pill">${getWeatherEmoji(state.weather.condition)} ${getWeatherLabelRu(state.weather.condition)} · ${state.weather.pressureMmHg.toFixed(1)} мм</span>
      <span class="af-pill">🍲 Сытость: <b>${Math.round(state.player.hunger)}%</b></span>
      <span class="af-pill">⚡ Бодрость: <b>${Math.round(state.player.energy)}%</b></span>
      <span class="af-pill money">💰 ${state.player.money} м.</span>
    `;
    body.appendChild(summary);

    if (debuffs.moodLine) {
      const warn = document.createElement('div');
      warn.className = 'af-pill';
      warn.style.borderColor = '#ef4444';
      warn.style.color = '#fecaca';
      warn.textContent = `⚠ ${debuffs.moodLine}`;
      body.appendChild(warn);
    }

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.borderColor = '#22c55e';
      note.style.color = '#bbf7d0';
      note.textContent = statusMsg;
      body.appendChild(note);
    }

    const grid = document.createElement('div');
    grid.className = 'af-grid-2';

    // Card 1: Food & Cooking
    const foodCard = document.createElement('div');
    foodCard.className = 'af-card';
    foodCard.innerHTML = '<h4>🍲 Еда и готовка ухи</h4>';

    const foodItems = state.inventory.filter((i) => i.category === 'food' && i.storedIn === 'backpack' && i.quantity > 0);
    if (foodItems.length === 0) {
      const empty = document.createElement('div');
      empty.style.color = '#93a7ba';
      empty.style.fontSize = '12px';
      empty.textContent = 'Еды в рюкзаке нет — купите в магазине или сварите уху из садка.';
      foodCard.appendChild(empty);
    } else {
      for (const item of foodItems) {
        const def = catalogs.shop.campingAndFood.find((f) => f.id === item.itemId);
        const btn = document.createElement('button');
        btn.className = 'af-btn';
        btn.textContent = `Съесть: ${def?.name ?? item.itemId} (×${item.quantity})`;
        btn.onclick = () => {
          const res = eatFood(state, item.itemId, catalogs.shop);
          statusMsg = res.ok ? res.message : 'Не удалось перекусить.';
          onChange();
          render();
        };
        foodCard.appendChild(btn);
      }
    }

    const hasKettle = hasPermanentItem(state, 'camp_kettle');
    const hasStove = Boolean(state.cabinUpgrades['cabin_stove']);
    const cookBtn = document.createElement('button');
    cookBtn.className = 'af-btn amber';
    cookBtn.disabled = isAtCabin ? !hasStove : !hasKettle;
    cookBtn.textContent = isAtCabin
      ? hasStove
        ? '🍳 Приготовить на печи (из ≥0.4 кг рыбы)'
        : 'Нужно улучшение «Печь и сковорода»'
      : hasKettle
        ? '🔥 Сварить уху на костре (из ≥0.4 кг рыбы)'
        : 'Нужен «Котелок и спички» из магазина';
    cookBtn.onclick = () => {
      const res = cookFish(state, isAtCabin ? 'cabin' : 'camp', catalogs.shop);
      statusMsg = res.ok
        ? res.message
        : res.reason === 'NOT_ENOUGH_FISH'
          ? 'В садке нужно минимум 0.4 кг рыбы!'
          : 'Не хватает оборудования для готовки.';
      onChange();
      render();
    };
    foodCard.appendChild(cookBtn);
    grid.appendChild(foodCard);

    // Card 2: Sleep & Time Skip
    const sleepCard = document.createElement('div');
    sleepCard.className = 'af-card';
    const hasTent = hasPermanentItem(state, 'camp_tent_basic');
    const mode: 'cabin' | 'tent' = isAtCabin ? 'cabin' : 'tent';
    sleepCard.innerHTML = `<h4>🌙 ${isAtCabin ? 'Сон в кровати (до 100%)' : 'Сон в палатке (до 75%)'}</h4>`;

    if (!isAtCabin && !hasTent) {
      const p = document.createElement('div');
      p.style.fontSize = '12px';
      p.style.color = '#93a7ba';
      p.textContent = 'Чтобы спать на берегу, купите «Палатку брезентовую» в магазине «У Михалыча» (или перейдите в домик).';
      sleepCard.appendChild(p);
    } else {
      const row = document.createElement('div');
      row.className = 'af-row';
      const opts = [
        { label: '+2 ч', hours: 2 },
        { label: '+4 ч', hours: 4 },
        { label: '+6 ч', hours: 6 },
        { label: '+8 ч', hours: 8 },
        { label: 'До рассвета 04:30', hours: computeHoursUntil(state.player.simHour, 4.5) },
        { label: 'До заката 19:30', hours: computeHoursUntil(state.player.simHour, 19.5) },
      ];
      for (const o of opts) {
        const btn = document.createElement('button');
        btn.className = 'af-btn';
        btn.textContent = o.label;
        btn.onclick = () => {
          const res = sleep(
            state,
            o.hours,
            mode,
            catalogs,
            createRng(state.seed + state.player.simDay * 31 + rngTick++),
          );
          statusMsg = res.ok ? res.message : 'Не удалось заснуть.';
          onChange();
          render();
        };
        row.appendChild(btn);
      }
      sleepCard.appendChild(row);
    }
    grid.appendChild(sleepCard);
    body.appendChild(grid);

    // Cabin upgrades (always visible when at cabin)
    if (isAtCabin) {
      const upgCard = document.createElement('div');
      upgCard.className = 'af-card';
      upgCard.innerHTML = '<h4>🔨 Улучшения личного домика</h4>';
      const upgGrid = document.createElement('div');
      upgGrid.className = 'af-grid-3';
      for (const u of catalogs.shop.cabinUpgrades) {
        const owned = Boolean(state.cabinUpgrades[u.id]);
        const c = document.createElement('div');
        c.className = 'af-card';
        c.innerHTML = `<h4 style="color:#fef3c7">${u.name}</h4><div style="font-size:11px;color:#93a7ba;flex:1">${u.effect}</div>`;
        const b = document.createElement('button');
        b.className = owned ? 'af-btn' : 'af-btn primary';
        b.disabled = owned || state.player.money < u.price;
        b.textContent = owned ? '✓ Построено' : `Купить · ${u.price} м.`;
        b.onclick = () => {
          const res = buyCabinUpgrade(state, u.id, catalogs.shop);
          statusMsg = res.ok ? `Построено: ${res.name}!` : 'Недостаточно монет.';
          onChange();
          render();
        };
        c.appendChild(b);
        upgGrid.appendChild(c);
      }
      upgCard.appendChild(upgGrid);
      body.appendChild(upgCard);
    }

    // 12-hour Barometer Forecast (unlocked by cabin_barometer)
    if (state.cabinUpgrades['cabin_barometer']) {
      const fCard = document.createElement('div');
      fCard.className = 'af-card';
      fCard.innerHTML = '<h4>🌡️ Домашний барометр — прогноз на 12 часов</h4>';
      const pts = forecastWeather(state.weather, 12, state.player.simHour, state.seed + state.player.simDay * 7);
      const row = document.createElement('div');
      row.className = 'af-row';
      row.style.overflowX = 'auto';
      for (const p of pts) {
        const box = document.createElement('div');
        box.style.background = '#070d12';
        box.style.border = '1px solid #2e4256';
        box.style.borderRadius = '6px';
        box.style.padding = '5px 7px';
        box.style.minWidth = '72px';
        box.style.textAlign = 'center';
        box.style.fontSize = '11px';
        box.innerHTML = `
          <div style="color:#93a7ba">${formatSimClock(p.simHour)}</div>
          <div style="font-size:16px">${getWeatherEmoji(p.condition)}</div>
          <div><b>${p.pressureMmHg.toFixed(0)}</b> мм</div>
          <div style="color:#7dd3fc">${p.windSpeedMps.toFixed(1)} м/с</div>
        `;
        row.appendChild(box);
      }
      fCard.appendChild(row);
      body.appendChild(fCard);
    }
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
