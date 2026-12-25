/**
 * Compact "Разное" Sub-View inside the RR 1.6 Inventory modal:
 * Food & Water quick provisions, owned Tools/Camping gear, Tackle Tune link, and Backpack/Cabin Chest table.
 */
import { eatFood } from '../core/camping';
import {
  formatShelfLifeRu,
  getItemName,
  getRemainingShelfLifeHours,
  getSimHours,
  transferInventoryLocation,
} from '../core/inventory';
import type { GameCatalogs, GameState, ItemCategory } from '../core/types';

const CAT_RU: Readonly<Record<ItemCategory, string>> = {
  rod: 'Удилище',
  reel: 'Катушка',
  line: 'Леска',
  leader: 'Поводок',
  hook: 'Крючок',
  float: 'Поплавок',
  feeder_weight: 'Кормушка/Груз',
  bite_alarm: 'Сигнализатор',
  feeder_gum: 'Фидергам',
  bait: 'Наживка',
  groundbait: 'Прикорм',
  tool: 'Прибор',
  food: 'Провизия',
  camp: 'Кемпинг',
};

export function buildInventoryMiscView(params: {
  state: GameState;
  catalogs: GameCatalogs;
  onStatus: (msg: string) => void;
  onOpenShopFood?: () => void;
  onOpenTackleTune?: () => void;
  onMutated: () => void;
}): HTMLElement {
  const { state, catalogs, onStatus, onOpenShopFood, onOpenTackleTune, onMutated } = params;
  const wrap = document.createElement('div');
  wrap.className = 'rr-inv-subview';

  // Top 2-column compact row: Provisions (left) + Tools & Quick Actions (right)
  const topRow = document.createElement('div');
  topRow.className = 'af-grid-2';

  const foodPanel = document.createElement('div');
  foodPanel.className = 'rr-panel';
  foodPanel.style.padding = '8px';
  foodPanel.innerHTML = `
    <h4>🍖 Еда и 💧 Вода</h4>
    <div style="font-size:11px;color:#ecfccb;">
      Сытость: <b>${Math.round(state.player.hunger)}%</b> · Вода: <b>${Math.round(state.player.thirst)}%</b> · Бодрость: <b>${Math.round(state.player.energy)}%</b>
    </div>
  `;
  const foodBtns = document.createElement('div');
  foodBtns.className = 'af-row';
  const edibles = state.inventory.filter(
    (i) => i.category === 'food' && i.storedIn === 'backpack' && i.quantity > 0,
  );
  if (edibles.length === 0) {
    foodBtns.innerHTML = '<small style="color:#fef3c7;">Еды и воды нет — купите в магазине «Клёвый».</small>';
  } else {
    for (const item of edibles) {
      const btn = document.createElement('button');
      btn.className = 'af-wood-btn';
      btn.style.padding = '3px 8px';
      btn.style.fontSize = '11px';
      btn.textContent = `${getItemName(catalogs.shop, 'food', item.itemId)} ×${item.quantity}`;
      btn.onclick = () => {
        const res = eatFood(state, item.itemId, catalogs.shop);
        onStatus(res.ok ? res.message : 'Не удалось употребить.');
        onMutated();
      };
      foodBtns.appendChild(btn);
    }
  }
  if (onOpenShopFood) {
    const shopBtn = document.createElement('button');
    shopBtn.className = 'rr-green-btn';
    shopBtn.style.padding = '3px 9px';
    shopBtn.style.fontSize = '11px';
    shopBtn.textContent = '🛒 Купить еду';
    shopBtn.onclick = onOpenShopFood;
    foodBtns.appendChild(shopBtn);
  }
  foodPanel.appendChild(foodBtns);

  const toolsPanel = document.createElement('div');
  toolsPanel.className = 'rr-panel';
  toolsPanel.style.padding = '8px';
  toolsPanel.innerHTML = '<h4>🧰 Приборы и снаряжение</h4>';
  const gear = state.inventory.filter(
    (i) => (i.category === 'tool' || i.category === 'camp') && i.quantity > 0,
  );
  const gearList = document.createElement('div');
  gearList.style.cssText = 'font-size:11px;color:#ecfccb;display:flex;flex-direction:column;gap:3px;';
  if (gear.length === 0) {
    gearList.textContent = 'Эхолот, отцеп, котелок и палатка продаются в магазине «Клёвый».';
  } else {
    for (const g of gear) {
      const row = document.createElement('div');
      row.textContent = `✓ ${getItemName(catalogs.shop, g.category, g.itemId)}`;
      gearList.appendChild(row);
    }
  }
  toolsPanel.appendChild(gearList);
  if (onOpenTackleTune) {
    const tuneBtn = document.createElement('button');
    tuneBtn.className = 'af-wood-btn';
    tuneBtn.style.cssText = 'margin-top:auto;padding:4px 9px;font-size:11px;align-self:flex-start;';
    tuneBtn.textContent = '🎯 Настройка поплавка и катушки';
    tuneBtn.onclick = onOpenTackleTune;
    toolsPanel.appendChild(tuneBtn);
  }
  topRow.append(foodPanel, toolsPanel);

  // Bottom compact storage table (Backpack & Cabin Chest)
  const chestUnlocked = Boolean(state.cabinUpgrades['cabin_chest']);
  const storagePanel = document.createElement('div');
  storagePanel.className = 'rr-panel';
  storagePanel.style.padding = '8px';
  storagePanel.innerHTML = `<h4>${chestUnlocked ? '📦 Рюкзак и сундук домика (100 слотов)' : '📦 Все вещи в рюкзаке (купите «Сундук» в домике для хранения)'}</h4>`;

  const tableWrap = document.createElement('div');
  tableWrap.className = 'rr-table-wrap';
  const table = document.createElement('table');
  table.className = 'af-table rr-misc-table';
  table.style.fontSize = '11px';
  table.innerHTML =
    '<thead><tr><th>Предмет</th><th class="af-col-hide-sm">Тип</th><th>Кол-во</th><th>Прочн.</th><th class="af-col-hide-sm">Место</th><th></th></tr></thead>';
  const tbody = document.createElement('tbody');
  const nowHours = getSimHours(state.player);
  for (const item of state.inventory) {
    const tr = document.createElement('tr');
    const name = getItemName(catalogs.shop, item.category, item.itemId);
    const leftHours = getRemainingShelfLifeHours(item, nowHours);
    const condLabel = leftHours !== null ? `⏳ ${formatShelfLifeRu(leftHours)}` : `${Math.round(item.durability * 100)}%`;
    tr.innerHTML = `
      <td>${name}</td>
      <td class="af-col-hide-sm">${CAT_RU[item.category]}</td>
      <td>${item.quantity}</td>
      <td>${condLabel}</td>
      <td class="af-col-hide-sm">${item.storedIn === 'backpack' ? 'Рюкзак' : 'Сундук'}</td>
    `;
    const tdAct = document.createElement('td');
    if (chestUnlocked) {
      const mvBtn = document.createElement('button');
      mvBtn.className = 'af-btn';
      mvBtn.style.padding = '2px 7px';
      mvBtn.style.fontSize = '10.5px';
      mvBtn.textContent = item.storedIn === 'backpack' ? 'В сундук' : 'В рюкзак';
      mvBtn.onclick = () => {
        transferInventoryLocation(
          state,
          item.instanceId,
          item.storedIn === 'backpack' ? 'cabin_chest' : 'backpack',
        );
        onStatus(`Перемещено: ${name}.`);
        onMutated();
      };
      tdAct.appendChild(mvBtn);
    }
    tr.appendChild(tdAct);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  tableWrap.appendChild(table);
  storagePanel.appendChild(tableWrap);

  wrap.append(topRow, storagePanel);
  return wrap;
}
