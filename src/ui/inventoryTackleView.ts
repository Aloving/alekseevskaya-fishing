/**
 * Russian Fishing 1.6 Classic 4-Column Modular Tackle Assembly View.
 * Coordinates Rod column, context-aware Callout boxes, Item listbox/preview, and Tackle box sidebar.
 */
import {
  computeRigStrengths,
  equipToSlot,
  findRodDef,
  getInventoryItem,
  resolveEffectiveRigType,
} from '../core/inventory';
import type { GameCatalogs, GameState, RigType } from '../core/types';
import { renderInventoryPreviewSvg, renderTackleBoxIconSvg } from './inventoryArt';
import { buildRigCalloutsColumn, type CalloutColumnState } from './inventoryCallouts';
import {
  buildTackleListEntries,
  categoryToSlotField,
  getCategoryOrderForRig,
  TACKLE_CATEGORY_LABEL,
} from './inventoryHelpers';
import { buildInventoryRodColumn } from './inventoryRodCol';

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
  const supportedRigs: readonly RigType[] = rodDef?.supportedRigs?.length
    ? rodDef.supportedRigs
    : rodDef
      ? [rodDef.type]
      : ['float'];
  const rigType: RigType = strengths?.rigType ?? resolveEffectiveRigType(slot, rodDef?.type ?? 'float', supportedRigs);
  const allowedCats = getCategoryOrderForRig(rigType);
  if (!allowedCats.includes(view.activeCategory)) {
    view.activeCategory = allowedCats[0] ?? 'bait';
    view.selectedKey = '';
  }

  const grid = document.createElement('div');
  grid.className = 'rr-inv-tackle-grid';

  const rodCol = buildInventoryRodColumn({
    state, catalogs, view, strengths, rigType, supportedRigs,
    onStatus, onTakeRodInHand, onOpenTackleTune, onMutated,
  });

  const slotsCol = buildRigCalloutsColumn({ state, catalogs, rigType, view, onStatus, onMutated, onRedraw });

  const entries = buildTackleListEntries(state, catalogs, slot, view.activeCategory, rigType);
  if (!entries.some((e) => e.key === view.selectedKey)) {
    view.selectedKey = entries.find((e) => e.equippedHere)?.key ?? entries[0]?.key ?? '';
  }
  const sel = entries.find((e) => e.key === view.selectedKey) ?? null;

  const listCol = document.createElement('div');
  listCol.className = 'rr-inv-list-col';

  const catLabel = view.activeCategory === 'bait' && rigType === 'spin'
    ? 'Приманки (спиннинг)'
    : TACKLE_CATEGORY_LABEL[view.activeCategory];

  const listbox = document.createElement('div');
  listbox.className = 'rr-inv-listbox';
  if (entries.length === 0) {
    listbox.innerHTML = `<div style="padding:8px;font-size:11px;color:#475569;">В категории «${catLabel}» пусто. Загляните в магазин «Клёвый»!</div>`;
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

  const sideCol = document.createElement('div');
  sideCol.className = 'rr-inv-side-col';

  const cycleCategory = (): void => {
    const idx = allowedCats.indexOf(view.activeCategory);
    view.activeCategory = allowedCats[(idx + 1) % allowedCats.length] ?? allowedCats[0] ?? 'bait';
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
  const qtyCats = new Set(['bait', 'hook', 'float', 'feeder_weight', 'bite_alarm', 'feeder_gum']);
  const statLabel = sel
    ? qtyCats.has(view.activeCategory)
      ? `Количество:<br/>${sel.qty}`
      : `Прочность:<br/>${sel.durabilityPct}%`
    : 'Количество:<br/>0';
  qtyEl.innerHTML = `<div style="font-size:10.5px;color:#fef08a;margin-bottom:2px;">${catLabel}</div>${statLabel}`;

  const helpEl = document.createElement('div');
  helpEl.className = 'rr-inv-help';
  helpEl.textContent =
    rigType === 'feeder'
      ? 'Донка: привяжите кормушку/груз, выберите монтаж (Патерностер/Инлайн/Метод), добавьте колокольчик и фидергам.'
      : rigType === 'spin'
        ? 'Спиннинг: достаточно удилища, катушки, лески, поводка (от щуки) и приманки (силикон, блесна, воблер).'
        : 'Нажмите на любую ячейку слева или двойной клик по предмету в списке, чтобы привязать к удилищу.';

  sideCol.append(topBox, qtyEl, helpEl);
  grid.append(rodCol, slotsCol, listCol, sideCol);
  return grid;
}
