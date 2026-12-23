/**
 * Column 2 of the RR 1.6 Inventory Tackle View:
 * 3-slot quick switcher tabs + 4 classic white callout boxes pointing to the rod
 * (Hook, Line + Leader strip, Bait, Reel).
 */
import {
  equipToSlot,
  findBaitDef,
  findHookOrToolDef,
  findLeaderDef,
  findLineDef,
  findReelDef,
  getInventoryItem,
} from '../core/inventory';
import type { GameCatalogs, GameState } from '../core/types';
import { renderBaitVisual } from './hud/baitPlateArt';
import { renderSmallHookSvg, renderSmallReelSvg } from './inventoryArt';
import {
  categoryToSlotField,
  countBaitTotal,
  TACKLE_CATEGORY_LABEL,
  type TackleBoxCategory,
} from './inventoryHelpers';

export interface CalloutColumnState {
  viewedSlot: 0 | 1 | 2;
  activeCategory: TackleBoxCategory;
  selectedKey: string;
}

export function buildRigCalloutsColumn(params: {
  state: GameState;
  catalogs: GameCatalogs;
  view: CalloutColumnState;
  onStatus: (msg: string) => void;
  onMutated: () => void;
  onRedraw: () => void;
}): HTMLElement {
  const { state, catalogs, view, onStatus, onMutated, onRedraw } = params;
  const slot = state.rigSlots[view.viewedSlot];

  const col = document.createElement('div');
  col.className = 'rr-inv-slots-col';

  const slotTabs = document.createElement('div');
  slotTabs.className = 'rr-inv-slot-tabs';
  for (const idx of [0, 1, 2] as const) {
    const btn = document.createElement('button');
    btn.className = idx === view.viewedSlot ? 'rr-inv-slot-tab viewing' : 'rr-inv-slot-tab';
    const inWater = state.rodStates[idx].phase !== 'idle';
    btn.title = `Удочка #${idx + 1}${idx === state.activeSlotIndex ? ' (в руках)' : ''}${inWater ? ' · заброшена' : ''}`;
    btn.innerHTML = `#${idx + 1}${idx === state.activeSlotIndex ? '<span class="in-hand"></span>' : ''}`;
    btn.onclick = () => {
      view.viewedSlot = idx;
      view.selectedKey = '';
      onRedraw();
    };
    slotTabs.appendChild(btn);
  }

  const stack = document.createElement('div');
  stack.className = 'rr-inv-boxes-stack';

  const selectCategory = (cat: TackleBoxCategory): void => {
    view.activeCategory = cat;
    view.selectedKey = '';
    onRedraw();
  };

  const addDetachBtn = (parent: HTMLElement, cat: TackleBoxCategory): void => {
    const x = document.createElement('button');
    x.className = 'rr-inv-detach';
    x.textContent = '×';
    x.title = 'Снять со снасти';
    x.onclick = (e) => {
      e.stopPropagation();
      equipToSlot(state, view.viewedSlot, categoryToSlotField(cat), null);
      onStatus(`Снято: ${TACKLE_CATEGORY_LABEL[cat].toLowerCase()}.`);
      onMutated();
    };
    parent.appendChild(x);
  };

  // Box 1: Hook
  const hookBox = document.createElement('div');
  hookBox.className = view.activeCategory === 'hook' ? 'rr-inv-callout active' : 'rr-inv-callout';
  hookBox.onclick = () => selectCategory('hook');
  const hookIn = document.createElement('div');
  hookIn.className = 'rr-inv-callout-inner';
  const hookItem = getInventoryItem(state, slot.hookInstanceId);
  const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
  if (hookItem && hookDef) {
    const hookVisual = hookDef.image
      ? `<img src="${hookDef.image}" alt="${hookDef.name.replace(/"/g, '&quot;')}" class="rr-inv-callout-img" loading="lazy" />`
      : renderSmallHookSvg(hookItem.itemId);
    if (hookDef.image) hookIn.style.padding = '0';
    hookIn.innerHTML = `${hookVisual}<div class="rr-inv-callout-cap">№${hookDef.size ?? '?'} ×${hookItem.quantity}</div>`;
    addDetachBtn(hookIn, 'hook');
  } else {
    hookIn.innerHTML = '<span style="font-size:10.5px;color:#94a3b8;">Крючок</span>';
  }
  hookBox.appendChild(hookIn);

  // Box 2: Line + Leader strip
  const lineBox = document.createElement('div');
  const lineActive = view.activeCategory === 'line' || view.activeCategory === 'leader';
  lineBox.className = lineActive ? 'rr-inv-callout active' : 'rr-inv-callout';
  lineBox.onclick = () => selectCategory('line');
  const lineIn = document.createElement('div');
  lineIn.className = 'rr-inv-callout-inner';
  lineIn.style.padding = '0';
  const lineItem = getInventoryItem(state, slot.lineInstanceId);
  const lineDef = lineItem ? findLineDef(catalogs.shop, lineItem.itemId) : null;
  const lineTop = document.createElement('div');
  lineTop.className = 'rr-inv-line-text';
  lineTop.style.cssText = 'flex:1;display:flex;flex-direction:column;justify-content:center;width:100%;';
  if (lineItem && lineDef) {
    lineTop.innerHTML = `<div>Леска ${(lineDef.breakLoadKg * lineItem.durability).toFixed(1)}кг</div><div style="font-size:9.5px;font-weight:600;">${lineDef.diameterMm}мм · ${Math.round(lineItem.durability * 100)}%</div>`;
    addDetachBtn(lineIn, 'line');
  } else {
    lineTop.innerHTML = '<span style="font-size:10.5px;color:#94a3b8;font-weight:400;">Леска</span>';
  }
  const leaderStrip = document.createElement('div');
  leaderStrip.className = view.activeCategory === 'leader' ? 'rr-inv-leader-strip active' : 'rr-inv-leader-strip';
  const leaderItem = getInventoryItem(state, slot.leaderInstanceId);
  const leaderDef = leaderItem ? findLeaderDef(catalogs.shop, leaderItem.itemId) : null;
  leaderStrip.title = 'Нажмите, чтобы выбрать поводок';
  leaderStrip.innerHTML = leaderItem && leaderDef
    ? `<span>Пов: ${leaderDef.breakLoadKg}кг${leaderDef.antiBiteOff ? '🛡' : ''}</span>`
    : '<span style="color:#64748b;">+ поводок</span>';
  leaderStrip.onclick = (e) => { e.stopPropagation(); selectCategory('leader'); };
  if (leaderItem) {
    const lx = document.createElement('span');
    lx.textContent = '×';
    lx.style.cssText = 'color:#b91c1c;font-weight:900;padding:0 2px;';
    lx.title = 'Снять поводок';
    lx.onclick = (e) => {
      e.stopPropagation();
      equipToSlot(state, view.viewedSlot, 'leaderInstanceId', null);
      onStatus('Поводок снят.');
      onMutated();
    };
    leaderStrip.appendChild(lx);
  }
  lineIn.append(lineTop, leaderStrip);
  lineBox.appendChild(lineIn);

  // Box 3: Bait
  const baitBox = document.createElement('div');
  baitBox.className = view.activeCategory === 'bait' ? 'rr-inv-callout active' : 'rr-inv-callout';
  baitBox.onclick = () => selectCategory('bait');
  const baitIn = document.createElement('div');
  baitIn.className = 'rr-inv-callout-inner';
  const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
  const baitQty = slot.baitItemId ? countBaitTotal(state, slot.baitItemId) : 0;
  if (slot.baitItemId && baitDef && baitQty > 0) {
    baitIn.style.padding = '0';
    baitIn.innerHTML = `${renderBaitVisual(baitDef, 'callout')}<div class="rr-inv-callout-cap">${baitDef.name.split(' ')[0]} ×${baitQty}</div>`;
    addDetachBtn(baitIn, 'bait');
  } else {
    baitIn.innerHTML = '<span style="font-size:10.5px;color:#94a3b8;">Наживка</span>';
  }
  baitBox.appendChild(baitIn);

  // Box 4: Reel
  const reelBox = document.createElement('div');
  reelBox.className = view.activeCategory === 'reel' ? 'rr-inv-callout active' : 'rr-inv-callout';
  reelBox.onclick = () => selectCategory('reel');
  const reelIn = document.createElement('div');
  reelIn.className = 'rr-inv-callout-inner';
  const reelItem = getInventoryItem(state, slot.reelInstanceId);
  const reelDef = reelItem ? findReelDef(catalogs.shop, reelItem.itemId) : null;
  if (reelItem && reelDef) {
    const reelVisual = reelDef.image
      ? `<img src="${reelDef.image}" alt="${reelDef.name.replace(/"/g, '&quot;')}" class="rr-inv-callout-img" loading="lazy" />`
      : renderSmallReelSvg(reelItem.itemId);
    if (reelDef.image) reelIn.style.padding = '0';
    reelIn.innerHTML = `${reelVisual}<div class="rr-inv-callout-cap">${reelDef.dragPowerKg}кг · ${Math.round(reelItem.durability * 100)}%</div>`;
    addDetachBtn(reelIn, 'reel');
  } else {
    reelIn.innerHTML = '<span style="font-size:10.5px;color:#94a3b8;">Катушка</span>';
  }
  reelBox.appendChild(reelIn);

  stack.append(hookBox, lineBox, baitBox, reelBox);
  col.append(slotTabs, stack);
  return col;
}
