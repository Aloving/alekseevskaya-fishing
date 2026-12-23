/**
 * Russian Fishing 1.6 Classic 4-Column Tackle Assembly View.
 * Faithful compact layout: Rod showcase + "достать" | 4 callout boxes | Listbox + preview | Tackle box sidebar.
 */
import {
  computeRigStrengths,
  equipToSlot,
  findRodDef,
  getInventoryItem,
  getItemName,
  setSlotDepth,
  setSlotDrag,
} from '../core/inventory';
import type { GameCatalogs, GameState } from '../core/types';
import {
  renderInventoryPreviewSvg,
  renderTackleBoxIconSvg,
  renderVerticalRodSvg,
} from './inventoryArt';
import { buildRigCalloutsColumn, type CalloutColumnState } from './inventoryCallouts';
import {
  buildTackleListEntries,
  categoryToSlotField,
  findOtherSlotHolding,
  TACKLE_CATEGORY_LABEL,
  TACKLE_CATEGORY_ORDER,
} from './inventoryHelpers';

export type TackleViewState = CalloutColumnState;

export function buildInventoryTackleView(params: {
  state: GameState;
  catalogs: GameCatalogs;
  view: TackleViewState;
  onStatus: (msg: string) => void;
  onTakeRodInHand: (slotIdx: 0 | 1 | 2) => void;
  onOpenTackleTune?: () => void;
  onMutated: () => void;
  onRedraw: () => void;
}): HTMLElement {
  const { state, catalogs, view, onStatus, onTakeRodInHand, onOpenTackleTune, onMutated, onRedraw } = params;
  const slot = state.rigSlots[view.viewedSlot];
  const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
  const rodItem = getInventoryItem(state, slot.rodInstanceId);
  const rodDef = rodItem ? findRodDef(catalogs.shop, rodItem.itemId) : null;

  const grid = document.createElement('div');
  grid.className = 'rr-inv-tackle-grid';

  // --- Column 1: Dotted arrow + Rod dropdown + Tall white rod showcase + "достать" + inline specs ---
  const rodCol = document.createElement('div');
  rodCol.className = 'rr-inv-rod-col';

  const dots = document.createElement('div');
  dots.className = 'rr-inv-dots';
  dots.innerHTML = '<div class="rr-inv-dots-track"></div><div class="rr-inv-dots-arrow">▸</div>';

  const rodSel = document.createElement('select');
  rodSel.className = 'rr-inv-select';
  rodSel.style.gridColumn = '2';
  const noneRodOpt = document.createElement('option');
  noneRodOpt.value = '';
  noneRodOpt.textContent = '— нет удилища —';
  rodSel.appendChild(noneRodOpt);
  for (const item of state.inventory.filter((i) => i.category === 'rod' && i.storedIn === 'backpack' && i.quantity > 0)) {
    const opt = document.createElement('option');
    opt.value = item.instanceId;
    const other = findOtherSlotHolding(state, 'rodInstanceId', item.instanceId, view.viewedSlot);
    opt.textContent = `${getItemName(catalogs.shop, 'rod', item.itemId)} (${Math.round(item.durability * 100)}%)${other ? ` [сл.#${other}]` : ''}`;
    if (slot.rodInstanceId === item.instanceId) opt.selected = true;
    rodSel.appendChild(opt);
  }
  rodSel.onchange = () => {
    equipToSlot(state, view.viewedSlot, 'rodInstanceId', rodSel.value || null);
    onStatus(rodSel.value ? `Установлено удилище в слот #${view.viewedSlot + 1}.` : `Удилище снято со слота #${view.viewedSlot + 1}.`);
    onMutated();
  };

  const rodCap = document.createElement('div');
  rodCap.className = 'rr-inv-rod-cap';
  rodCap.style.gridColumn = '2';
  rodCap.innerHTML = rodDef && rodItem
    ? `<span>Выдерживает вес: <b>${(rodDef.maxLoadKg * rodItem.durability).toFixed(1)} кг</b></span><span>${Math.round(rodItem.durability * 100)}%</span>`
    : '<span>Выберите удилище из списка</span>';

  const rodFrame = document.createElement('div');
  rodFrame.className = 'rr-inv-rod-frame';
  rodFrame.style.gridColumn = '2';

  const rodWhite = document.createElement('div');
  rodWhite.className = 'rr-inv-rod-white';
  if (rodItem && rodDef) {
    const typeRu = rodDef.type === 'float' ? 'Поплавок' : rodDef.type === 'feeder' ? 'Фидер' : 'Спиннинг';
    const rodAlt = rodDef.name.replace(/"/g, '&quot;');
    const rodVisual = rodDef.image
      ? `<img src="${rodDef.image}" alt="${rodAlt}" class="rr-inv-rod-img" loading="lazy" />`
      : renderVerticalRodSvg(rodItem.itemId);
    rodWhite.innerHTML = `${rodVisual}<span class="rr-inv-rod-badge">${typeRu} · ${rodDef.castRangeMeters} м</span>`;
  } else {
    rodWhite.innerHTML = '<div style="font-size:11px;color:#64748b;text-align:center;padding:8px;">Слот пуст.<br/>Выберите удилище сверху.</div>';
  }

  const dostatBtn = document.createElement('button');
  dostatBtn.className = 'rr-inv-dostat-btn';
  dostatBtn.textContent = view.viewedSlot === state.activeSlotIndex ? 'достать ✓' : 'достать';
  dostatBtn.title = 'Взять эту снасть в руки и закрыть инвентарь';
  dostatBtn.onclick = () => onTakeRodInHand(view.viewedSlot);
  rodFrame.append(rodWhite, dostatBtn);

  const specsBox = document.createElement('div');
  specsBox.className = 'rr-inv-specs-box';
  const wlDiv = document.createElement('div');
  wlDiv.innerHTML = strengths
    ? strengths.weakestLink === 'rod'
      ? '<span style="color:#fecaca;font-weight:800;">⚠ Слабое звено: БЛАНК!</span>'
      : `<span style="color:#d9f99d;">Слабое звено: <b>${strengths.weakestLink === 'leader' ? 'Поводок' : 'Леска'} ${strengths.effectiveLineBreakKg.toFixed(1)} кг</b> ✓</span>`
    : '<span style="color:#fde68a;">Для заброса нужны удилище и леска</span>';

  const tuneRow = document.createElement('div');
  tuneRow.className = 'rr-inv-mini-row';
  const mkStepper = (label: string, valTxt: string, onDec: () => void, onInc: () => void): HTMLElement => {
    const wrap = document.createElement('span');
    wrap.className = 'rr-inv-stepper';
    const b1 = document.createElement('button');
    b1.className = 'rr-inv-step-btn';
    b1.textContent = '−';
    b1.onclick = () => { onDec(); onMutated(); };
    const b2 = document.createElement('button');
    b2.className = 'rr-inv-step-btn';
    b2.textContent = '+';
    b2.onclick = () => { onInc(); onMutated(); };
    const txt = document.createElement('span');
    txt.innerHTML = `${label} <b>${valTxt}</b>`;
    wrap.append(txt, b1, b2);
    return wrap;
  };
  tuneRow.append(
    mkStepper('Спуск:', `${slot.floatDepthMeters.toFixed(1)}м`, () => setSlotDepth(state, view.viewedSlot, slot.floatDepthMeters - 0.2), () => setSlotDepth(state, view.viewedSlot, slot.floatDepthMeters + 0.2)),
    mkStepper('Фр:', `${slot.dragLevel}`, () => setSlotDrag(state, view.viewedSlot, slot.dragLevel - 1), () => setSlotDrag(state, view.viewedSlot, slot.dragLevel + 1)),
  );
  if (onOpenTackleTune) {
    const tuneBtn = document.createElement('button');
    tuneBtn.className = 'rr-inv-step-btn';
    tuneBtn.style.width = '22px';
    tuneBtn.title = 'Тонкая настройка поплавка и скорости катушки';
    tuneBtn.textContent = '🎯';
    tuneBtn.onclick = onOpenTackleTune;
    tuneRow.appendChild(tuneBtn);
  }
  specsBox.append(wlDiv, tuneRow);
  rodCol.append(dots, rodSel, rodCap, rodFrame, specsBox);

  // --- Column 2: 3 Slot Switcher Tabs + 4 Square White Callout Boxes ---
  const slotsCol = buildRigCalloutsColumn({ state, catalogs, view, onStatus, onMutated, onRedraw });

  // --- Column 3: Classic Listbox + Large White Item Preview ---
  const entries = buildTackleListEntries(state, catalogs, slot, view.activeCategory);
  if (!entries.some((e) => e.key === view.selectedKey)) {
    view.selectedKey = entries.find((e) => e.equippedHere)?.key ?? entries[0]?.key ?? '';
  }
  const sel = entries.find((e) => e.key === view.selectedKey) ?? null;

  const listCol = document.createElement('div');
  listCol.className = 'rr-inv-list-col';

  const listbox = document.createElement('div');
  listbox.className = 'rr-inv-listbox';
  if (entries.length === 0) {
    listbox.innerHTML = `<div style="padding:8px;font-size:11px;color:#475569;">В категории «${TACKLE_CATEGORY_LABEL[view.activeCategory]}» пусто.</div>`;
  } else {
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = entry.key === view.selectedKey ? 'rr-inv-list-row selected' : 'rr-inv-list-row';
      const baseTag = entry.equippedHere ? '●' : entry.otherSlotNum ? `сл.#${entry.otherSlotNum}` : entry.qty > 1 ? `×${entry.qty}` : '';
      const tag = entry.shelfLifeLabel ? `⏳${entry.shelfLifeLabel}${baseTag ? ` ${baseTag}` : ''}` : baseTag;
      row.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;">${entry.name}</span><span class="tag">${tag}</span>`;
      row.onclick = () => { view.selectedKey = entry.key; onRedraw(); };
      row.ondblclick = () => {
        equipToSlot(state, view.viewedSlot, categoryToSlotField(entry.category), entry.key);
        onStatus(`Привязано к слоту #${view.viewedSlot + 1}: ${entry.name}.`);
        onMutated();
      };
      listbox.appendChild(row);
    }
  }

  const previewBox = document.createElement('div');
  previewBox.className = 'rr-inv-preview-box';
  if (sel) {
    const art = document.createElement('div');
    art.className = 'rr-inv-preview-art';
    art.innerHTML = renderInventoryPreviewSvg(sel.category, sel.itemId, sel.baitCategory, sel.image, sel.name);

    const meta = document.createElement('div');
    meta.className = 'rr-inv-preview-meta';
    meta.innerHTML = `<b style="color:#0f172a;">${sel.name}</b><span style="color:#475569;">${sel.specLine}</span>`;

    const eqBtn = document.createElement('button');
    eqBtn.className = sel.equippedHere ? 'af-wood-btn' : 'rr-green-btn';
    eqBtn.style.cssText = 'padding:2px 10px;font-size:11px;align-self:center;';
    eqBtn.textContent = sel.equippedHere ? 'Снять со снасти' : '◂ Привязать к удилищу';
    eqBtn.onclick = () => {
      const nextVal = sel.equippedHere ? null : sel.key;
      equipToSlot(state, view.viewedSlot, categoryToSlotField(sel.category), nextVal);
      onStatus(nextVal ? `Привязано: ${sel.name}.` : `Снято: ${sel.name}.`);
      onMutated();
    };
    meta.appendChild(eqBtn);
    previewBox.append(art, meta);
  } else {
    previewBox.innerHTML = '<div style="margin:auto;font-size:11.5px;color:#64748b;text-align:center;">Нет предметов в этой категории.<br/>Загляните в магазин «Клёвый».</div>';
  }
  listCol.append(listbox, previewBox);

  // --- Column 4: Far-Right Tackle Box Switcher, Quantity & Authentic RR 1.6 Help Text ---
  const sideCol = document.createElement('div');
  sideCol.className = 'rr-inv-side-col';

  const cycleCategory = (): void => {
    const idx = TACKLE_CATEGORY_ORDER.indexOf(view.activeCategory);
    view.activeCategory = TACKLE_CATEGORY_ORDER[(idx + 1) % TACKLE_CATEGORY_ORDER.length] ?? 'bait';
    view.selectedKey = '';
    onRedraw();
  };

  const topBox = document.createElement('div');
  topBox.className = 'rr-inv-tackle-top';
  const boxBtn = document.createElement('button');
  boxBtn.className = 'rr-inv-box-btn';
  boxBtn.title = 'Переключить отделение ящика снастей';
  boxBtn.innerHTML = renderTackleBoxIconSvg();
  boxBtn.onclick = cycleCategory;

  const nextBtn = document.createElement('button');
  nextBtn.className = 'rr-inv-next-btn';
  nextBtn.title = 'Следующая категория снастей';
  nextBtn.textContent = '▸';
  nextBtn.onclick = cycleCategory;
  topBox.append(boxBtn, nextBtn);

  const qtyEl = document.createElement('div');
  qtyEl.className = 'rr-inv-qty';
  const statLabel = sel
    ? view.activeCategory === 'bait' || view.activeCategory === 'hook'
      ? `Количество:<br/>${sel.qty}`
      : `Прочность:<br/>${sel.durabilityPct}%`
    : 'Количество:<br/>0';
  qtyEl.innerHTML = `<div style="font-size:10.5px;color:#fef08a;margin-bottom:2px;">${TACKLE_CATEGORY_LABEL[view.activeCategory]}</div>${statLabel}`;

  const helpEl = document.createElement('div');
  helpEl.className = 'rr-inv-help';
  helpEl.textContent =
    'Если в списке отсутствуют некоторые предметы, возможно они уже привязаны к удилищу. Привязанные предметы отображены в маленьких окошках. Двойной клик — привязать.';

  sideCol.append(topBox, qtyEl, helpEl);
  grid.append(rodCol, slotsCol, listCol, sideCol);
  return grid;
}
