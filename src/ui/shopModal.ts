/**
 * Russian Fishing 1.6 Classic Shop «У Михалыча» Modal (ref: russkaya-ribalka-big-7.jpg):
 * - Top 3 columns: Left olive price/info/buy panel | Center white product showcase | Right classic listbox
 * - Double-click item in listbox OR click "Купить" to buy immediately!
 * - Bottom grassy meadow strip with wooden category tiles (including dedicated Food & Water tab!),
 *   wallet balance, and classic green "Назад ▸" button.
 */
import {
  buyShopItem,
  claimDailyStarterKit,
  sellAllKeepnetFish,
} from '../core/inventory';
import type { GameCatalogs, GameState } from '../core/types';
import { renderShopItemArt } from './shopArt';
import { getShopEntriesForTab, SHOP_TABS, type ShopEntry, type ShopTab } from './shopEntries';

export type { ShopTab } from './shopEntries';

export function openShopModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  initialTab?: ShopTab;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, onChange, onClose } = params;
  let activeTab: ShopTab = params.initialTab ?? 'baits';
  let selectedId = '';
  let statusMsg = '';

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal rr-modal';
  modal.style.width = 'min(860px, 100%)';
  modal.style.height = 'min(610px, 100%)';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.innerHTML = '<h3>🛒 Магазин «У Михалыча» (ст. Алексеевская)</h3>';
  const headClose = document.createElement('button');
  headClose.className = 'rr-green-btn';
  headClose.textContent = 'Назад ▸';
  header.appendChild(headClose);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  body.style.overflow = 'hidden';

  const meadow = document.createElement('div');
  meadow.className = 'rr-meadow-bar';

  modal.append(header, body, meadow);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function buyEntry(e: ShopEntry): void {
    const res = buyShopItem(state, catalogs.shop, e.category, e.id);
    statusMsg = res.ok
      ? `Куплено: ${res.name} (−${res.spent} ₽).`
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
    meadow.innerHTML = '';
    const entries = getShopEntriesForTab(activeTab, state, catalogs);
    if (!entries.some((e) => e.id === selectedId)) {
      selectedId = entries[0]?.id ?? '';
    }
    const sel = entries.find((e) => e.id === selectedId) ?? null;

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.cssText = 'border-color:#fde047;background:rgba(36,48,20,0.9);color:#fef9c3;';
      note.textContent = statusMsg;
      body.appendChild(note);
    }

    const deck = document.createElement('div');
    deck.className = 'rr-shop-deck';

    // Column 1: Left olive price & buy info panel (ref_shop.jpg)
    const leftCol = document.createElement('div');
    leftCol.className = 'rr-panel';
    leftCol.style.justifyContent = 'space-between';

    const leftTop = document.createElement('div');
    leftTop.style.cssText = 'display:flex;flex-direction:column;gap:7px;';
    const ownedQty = sel
      ? state.inventory.filter((i) => i.itemId === sel.id).reduce((s, i) => s + i.quantity, 0)
      : 0;
    leftTop.innerHTML = `
      <div style="font-size:15px;font-weight:900;color:#fef08a;line-height:1.15;">АЛЕКСЕЕВСКАЯ<br/><span style="font-size:11px;color:#d9f99d;">У МИХАЛЫЧА</span></div>
      ${sel ? `
        <div style="font-size:16px;font-weight:900;color:#ffffff;">Цена: ${sel.price} ₽</div>
        <div style="font-size:11px;color:#d9f99d;">В наличии у вас: <b>${ownedQty}</b></div>
        <div style="font-size:11.5px;color:#ecfccb;line-height:1.35;">${sel.desc}</div>
        <div style="font-size:10.5px;color:#bef264;opacity:0.9;">Для покупки нажмите «Купить» или сделайте двойной щелчок по товару.</div>
      ` : ''}
    `;

    const leftBtns = document.createElement('div');
    leftBtns.style.cssText = 'display:flex;flex-direction:column;gap:5px;';
    if (sel) {
      const buyBtn = document.createElement('button');
      buyBtn.className = 'rr-green-btn';
      buyBtn.disabled = Boolean(sel.alreadyOwned) || state.player.money < sel.price;
      buyBtn.textContent = sel.alreadyOwned ? 'Уже куплено ✓' : `Купить · ${sel.price} ₽`;
      buyBtn.onclick = () => buyEntry(sel);
      leftBtns.appendChild(buyBtn);
    }

    const kitReady = state.player.lastDailyKitDay < state.player.simDay;
    const kitBtn = document.createElement('button');
    kitBtn.className = 'af-wood-btn';
    kitBtn.disabled = !kitReady;
    kitBtn.textContent = kitReady ? '🎁 Бесплатный набор (1×/день)' : 'Набор получен сегодня';
    kitBtn.onclick = () => {
      const res = claimDailyStarterKit(state, catalogs.shop);
      statusMsg = res.ok ? res.summary : 'Бесплатный набор сегодня уже получен.';
      onChange();
      render();
    };

    const sellAllBtn = document.createElement('button');
    sellAllBtn.className = 'af-wood-btn';
    sellAllBtn.disabled = state.keepnet.length === 0;
    sellAllBtn.textContent = `🐟 Продать улов (${state.keepnet.length} шт)`;
    sellAllBtn.onclick = () => {
      const res = sellAllKeepnetFish(state, catalogs);
      statusMsg = `Продано ${res.count} шт на сумму +${res.earned} ₽!`;
      onChange();
      render();
    };
    leftBtns.append(kitBtn, sellAllBtn);
    leftCol.append(leftTop, leftBtns);

    // Column 2: Center white studio showcase
    const centerCol = document.createElement('div');
    centerCol.className = 'rr-showcase';
    centerCol.style.cssText = 'flex-direction:column;padding:12px;gap:8px;text-align:center;';
    if (sel) {
      centerCol.innerHTML = `
        <div style="font-size:14px;font-weight:900;color:#1e293b;">${sel.name}</div>
        ${renderShopItemArt(sel.category, sel.id, sel.image, sel.name)}
        <div style="font-size:12px;font-weight:700;color:#334155;background:#dbeafe;padding:3px 10px;border-radius:99px;">${sel.spec}</div>
      `;
    }

    // Column 3: Right classic scrollable white listbox
    const listbox = document.createElement('div');
    listbox.className = 'rr-listbox';
    for (const e of entries) {
      const row = document.createElement('div');
      row.className = e.id === selectedId ? 'rr-list-item selected' : 'rr-list-item';
      row.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${e.name}</span><span style="flex-shrink:0;">${e.price}₽</span>`;
      row.onclick = () => { selectedId = e.id; render(); };
      row.ondblclick = () => buyEntry(e);
      listbox.appendChild(row);
    }

    deck.append(leftCol, centerCol, listbox);
    body.appendChild(deck);

    // Bottom meadow wooden category tiles + wallet + Back button
    const catRow = document.createElement('div');
    catRow.className = 'rr-cat-row';
    for (const t of SHOP_TABS) {
      const tile = document.createElement('button');
      tile.className = t.id === activeTab ? 'rr-cat-tile active' : 'rr-cat-tile';
      tile.innerHTML = `<span class="ic">${t.icon}</span><span class="lb">${t.label}</span>`;
      tile.onclick = () => { activeTab = t.id; selectedId = ''; render(); };
      catRow.appendChild(tile);
    }

    const walletBox = document.createElement('div');
    walletBox.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex-shrink:0;';
    walletBox.innerHTML = `<div style="font-size:16px;font-weight:900;color:#fef08a;text-shadow:0 1px 3px #000;">👛 ${state.player.money} ₽</div>`;
    const backBtn = document.createElement('button');
    backBtn.className = 'rr-green-btn';
    backBtn.textContent = 'Назад ▸';
    backBtn.onclick = close;
    walletBox.appendChild(backBtn);

    meadow.append(catRow, walletBox);
  }

  function close(): void {
    backdrop.remove();
    onClose();
  }

  headClose.onclick = close;
  backdrop.onclick = (e) => { if (e.target === backdrop) close(); };

  render();
  return () => backdrop.remove();
}
