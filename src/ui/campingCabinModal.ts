/**
 * Russian Fishing 1.6 Classic Cabin & Camping Modal:
 * Warm olive-wood styling, Hunger + Thirst + Energy status, Eat/Drink provisions,
 * quick "Buy food/water" jump to shop, Cook Ukha, Sleep (tent 75% vs cabin 100%),
 * Cabin upgrades, and 12-hour Barometer Forecast.
 */
import {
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
import { hydrateArtFrames } from '../renderer/assetPreloader';
import type { EconomyPort } from '../session/economyPort';
import { formatEconomyErrorRu } from '../session/economyService';
import type { UpdatesSnapshot } from '../session/updatesClient';
import { buildWeeklyBountyBoard } from './bountyBoardPanel';
import { buildRumorBoardPanel } from './rumorBoardPanel';
import { buildCabinUpdatesCard } from './updatesModal';

export function openCampingCabinModal(params: {
  root: HTMLElement; state: GameState; catalogs: GameCatalogs; economy: EconomyPort;
  updatesSnapshot?: UpdatesSnapshot; onOpenUpdates?: () => void; onOpenShopFood?: () => void;
  onChange: () => void; onClose: () => void;
}): () => void {
  const { root, state, catalogs, economy, updatesSnapshot, onOpenUpdates, onOpenShopFood, onChange, onClose } = params;
  const isAtCabin = state.player.currentNodeId === 'home_cabin';
  let statusMsg = '';
  let rngTick = 1;
  let busy = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal rr-modal';
  modal.style.width = 'min(820px, 100%)';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = isAtCabin
    ? '🏡 Дом охотника (База)'
    : '⛺ Кемпинг на берегу (Костёр, палатка, отдых)';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'rr-green-btn';
  closeBtn.textContent = 'Выход ▸';
  header.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function render(): void {
    body.innerHTML = '';
    const debuffs = getNeedsDebuffs(state.player.hunger, state.player.energy, state.player.thirst);

    const summary = document.createElement('div');
    summary.className = 'af-row';
    summary.innerHTML = `
      <span class="af-pill">📅 День ${state.player.simDay} · <b>${formatSimClock(state.player.simHour)}</b></span>
      <span class="af-pill">${getWeatherEmoji(state.weather.condition)} ${getWeatherLabelRu(state.weather.condition)} · ${state.weather.pressureMmHg.toFixed(0)} мм</span>
      <span class="af-pill">🍖 Еда: <b>${Math.round(state.player.hunger)}%</b></span>
      <span class="af-pill">💧 Вода: <b>${Math.round(state.player.thirst)}%</b></span>
      <span class="af-pill">⚡ Бодр.: <b>${Math.round(state.player.energy)}%</b></span>
      <span class="af-pill money">👛 ${state.player.money} ₽</span>
    `;
    body.appendChild(summary);

    if (debuffs.moodLine) {
      const warn = document.createElement('div');
      warn.className = 'af-pill';
      warn.style.cssText = 'border-color:#fca5a5;background:rgba(127,29,29,0.8);color:#fee2e2;';
      warn.textContent = `⚠ ${debuffs.moodLine}`;
      body.appendChild(warn);
    }

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.cssText = 'border-color:#fde047;background:rgba(36,48,20,0.9);color:#fef9c3;';
      note.textContent = statusMsg;
      body.appendChild(note);
    }

    // Weekly Hunter's Cabin Bounty Board + Hunter's Cabin Updates Board
    if (isAtCabin && onOpenUpdates && updatesSnapshot) {
      body.appendChild(buildCabinUpdatesCard(updatesSnapshot, () => { backdrop.remove(); onOpenUpdates(); }));
    }
    body.appendChild(
      buildWeeklyBountyBoard({
        state, catalogs, economy, canDeliver: isAtCabin, busy,
        setBusy: (v) => { busy = v; }, onStatus: (msg) => { statusMsg = msg; },
        onChange, onRedraw: render,
      }),
    );
    hydrateArtFrames(body);
    const curNode = catalogs.region.nodes.find((n) => n.id === state.player.currentNodeId);
    body.appendChild(
      buildRumorBoardPanel({
        state, catalogs, currentWaterbodyId: curNode?.waterbodyId ?? null,
      }),
    );

    const grid = document.createElement('div');
    grid.className = 'af-grid-2';

    // Card 1: Food, Drinks & Cooking
    const foodCard = document.createElement('div');
    foodCard.className = 'rr-panel';
    foodCard.innerHTML = '<h4>🍖 Питание, вода и уха</h4>';

    const foodItems = state.inventory.filter(
      (i) => i.category === 'food' && i.storedIn === 'backpack' && i.quantity > 0,
    );
    if (foodItems.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:#ecfccb;font-size:12px;';
      empty.textContent = 'Еды и воды в рюкзаке нет — купите в магазине или сварите уху из садка.';
      foodCard.appendChild(empty);
    } else {
      for (const item of foodItems) {
        const def = catalogs.shop.campingAndFood.find((f) => f.id === item.itemId);
        const eff: string[] = [];
        if (def?.hungerRestore) eff.push(`+${def.hungerRestore} еда`);
        if (def?.thirstRestore) eff.push(`+${def.thirstRestore} вода`);
        if (def?.energyRestore) eff.push(`+${def.energyRestore} бодр`);
        const btn = document.createElement('button');
        btn.className = 'af-wood-btn';
        btn.textContent = `${def?.name ?? item.itemId} (×${item.quantity}) · ${eff.join(', ')}`;
        btn.onclick = () => {
          const res = eatFood(state, item.itemId, catalogs.shop);
          statusMsg = res.ok ? res.message : 'Не удалось перекусить.';
          onChange();
          render();
        };
        foodCard.appendChild(btn);
      }
    }

    if (onOpenShopFood) {
      const shopFoodBtn = document.createElement('button');
      shopFoodBtn.className = 'rr-green-btn';
      shopFoodBtn.textContent = '🛒 Купить еду и воду в магазине';
      shopFoodBtn.onclick = () => { backdrop.remove(); onOpenShopFood(); };
      foodCard.appendChild(shopFoodBtn);
    }

    const hasKettle = hasPermanentItem(state, 'camp_kettle');
    const hasStove = Boolean(state.cabinUpgrades['cabin_stove']);
    const cookBtn = document.createElement('button');
    cookBtn.className = 'af-wood-btn';
    cookBtn.disabled = isAtCabin ? !hasStove : !hasKettle;
    cookBtn.textContent = isAtCabin
      ? hasStove ? '🍳 Приготовить на печи (из ≥0.4 кг рыбы)' : 'Нужно улучшение «Печь и сковорода»'
      : hasKettle ? '🔥 Сварить уху на костре (из ≥0.4 кг рыбы)' : 'Нужен «Котелок и спички» из магазина';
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
    sleepCard.className = 'rr-panel';
    const hasTent = hasPermanentItem(state, 'camp_tent_basic');
    const mode: 'cabin' | 'tent' = isAtCabin ? 'cabin' : 'tent';
    sleepCard.innerHTML = `<h4>🌙 ${isAtCabin ? 'Сон в кровати (до 100%)' : 'Сон в палатке (до 75%)'}</h4>`;

    if (!isAtCabin && !hasTent) {
      const p = document.createElement('div');
      p.style.cssText = 'font-size:12px;color:#ecfccb;';
      p.textContent = 'Чтобы спать на берегу, купите «Палатку брезентовую» в магазине «Клёвый» (или перейдите в домик).';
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
        btn.className = 'af-wood-btn';
        btn.textContent = o.label;
        btn.onclick = () => {
          const res = sleep(state, o.hours, mode, catalogs, createRng(state.seed + state.player.simDay * 31 + rngTick++));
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

    // Cabin upgrades
    if (isAtCabin) {
      const upgCard = document.createElement('div');
      upgCard.className = 'rr-panel';
      upgCard.innerHTML = '<h4>🔨 Улучшения личного домика</h4>';
      const upgGrid = document.createElement('div');
      upgGrid.className = 'af-grid-3';
      for (const u of catalogs.shop.cabinUpgrades) {
        const owned = Boolean(state.cabinUpgrades[u.id]);
        const c = document.createElement('div');
        c.className = 'rr-panel';
        c.style.background = 'rgba(42,26,12,0.72)';
        c.innerHTML = `<h4 style="color:#fef3c7">${u.name}</h4><div style="font-size:11px;color:#e7e5e4;flex:1">${u.effect}</div>`;
        const b = document.createElement('button');
        b.className = owned ? 'af-wood-btn' : 'rr-green-btn';
        b.disabled = busy || owned || state.player.money < u.price;
        b.textContent = owned ? '✓ Построено' : `Построить · ${u.price} ₽`;
        b.onclick = async () => {
          if (busy) return;
          busy = true;
          render();
          const res = await economy.buyCabinUpgrade(state, u.id);
          busy = false;
          statusMsg = res.ok ? `Построено: ${res.name} (−${res.spent} ₽)!` : formatEconomyErrorRu(res.reason);
          onChange();
          render();
        };
        c.appendChild(b);
        upgGrid.appendChild(c);
      }
      upgCard.appendChild(upgGrid);
      body.appendChild(upgCard);
    }

    // 12-hour Barometer Forecast
    if (state.cabinUpgrades['cabin_barometer']) {
      const fCard = document.createElement('div');
      fCard.className = 'rr-panel';
      fCard.innerHTML = '<h4>🌡️ Домашний барометр — прогноз на 12 часов</h4>';
      const pts = forecastWeather(state.weather, 12, state.player.simHour, state.seed + state.player.simDay * 7);
      const row = document.createElement('div');
      row.className = 'af-row';
      row.style.overflowX = 'auto';
      for (const p of pts) {
        const box = document.createElement('div');
        box.style.cssText =
          'background:rgba(30,20,10,0.8);border:1px solid #8a5e32;border-radius:6px;padding:5px 7px;min-width:68px;text-align:center;font-size:11px;';
        box.innerHTML = `
          <div style="color:#d9f99d">${formatSimClock(p.simHour)}</div>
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

  closeBtn.onclick = () => { backdrop.remove(); onClose(); };
  backdrop.onclick = (e) => { if (e.target === backdrop) { backdrop.remove(); onClose(); } };

  render();
  return () => backdrop.remove();
}
