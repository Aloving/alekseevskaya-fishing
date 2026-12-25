/**
 * Russian Fishing 1.6 Classic Shop «Клёвый» Modal (ref: russkaya-ribalka-big-7.jpg):
 * - Top 3 columns: Left olive price/info/buy panel | Center white product showcase | Right classic listbox
 * - Double-click item in listbox OR click "Купить" to buy immediately!
 * - Bottom grassy meadow strip with wooden category tiles (including dedicated Food & Water tab!),
 *   wallet balance, and classic green "Назад ▸" button.
 */
import type { DailyStarterKitId, GameCatalogs, GameState } from '../core/types';
import { enqueueAssetPreload, hydrateArtFrames } from '../renderer/assetPreloader';
import type { EconomyPort } from '../session/economyPort';
import { formatEconomyErrorRu } from '../session/economyService';
import { renderShopItemArt } from './shopArt';
import { getShopEntriesForTab, SHOP_TABS, type ShopEntry, type ShopTab } from './shopEntries';
import { createStarterKitPickerElement } from './shopStarterKitView';

export type { ShopTab } from './shopEntries';

export function openShopModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  economy: EconomyPort;
  initialTab?: ShopTab;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, economy, onChange, onClose } = params;
  let activeTab: ShopTab = params.initialTab ?? 'baits';
  let selectedId = '';
  let statusMsg = '';
  let showKitPicker = false;
  let busy = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal rr-modal rr-shop-modal';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.innerHTML = '<h3>🛒 Магазин «Клёвый» (ст. Алексеевская)</h3>';
  const headClose = document.createElement('button');
  headClose.className = 'rr-green-btn';
  headClose.textContent = 'Назад ▸';
  header.appendChild(headClose);

  const body = document.createElement('div');
  body.className = 'af-modal-body rr-shop-body';

  const meadow = document.createElement('div');
  meadow.className = 'rr-meadow-bar';

  modal.append(header, body, meadow);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  async function buyEntry(e: ShopEntry): Promise<void> {
    if (busy) return;
    busy = true;
    render();
    const res = await economy.buyShopItem(state, e.category, e.id);
    busy = false;
    statusMsg = res.ok ? `Куплено: ${res.name} (−${res.spent} ₽).` : formatEconomyErrorRu(res.reason);
    onChange();
    render();
  }

  async function claimKit(kitId: DailyStarterKitId): Promise<void> {
    if (busy) return;
    busy = true;
    render();
    const res = await economy.claimDailyKit(state, kitId);
    busy = false;
    statusMsg = res.ok ? res.summary : formatEconomyErrorRu(res.reason);
    if (res.ok) showKitPicker = false;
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
    enqueueAssetPreload([sel?.image, ...entries.map((e) => e.image)], { priority: 'high' });

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.cssText = 'border-color:#fde047;background:rgba(36,48,20,0.9);color:#fef9c3;';
      note.textContent = statusMsg;
      body.appendChild(note);
    }

    const kitReady = state.player.lastDailyKitDay < state.player.simDay;
    if (showKitPicker) {
      body.appendChild(
        createStarterKitPickerElement({
          state,
          catalogs,
          busy,
          kitReady,
          onClaim: (kitId) => void claimKit(kitId),
          onBack: () => {
            showKitPicker = false;
            render();
          },
        }),
      );
    } else {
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
        <div style="font-size:15px;font-weight:900;color:#fef08a;line-height:1.15;">АЛЕКСЕЕВСКАЯ<br/><span style="font-size:11px;color:#d9f99d;">МАГАЗИН «КЛЁВЫЙ»</span></div>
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
        buyBtn.disabled = busy || Boolean(sel.alreadyOwned) || state.player.money < sel.price;
        buyBtn.textContent = sel.alreadyOwned ? 'Уже куплено ✓' : `Купить · ${sel.price} ₽`;
        buyBtn.onclick = () => void buyEntry(sel);
        leftBtns.appendChild(buyBtn);
      }

      const kitBtn = document.createElement('button');
      kitBtn.className = 'af-wood-btn';
      kitBtn.disabled = busy || !kitReady;
      kitBtn.textContent = kitReady ? '🎁 Базовый набор (1×/день)' : '✓ Набор получен сегодня';
      kitBtn.onclick = () => {
        if (busy || !kitReady) return;
        showKitPicker = true;
        render();
      };

      const sellAllBtn = document.createElement('button');
      sellAllBtn.className = 'af-wood-btn';
      sellAllBtn.disabled = busy || state.keepnet.length === 0;
      sellAllBtn.textContent = `🐟 Продать обычный улов (${state.keepnet.length} шт)`;
      sellAllBtn.onclick = async () => {
        if (busy) return;
        busy = true;
        render();
        const res = await economy.sellAllFish(state, { skipBountyMatches: true });
        busy = false;
        statusMsg = res.ok
          ? res.count > 0
            ? `Продано ${res.count} шт (+${res.earned} ₽)${res.skippedBountyCount > 0 ? `, сохранено для Доски: ${res.skippedBountyCount} шт.` : '!'}`
            : 'Вся рыба в садке подходит под Доску объявлений — сдайте её в Доме охотника!'
          : formatEconomyErrorRu(res.reason);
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
        row.ondblclick = () => void buyEntry(e);
        listbox.appendChild(row);
      }

      deck.append(leftCol, centerCol, listbox);
      body.appendChild(deck);
    }

    // Bottom meadow wooden category tiles + wallet + Back button
    const catRow = document.createElement('div');
    catRow.className = 'rr-cat-row';
    for (const t of SHOP_TABS) {
      const tile = document.createElement('button');
      tile.className = !showKitPicker && t.id === activeTab ? 'rr-cat-tile active' : 'rr-cat-tile';
      tile.innerHTML = `<span class="ic">${t.icon}</span><span class="lb">${t.label}</span>`;
      tile.onclick = () => { showKitPicker = false; activeTab = t.id; selectedId = ''; render(); };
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
    hydrateArtFrames(body);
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
