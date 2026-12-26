/**
 * Column 2 of the RR 1.6 Modular Inventory Tackle View:
 * 3-slot quick switcher tabs + context-aware callout boxes per rig type:
 * - Float:  Float | Hook | Line+Leader | Bait | Reel
 * - Feeder: Weight/Cage | Alarm+FeederGum | Line+Leader | Hook+Bait | Reel
 * - Spin:   Lure | Line+Leader | Reel
 */
import {
  equipToSlot,
  findBaitDef,
  findBiteAlarmDef,
  findFeederGumDef,
  findFeederWeightDef,
  findFloatDef,
  findHookOrToolDef,
  findLeaderDef,
  findLineDef,
  findReelDef,
  getInventoryItem,
} from '../core/inventory';
import type { GameCatalogs, GameState, RigType } from '../core/types';
import { renderBaitVisual } from './hud/baitPlateArt';
import { renderSmallHookSvg, renderSmallReelSvg } from './inventoryArt';
import {
  categoryToSlotField,
  countBaitTotal,
  TACKLE_CATEGORY_LABEL,
  type TackleBoxCategory,
} from './inventoryHelpers';
import { renderRigPartSvg } from './rigPartsArt';
import { renderPhotoArtFrame } from './shopArt';

export interface CalloutColumnState {
  viewedSlot: 0 | 1 | 2;
  activeCategory: TackleBoxCategory;
  selectedKey: string;
}

export function buildRigCalloutsColumn(params: {
  state: GameState;
  catalogs: GameCatalogs;
  rigType: RigType;
  view: CalloutColumnState;
  onStatus: (msg: string) => void;
  onMutated: () => void;
  onRedraw: () => void;
}): HTMLElement {
  const { state, catalogs, rigType, view, onStatus, onMutated, onRedraw } = params;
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
    btn.onclick = () => { view.viewedSlot = idx; view.selectedKey = ''; onRedraw(); };
    slotTabs.appendChild(btn);
  }

  const stack = document.createElement('div');
  stack.className = `rr-inv-boxes-stack rr-inv-boxes--${rigType === 'spin' ? '3' : '5'}`;

  const selectCat = (cat: TackleBoxCategory): void => {
    view.activeCategory = cat;
    view.selectedKey = '';
    onRedraw();
  };

  const addDetach = (parent: HTMLElement, cat: TackleBoxCategory): void => {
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

  const makeBox = (active: boolean, onClick: () => void): { box: HTMLElement; inner: HTMLElement } => {
    const box = document.createElement('div');
    box.className = active ? 'rr-inv-callout active' : 'rr-inv-callout';
    box.onclick = onClick;
    const inner = document.createElement('div');
    inner.className = 'rr-inv-callout-inner';
    box.appendChild(inner);
    return { box, inner };
  };

  const makeStrip = (cat: TackleBoxCategory, labelHtml: string, hasItem: boolean, title: string): HTMLElement => {
    const strip = document.createElement('div');
    strip.className = view.activeCategory === cat ? 'rr-inv-leader-strip active' : 'rr-inv-leader-strip';
    strip.title = title;
    strip.innerHTML = labelHtml;
    strip.onclick = (e) => { e.stopPropagation(); selectCat(cat); };
    if (hasItem) {
      const lx = document.createElement('span');
      lx.textContent = '×';
      lx.style.cssText = 'color:#b91c1c;font-weight:900;padding:0 2px;';
      lx.onclick = (e) => {
        e.stopPropagation();
        equipToSlot(state, view.viewedSlot, categoryToSlotField(cat), null);
        onStatus(`Снято: ${TACKLE_CATEGORY_LABEL[cat].toLowerCase()}.`);
        onMutated();
      };
      strip.appendChild(lx);
    }
    return strip;
  };

  // Shared Box: Line + Leader
  const buildLineBox = (): HTMLElement => {
    const { box, inner } = makeBox(view.activeCategory === 'line' || view.activeCategory === 'leader', () => selectCat('line'));
    inner.style.padding = '0';
    const lineItem = getInventoryItem(state, slot.lineInstanceId);
    const lineDef = lineItem ? findLineDef(catalogs.shop, lineItem.itemId) : null;
    const top = document.createElement('div');
    top.className = 'rr-inv-line-text';
    top.style.cssText = 'flex:1;display:flex;flex-direction:column;justify-content:center;width:100%;';
    if (lineItem && lineDef) {
      top.innerHTML = `<div>Леска ${(lineDef.breakLoadKg * lineItem.durability).toFixed(1)}кг</div><div style="font-size:9px;font-weight:600;">${lineDef.diameterMm}мм · ${Math.round(lineItem.durability * 100)}%</div>`;
      addDetach(inner, 'line');
    } else {
      top.innerHTML = '<span style="font-size:10px;color:#94a3b8;font-weight:400;">Леска</span>';
    }
    const leaderItem = getInventoryItem(state, slot.leaderInstanceId);
    const leaderDef = leaderItem ? findLeaderDef(catalogs.shop, leaderItem.itemId) : null;
    const strip = makeStrip(
      'leader',
      leaderItem && leaderDef
        ? `<span>Пов: ${leaderDef.breakLoadKg}кг${leaderDef.antiBiteOff ? '🛡' : ''}</span>`
        : '<span style="color:#64748b;">+ поводок</span>',
      Boolean(leaderItem),
      'Выбрать поводок',
    );
    inner.append(top, strip);
    return box;
  };

  const calloutArt = (image: string | undefined, alt: string, fallbackSvg: string, boxEl?: HTMLElement): string => {
    if (!image) return fallbackSvg;
    if (boxEl) boxEl.style.padding = '0';
    return renderPhotoArtFrame({
      src: image, alt, frameClass: 'af-art-frame--fill', imgClass: 'rr-inv-callout-img', fallbackSvg,
    });
  };

  // Shared Box: Reel
  const buildReelBox = (): HTMLElement => {
    const { box, inner } = makeBox(view.activeCategory === 'reel', () => selectCat('reel'));
    const reelItem = getInventoryItem(state, slot.reelInstanceId);
    const reelDef = reelItem ? findReelDef(catalogs.shop, reelItem.itemId) : null;
    if (reelItem && reelDef) {
      const vis = calloutArt(reelDef.image, reelDef.name, renderSmallReelSvg(reelItem.itemId), inner);
      inner.innerHTML = `${vis}<div class="rr-inv-callout-cap">${reelDef.dragPowerKg}кг · ${Math.round(reelItem.durability * 100)}%</div>`;
      addDetach(inner, 'reel');
    } else {
      inner.innerHTML = '<span style="font-size:10px;color:#94a3b8;">Катушка</span>';
    }
    return box;
  };

  // Shared Box: Bait / Lure
  const buildBaitBox = (labelEmpty: string, withHookStrip = false): HTMLElement => {
    const { box, inner } = makeBox(
      view.activeCategory === 'bait' || (withHookStrip && view.activeCategory === 'hook'),
      () => selectCat('bait'),
    );
    inner.style.padding = '0';
    const baitDef = slot.baitItemId ? findBaitDef(catalogs.shop, slot.baitItemId) : null;
    const baitQty = slot.baitItemId ? countBaitTotal(state, slot.baitItemId) : 0;
    const validForRig = baitDef && (rigType === 'spin' ? baitDef.category === 'lure' : baitDef.category !== 'lure');
    const top = document.createElement('div');
    top.style.cssText = 'flex:1;width:100%;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;';
    if (slot.baitItemId && baitDef && validForRig && baitQty > 0) {
      top.innerHTML = `${renderBaitVisual(baitDef, 'callout')}<div class="rr-inv-callout-cap">${baitDef.name.split(' ')[0]} ×${baitQty}</div>`;
      addDetach(top, 'bait');
    } else {
      top.innerHTML = `<span style="font-size:10px;color:#94a3b8;">${labelEmpty}</span>`;
    }
    inner.appendChild(top);
    if (withHookStrip) {
      const hookItem = getInventoryItem(state, slot.hookInstanceId);
      const hookDef = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId) : null;
      inner.appendChild(
        makeStrip(
          'hook',
          hookItem && hookDef ? `<span>Кр: №${hookDef.size ?? '?'} ×${hookItem.quantity}</span>` : '<span style="color:#64748b;">+ крючок</span>',
          Boolean(hookItem),
          'Выбрать крючок',
        ),
      );
    }
    return box;
  };

  if (rigType === 'spin') {
    stack.append(buildBaitBox('Приманка (блесна)', false), buildLineBox(), buildReelBox());
  } else if (rigType === 'feeder') {
    // Box 1: Feeder Weight / Cage
    const fwBox = makeBox(view.activeCategory === 'feeder_weight', () => selectCat('feeder_weight'));
    const fwItem = getInventoryItem(state, slot.feederWeightInstanceId ?? null);
    const fwDef = fwItem ? findFeederWeightDef(catalogs.shop, fwItem.itemId) : null;
    if (fwItem && fwDef) {
      const vis = calloutArt(fwDef.image, fwDef.name, renderRigPartSvg('feeder_weight', fwDef.id, true) ?? '', fwBox.inner);
      fwBox.inner.innerHTML = `${vis}<div class="rr-inv-callout-cap">${fwDef.weightGrams}г · ${fwDef.isCage ? 'Корм.' : 'Груз'}</div>`;
      addDetach(fwBox.inner, 'feeder_weight');
    } else {
      fwBox.inner.innerHTML = '<span style="font-size:10px;color:#b45309;font-weight:700;">+ Кормушка / Груз</span>';
    }

    // Box 2: Bite Alarm + Feeder Gum strip
    const alBox = makeBox(view.activeCategory === 'bite_alarm' || view.activeCategory === 'feeder_gum', () => selectCat('bite_alarm'));
    alBox.inner.style.padding = '0';
    const alItem = getInventoryItem(state, slot.biteAlarmInstanceId ?? null);
    const alDef = alItem ? findBiteAlarmDef(catalogs.shop, alItem.itemId) : null;
    const alTop = document.createElement('div');
    alTop.style.cssText = 'flex:1;width:100%;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;';
    if (alItem && alDef) {
      const vis = calloutArt(alDef.image, alDef.name, renderRigPartSvg('bite_alarm', alDef.id, true) ?? '');
      alTop.innerHTML = `${vis}<div class="rr-inv-callout-cap">${alDef.soundStyle === 'electronic' ? 'LED Сигн.' : 'Бубенчик'}</div>`;
      addDetach(alTop, 'bite_alarm');
    } else {
      alTop.innerHTML = '<span style="font-size:9.5px;color:#64748b;">Колокольчик</span>';
    }
    const gumItem = getInventoryItem(state, slot.feederGumInstanceId ?? null);
    const gumDef = gumItem ? findFeederGumDef(catalogs.shop, gumItem.itemId) : null;
    alBox.inner.append(
      alTop,
      makeStrip(
        'feeder_gum',
        gumItem && gumDef ? `<span>Гам +${Math.round(gumDef.shockAbsorptionBonus * 100)}%</span>` : '<span style="color:#64748b;">+ фидергам</span>',
        Boolean(gumItem),
        'Установить фидергам (амортизатор)',
      ),
    );

    stack.append(fwBox.box, alBox.box, buildLineBox(), buildBaitBox('Наживка', true), buildReelBox());
  } else {
    // Float rig: Float | Hook | Line+Leader | Bait | Reel
    const flBox = makeBox(view.activeCategory === 'float', () => selectCat('float'));
    const flItem = getInventoryItem(state, slot.floatInstanceId ?? null);
    const flDef = flItem ? findFloatDef(catalogs.shop, flItem.itemId) : null;
    if (flItem && flDef) {
      const vis = calloutArt(flDef.image, flDef.name, renderRigPartSvg('float', flDef.id, true) ?? '', flBox.inner);
      flBox.inner.innerHTML = `${vis}<div class="rr-inv-callout-cap">${flDef.name.split(' ')[0]}${flDef.nightVisibility >= 0.9 ? ' 🌙' : ''}</div>`;
      addDetach(flBox.inner, 'float');
    } else {
      flBox.inner.innerHTML = '<span style="font-size:10px;color:#b45309;font-weight:700;">+ Поплавок</span>';
    }

    const hkBox = makeBox(view.activeCategory === 'hook', () => selectCat('hook'));
    const hkItem = getInventoryItem(state, slot.hookInstanceId);
    const hkDef = hkItem ? findHookOrToolDef(catalogs.shop, hkItem.itemId) : null;
    if (hkItem && hkDef) {
      const vis = calloutArt(hkDef.image, hkDef.name, renderSmallHookSvg(hkItem.itemId), hkBox.inner);
      hkBox.inner.innerHTML = `${vis}<div class="rr-inv-callout-cap">№${hkDef.size ?? '?'} ×${hkItem.quantity}</div>`;
      addDetach(hkBox.inner, 'hook');
    } else {
      hkBox.inner.innerHTML = '<span style="font-size:10px;color:#94a3b8;">Крючок</span>';
    }

    stack.append(flBox.box, hkBox.box, buildLineBox(), buildBaitBox('Наживка', false), buildReelBox());
  }

  col.append(slotTabs, stack);
  return col;
}
