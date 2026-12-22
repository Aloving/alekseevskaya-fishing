/**
 * Local Fishing Shop «У Михалыча» Modal:
 * All categories from data/shop/shop_and_camping.json, Daily Starter Kit, and quick sell catch.
 */
import {
  buyShopItem,
  claimDailyStarterKit,
  sellAllKeepnetFish,
} from '../core/inventory';
import type { GameCatalogs, GameState, ItemCategory } from '../core/types';

type ShopTab = 'rods' | 'reels' | 'lines' | 'leaders' | 'hooks' | 'baits' | 'groundbaits' | 'camp';

const TABS: readonly { id: ShopTab; label: string }[] = [
  { id: 'rods', label: 'Удилища' },
  { id: 'reels', label: 'Катушки' },
  { id: 'lines', label: 'Лески' },
  { id: 'leaders', label: 'Поводки' },
  { id: 'hooks', label: 'Крючки и эхолоты' },
  { id: 'baits', label: 'Наживки' },
  { id: 'groundbaits', label: 'Прикормка' },
  { id: 'camp', label: 'Еда и кемпинг' },
];

export function openShopModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, onChange, onClose } = params;
  let activeTab: ShopTab = 'baits';
  let statusMsg = '';

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = '🛒 Рыболовный магазин «У Михалыча» (Советский пер.)';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'af-btn';
  closeBtn.textContent = 'Закрыть [Esc]';
  header.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function doBuy(cat: ItemCategory, id: string): void {
    const res = buyShopItem(state, catalogs.shop, cat, id);
    statusMsg = res.ok
      ? `Куплено: ${res.name} (−${res.spent} монет).`
      : res.reason === 'NOT_ENOUGH_MONEY'
        ? 'Недостаточно монет!'
        : res.reason === 'ALREADY_OWNED'
          ? 'Этот предмет уже есть в рюкзаке.'
          : 'Не удалось купить.';
    onChange();
    render();
  }

  function render(): void {
    body.innerHTML = '';

    // Top strip: balance + Daily Starter Kit + Sell all catch
    const strip = document.createElement('div');
    strip.className = 'af-row';
    strip.style.justifyContent = 'space-between';

    const leftStrip = document.createElement('div');
    leftStrip.className = 'af-row';
    const moneyPill = document.createElement('div');
    moneyPill.className = 'af-pill money';
    moneyPill.textContent = `💰 ${state.player.money} монет`;

    const kitBtn = document.createElement('button');
    const kitReady = state.player.lastDailyKitDay < state.player.simDay;
    kitBtn.className = kitReady ? 'af-btn primary' : 'af-btn';
    kitBtn.disabled = !kitReady;
    kitBtn.textContent = kitReady
      ? '🎁 Бесплатный набор рыбака (1×/день)'
      : `Бесплатный набор получен (День ${state.player.simDay})`;
    kitBtn.onclick = () => {
      const res = claimDailyStarterKit(state, catalogs.shop);
      statusMsg = res.ok ? res.summary : 'Бесплатный набор сегодня уже получен.';
      onChange();
      render();
    };
    leftStrip.append(moneyPill, kitBtn);

    const sellAllBtn = document.createElement('button');
    sellAllBtn.className = 'af-btn amber';
    sellAllBtn.disabled = state.keepnet.length === 0;
    sellAllBtn.textContent = `Продать весь улов (${state.keepnet.length} шт)`;
    sellAllBtn.onclick = () => {
      const res = sellAllKeepnetFish(state, catalogs);
      statusMsg = `Продано ${res.count} шт на сумму +${res.earned} монет!`;
      onChange();
      render();
    };
    strip.append(leftStrip, sellAllBtn);
    body.appendChild(strip);

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.borderColor = '#f59e0b';
      note.style.color = '#fde68a';
      note.textContent = statusMsg;
      body.appendChild(note);
    }

    // Tabs
    const tabRow = document.createElement('div');
    tabRow.className = 'af-row';
    for (const t of TABS) {
      const b = document.createElement('button');
      b.className = t.id === activeTab ? 'af-btn active' : 'af-btn';
      b.textContent = t.label;
      b.onclick = () => {
        activeTab = t.id;
        render();
      };
      tabRow.appendChild(b);
    }
    body.appendChild(tabRow);

    const grid = document.createElement('div');
    grid.className = 'af-grid-3';

    const addCard = (name: string, desc: string, price: number, cat: ItemCategory, id: string, disabled = false): void => {
      const card = document.createElement('div');
      card.className = 'af-card';
      card.innerHTML = `
        <h4 style="color:#fef3c7;">${name}</h4>
        <div style="font-size:11px;color:#93a7ba;flex:1;">${desc}</div>
      `;
      const btn = document.createElement('button');
      btn.className = disabled ? 'af-btn' : 'af-btn primary';
      btn.disabled = disabled || state.player.money < price;
      btn.textContent = disabled ? 'Уже куплено' : `Купить · ${price} монет`;
      btn.onclick = () => doBuy(cat, id);
      card.appendChild(btn);
      grid.appendChild(card);
    };

    if (activeTab === 'rods') {
      for (const r of catalogs.shop.rods) {
        addCard(r.name, `Тип: ${r.type} · Нагрузка: ${r.maxLoadKg} кг · Дальность: ${r.castRangeMeters} м`, r.price, 'rod', r.id);
      }
    } else if (activeTab === 'reels') {
      for (const r of catalogs.shop.reels) {
        addCard(r.name, `Фрикцион: ${r.dragPowerKg} кг · Скорость: ${r.retrieveSpeedMps} м/с`, r.price, 'reel', r.id);
      }
    } else if (activeTab === 'lines') {
      for (const l of catalogs.shop.lines) {
        addCard(l.name, `Разрыв: ${l.breakLoadKg} кг · Диаметр: ${l.diameterMm} мм · ${l.lengthMeters} м`, l.price, 'line', l.id);
      }
    } else if (activeTab === 'leaders') {
      for (const l of catalogs.shop.leaders) {
        addCard(
          l.name,
          `Разрыв: ${l.breakLoadKg} кг · ${l.diameterMm} мм ${l.antiBiteOff ? '· Защита от щуки!' : ''}`,
          l.price,
          'leader',
          l.id,
        );
      }
    } else if (activeTab === 'hooks') {
      for (const h of catalogs.shop.hooksAndTools) {
        const isTool = h.id.startsWith('tool_');
        const desc = isTool
          ? h.snagEscapeBonus
            ? `Бонус освобождения из коряги: +${Math.round(h.snagEscapeBonus * 100)}%`
            : `Эхолот · Радиус: ${Math.round((h.revealRadiusNorm ?? 0.06) * 100)}%${h.showsSnags ? ' · Видит коряги!' : ''}`
          : `Размер №${h.size ?? 6}${h.weedless ? ' · Незацепляйка (-65% зацепов)' : ''}`;
        addCard(h.name, desc, h.price, isTool ? 'tool' : 'hook', h.id);
      }
    } else if (activeTab === 'baits') {
      for (const b of catalogs.shop.baits) {
        addCard(
          `${b.name} (×${b.packQty})`,
          `Класс: ${b.category} · ${b.isOrganic ? 'Натуральная' : 'Искусственная (многоразовая)'}`,
          b.price,
          'bait',
          b.id,
        );
      }
    } else if (activeTab === 'groundbaits') {
      for (const g of catalogs.shop.groundbaits) {
        const targets = g.targetSpecies.map((id) => catalogs.speciesMap[id]?.name ?? id).join(', ');
        addCard(g.name, `Работает ~${g.durationGameHours} ч · Целевые: ${targets}`, g.price, 'groundbait', g.id);
      }
    } else {
      for (const f of catalogs.shop.campingAndFood) {
        if (f.price <= 0) continue;
        const owned =
          Boolean(f.permanentTool) && state.inventory.some((i) => i.itemId === f.id && i.quantity > 0);
        const desc = f.permanentTool
          ? f.maxSleepEnergy
            ? `Сон у воды до ${f.maxSleepEnergy}% бодрости (защита от дождя ${Math.round((f.rainProtection ?? 0.6) * 100)}%)`
            : 'Позволяет варить уху на костре из рыбы в садке'
          : `+${f.hungerRestore ?? 0}% сытости, +${f.energyRestore ?? 0}% бодрости`;
        addCard(f.name, desc, f.price, f.permanentTool ? 'camp' : 'food', f.id, owned);
      }
    }

    body.appendChild(grid);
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
