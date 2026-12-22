/**
 * Inventory & 3-Slot Rig Assembly Modal (Russian Fishing 1.6 style)
 * Live Weakest Link readout, durability gauges, depth/drag tuning, and cabin chest transfer.
 */
import {
  computeRigStrengths,
  equipToSlot,
  getItemName,
  setSlotDepth,
  setSlotDrag,
  transferInventoryLocation,
} from '../core/inventory';
import type { GameCatalogs, GameState, ItemCategory } from '../core/types';

export function openInventoryModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, onChange, onClose } = params;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = '🎒 Инвентарь и сборка 3 оснасток (РР 1.6)';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'af-btn';
  closeBtn.textContent = 'Закрыть [Esc]';
  header.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function buildSelect(
    category: ItemCategory,
    selectedId: string | null,
    useItemId: boolean,
    onSelect: (val: string | null) => void,
    placeholder: string,
  ): HTMLSelectElement {
    const sel = document.createElement('select');
    sel.className = 'af-select';
    sel.style.width = '100%';
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = placeholder;
    sel.appendChild(emptyOpt);

    const items = state.inventory.filter(
      (i) => i.category === category && i.storedIn === 'backpack' && i.quantity > 0,
    );
    const seenBait = new Set<string>();
    for (const item of items) {
      const value = useItemId ? item.itemId : item.instanceId;
      if (useItemId) {
        if (seenBait.has(value)) continue;
        seenBait.add(value);
      }
      const opt = document.createElement('option');
      opt.value = value;
      const qtyTxt = item.quantity > 1 ? ` ×${item.quantity}` : '';
      const durTxt =
        category === 'rod' || category === 'reel' || category === 'line'
          ? ` (${Math.round(item.durability * 100)}%)`
          : '';
      opt.textContent = `${getItemName(catalogs.shop, category, item.itemId)}${qtyTxt}${durTxt}`;
      if (selectedId === value) opt.selected = true;
      sel.appendChild(opt);
    }

    sel.onchange = () => {
      onSelect(sel.value ? sel.value : null);
      onChange();
      render();
    };
    return sel;
  }

  function render(): void {
    body.innerHTML = '';

    const slotsGrid = document.createElement('div');
    slotsGrid.className = 'af-grid-3';

    for (const idx of [0, 1, 2] as const) {
      const slot = state.rigSlots[idx];
      const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
      const card = document.createElement('div');
      card.className = 'af-card';
      if (idx === state.activeSlotIndex) {
        card.style.borderColor = '#f59e0b';
      }

      const h = document.createElement('h4');
      h.textContent = `Слот #${idx + 1} ${idx === state.activeSlotIndex ? '(Активный)' : ''}`;
      card.appendChild(h);

      const fields: {
        label: string;
        category: ItemCategory;
        field: 'rodInstanceId' | 'reelInstanceId' | 'lineInstanceId' | 'leaderInstanceId' | 'hookInstanceId' | 'baitItemId';
        useItemId: boolean;
      }[] = [
        { label: 'Удилище', category: 'rod', field: 'rodInstanceId', useItemId: false },
        { label: 'Катушка', category: 'reel', field: 'reelInstanceId', useItemId: false },
        { label: 'Леска', category: 'line', field: 'lineInstanceId', useItemId: false },
        { label: 'Поводок', category: 'leader', field: 'leaderInstanceId', useItemId: false },
        { label: 'Крючок', category: 'hook', field: 'hookInstanceId', useItemId: false },
        { label: 'Наживка', category: 'bait', field: 'baitItemId', useItemId: true },
      ];

      for (const f of fields) {
        const lbl = document.createElement('div');
        lbl.style.fontSize = '11px';
        lbl.style.color = '#93a7ba';
        lbl.textContent = f.label;
        card.appendChild(lbl);
        card.appendChild(
          buildSelect(
            f.category,
            slot[f.field],
            f.useItemId,
            (val) => equipToSlot(state, idx, f.field, val),
            '— не выбрано —',
          ),
        );
      }

      // Depth & Drag controls
      const tune = document.createElement('div');
      tune.className = 'af-row';
      tune.style.marginTop = '4px';
      const depthLbl = document.createElement('label');
      depthLbl.style.fontSize = '11px';
      depthLbl.innerHTML = `Спуск: <b>${slot.floatDepthMeters.toFixed(1)} м</b>`;
      const depthIn = document.createElement('input');
      depthIn.type = 'range';
      depthIn.min = '0.2';
      depthIn.max = '7.5';
      depthIn.step = '0.1';
      depthIn.value = String(slot.floatDepthMeters);
      depthIn.style.width = '100%';
      depthIn.oninput = () => {
        setSlotDepth(state, idx, parseFloat(depthIn.value));
        depthLbl.innerHTML = `Спуск: <b>${slot.floatDepthMeters.toFixed(1)} м</b>`;
        onChange();
      };

      const dragLbl = document.createElement('label');
      dragLbl.style.fontSize = '11px';
      dragLbl.innerHTML = `Фрикцион: <b>${slot.dragLevel}/10</b>`;
      const dragIn = document.createElement('input');
      dragIn.type = 'range';
      dragIn.min = '1';
      dragIn.max = '10';
      dragIn.step = '1';
      dragIn.value = String(slot.dragLevel);
      dragIn.style.width = '100%';
      dragIn.oninput = () => {
        setSlotDrag(state, idx, parseInt(dragIn.value, 10));
        dragLbl.innerHTML = `Фрикцион: <b>${slot.dragLevel}/10</b>`;
        onChange();
      };

      card.append(depthLbl, depthIn, dragLbl, dragIn, tune);

      // Weakest Link Summary
      const info = document.createElement('div');
      info.style.fontSize = '11px';
      info.style.padding = '6px';
      info.style.borderRadius = '6px';
      info.style.background = '#070d12';
      if (strengths) {
        const wlText =
          strengths.weakestLink === 'leader'
            ? 'Поводок (бланк защищён)'
            : strengths.weakestLink === 'line'
              ? 'Основная леска (бланк защищён)'
              : '⚠ УДИЛИЩЕ (опасно!)';
        info.innerHTML = `
          <div>Бланк: <b>${strengths.rodMaxLoadKg.toFixed(1)} кг</b> · Дальность: <b>${strengths.castRangeMeters} м</b></div>
          <div>Леска/поводок: <b>${strengths.effectiveLineBreakKg.toFixed(1)} кг</b> (${strengths.lineDiameterMm} мм)</div>
          <div>Слабое звено: <b style="color:${strengths.weakestLink === 'rod' ? '#f87171' : '#86efac'}">${wlText}</b></div>
        `;
      } else {
        info.textContent = 'Снасть неполная — выберите удилище и леску.';
      }
      card.appendChild(info);
      slotsGrid.appendChild(card);
    }

    body.appendChild(slotsGrid);

    // Inventory list with cabin chest transfer
    const chestUnlocked = Boolean(state.cabinUpgrades['cabin_chest']);
    const listCard = document.createElement('div');
    listCard.className = 'af-card';
    const lh = document.createElement('h4');
    lh.textContent = chestUnlocked
      ? 'Рюкзак и сундук домика (100 слотов)'
      : 'Содержимое рюкзака (купите «Сундук» в домике для хранения снастей)';
    listCard.appendChild(lh);

    const table = document.createElement('table');
    table.className = 'af-table';
    table.innerHTML = '<thead><tr><th>Предмет</th><th>Категория</th><th>Кол-во</th><th>Прочн.</th><th>Место</th><th></th></tr></thead>';
    const tbody = document.createElement('tbody');
    for (const item of state.inventory) {
      const tr = document.createElement('tr');
      const name = getItemName(catalogs.shop, item.category, item.itemId);
      tr.innerHTML = `
        <td>${name}</td>
        <td>${item.category}</td>
        <td>${item.quantity}</td>
        <td>${Math.round(item.durability * 100)}%</td>
        <td>${item.storedIn === 'backpack' ? 'Рюкзак' : 'Сундук'}</td>
      `;
      const tdAct = document.createElement('td');
      if (chestUnlocked) {
        const mvBtn = document.createElement('button');
        mvBtn.className = 'af-btn';
        mvBtn.textContent = item.storedIn === 'backpack' ? 'В сундук' : 'В рюкзак';
        mvBtn.onclick = () => {
          transferInventoryLocation(
            state,
            item.instanceId,
            item.storedIn === 'backpack' ? 'cabin_chest' : 'backpack',
          );
          onChange();
          render();
        };
        tdAct.appendChild(mvBtn);
      }
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    listCard.appendChild(table);
    body.appendChild(listCard);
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
