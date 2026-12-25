/**
 * Column 1 of the RR 1.6 Inventory Tackle View:
 * Rod dropdown, hybrid Float/Feeder mode switcher, tall rod showcase, "достать",
 * feeder mount selector, and blank physics / weakest-link specs.
 */
import {
  equipToSlot,
  findRodDef,
  getInventoryItem,
  getItemName,
  setSlotDepth,
  setSlotDrag,
  setSlotFeederMount,
  setSlotRigMode,
} from '../core/inventory';
import type { FeederMountType, GameCatalogs, GameState, RigEffectiveStrengths, RigType } from '../core/types';
import { renderVerticalRodSvg } from './inventoryArt';
import type { CalloutColumnState } from './inventoryCallouts';
import { findOtherSlotHolding } from './inventoryHelpers';
import { renderPhotoArtFrame } from './shopArt';

const FEEDER_MOUNT_LABELS: ReadonlyArray<{ id: FeederMountType; label: string; tip: string }> = [
  { id: 'sliding', label: 'Скользящая', tip: 'Универсальная классическая донка' },
  { id: 'paternoster', label: 'Патерностер', tip: '+12% на течении/ракушке, +0.5с окно подсечки, −20% зацепов' },
  { id: 'inline', label: 'Инлайн', tip: 'Деликатный монтаж на иле/стоячей воде: −20% осторожность, +5% засечка' },
  { id: 'method', label: 'Метод-флэт', tip: 'Требует флэт-кормушку: отсекает мелочь, +15% к весу и самоподсечке' },
];

export function buildInventoryRodColumn(params: {
  state: GameState;
  catalogs: GameCatalogs;
  view: CalloutColumnState;
  strengths: RigEffectiveStrengths | null;
  rigType: RigType;
  supportedRigs: readonly RigType[];
  onStatus: (msg: string) => void;
  onTakeRodInHand: (slotIdx: 0 | 1 | 2) => void;
  onOpenTackleTune?: () => void;
  onMutated: () => void;
}): HTMLElement {
  const { state, catalogs, view, strengths, rigType, supportedRigs, onStatus, onTakeRodInHand, onOpenTackleTune, onMutated } = params;
  const slot = state.rigSlots[view.viewedSlot];
  const isSlotBusy = state.rodStates[view.viewedSlot].phase !== 'idle';
  const rodItem = getInventoryItem(state, slot.rodInstanceId);
  const rodDef = rodItem ? findRodDef(catalogs.shop, rodItem.itemId) : null;

  const rodCol = document.createElement('div');
  rodCol.className = 'rr-inv-rod-col';

  const dots = document.createElement('div');
  dots.className = 'rr-inv-dots';
  dots.innerHTML = '<div class="rr-inv-dots-track"></div><div class="rr-inv-dots-arrow">▸</div>';

  const rodSel = document.createElement('select');
  rodSel.className = 'rr-inv-select';
  rodSel.style.gridColumn = '2';
  rodSel.disabled = isSlotBusy;
  if (isSlotBusy) rodSel.title = 'Сначала вымотайте снасть, чтобы сменить удилище';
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
  if (rodDef && rodItem) {
    const shockPct = Math.round((strengths?.shockAbsorption ?? rodDef.shockAbsorption ?? 0.2) * 100);
    rodCap.innerHTML = `<span>До <b>${(rodDef.maxLoadKg * rodItem.durability).toFixed(1)} кг</b> · аморт.${shockPct}%</span><span>${Math.round(rodItem.durability * 100)}%</span>`;
  } else {
    rodCap.innerHTML = '<span>Выберите удилище из списка</span>';
  }

  const rodFrame = document.createElement('div');
  rodFrame.className = 'rr-inv-rod-frame';
  rodFrame.style.gridColumn = '2';

  if (rodDef && supportedRigs.length > 1) {
    const modeBar = document.createElement('div');
    modeBar.className = 'rr-inv-mode-bar';
    for (const m of supportedRigs) {
      const b = document.createElement('button');
      b.className = rigType === m ? 'rr-inv-mode-btn active' : 'rr-inv-mode-btn';
      b.textContent = m === 'float' ? '🎈 Поплавок' : '🔔 Донка';
      b.disabled = isSlotBusy;
      b.title = isSlotBusy
        ? 'Сначала вымотайте снасть, чтобы переключить режим'
        : m === 'float'
          ? 'Оснастить удилище поплавком'
          : 'Переделать в донную снасть (нужно грузило/кормушка)';
      b.onclick = () => {
        if (isSlotBusy) {
          onStatus('Сначала вымотайте снасть, чтобы переключить режим!');
          return;
        }
        setSlotRigMode(state, view.viewedSlot, m);
        view.activeCategory = m === 'feeder' ? 'feeder_weight' : 'float';
        view.selectedKey = '';
        onStatus(m === 'feeder' ? 'Режим «Донка»: привяжите кормушку или грузило!' : 'Режим «Поплавок»: проверьте поплавок и спуск.');
        onMutated();
      };
      modeBar.appendChild(b);
    }
    rodFrame.appendChild(modeBar);
  }

  const rodWhite = document.createElement('div');
  rodWhite.className = 'rr-inv-rod-white';
  if (rodItem && rodDef) {
    const typeRu = rigType === 'float' ? 'Поплавок' : rigType === 'feeder' ? 'Донка/Фидер' : 'Спиннинг';
    const rodVisual = rodDef.image
      ? renderPhotoArtFrame({
          src: rodDef.image,
          alt: rodDef.name,
          frameClass: 'af-art-frame--fill',
          imgClass: 'rr-inv-rod-img',
          fallbackSvg: renderVerticalRodSvg(rodItem.itemId),
        })
      : renderVerticalRodSvg(rodItem.itemId);
    rodWhite.innerHTML = `${rodVisual}<span class="rr-inv-rod-badge">${typeRu} · ${strengths?.castRangeMeters ?? rodDef.castRangeMeters} м</span>`;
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
  if (!strengths) {
    wlDiv.innerHTML = '<span style="color:#fde68a;">Для заброса нужны удилище и леска</span>';
  } else if (rigType === 'float' && !strengths.floatDef) {
    wlDiv.innerHTML = '<span style="color:#fde68a;">⚠ Привяжите поплавок в ячейке справа!</span>';
  } else if (rigType === 'feeder' && !strengths.feederWeightDef) {
    wlDiv.innerHTML = '<span style="color:#fde68a;">⚠ Для донки нужна кормушка или грузило!</span>';
  } else if (strengths.weakestLink === 'rod') {
    wlDiv.innerHTML = '<span style="color:#fecaca;font-weight:800;">⚠ Слабое звено: БЛАНК!</span>';
  } else {
    wlDiv.innerHTML = `<span style="color:#d9f99d;">Слабое звено: <b>${strengths.weakestLink === 'leader' ? 'Поводок' : 'Леска'} ${strengths.effectiveLineBreakKg.toFixed(1)} кг</b> ✓</span>`;
  }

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

  if (rigType === 'feeder') {
    const mSel = document.createElement('select');
    mSel.className = 'rr-inv-mount-select';
    mSel.title = 'Выбор монтажа (вязки) донной снасти';
    for (const m of FEEDER_MOUNT_LABELS) {
      const opt = document.createElement('option');
      opt.value = m.id;
      const locked = m.id === 'method' && !strengths?.feederWeightDef?.allowsMethod;
      opt.disabled = locked;
      opt.textContent = locked ? `${m.label} (флэт)` : m.label;
      if ((strengths?.feederMount ?? slot.feederMount ?? 'sliding') === m.id) opt.selected = true;
      mSel.appendChild(opt);
    }
    mSel.onchange = () => {
      const next = mSel.value as FeederMountType;
      setSlotFeederMount(state, view.viewedSlot, next);
      const meta = FEEDER_MOUNT_LABELS.find((x) => x.id === next);
      onStatus(`Монтаж донки: ${meta?.label ?? next} (${meta?.tip ?? ''}).`);
      onMutated();
    };
    tuneRow.appendChild(mSel);
  } else if (rigType === 'float') {
    tuneRow.appendChild(
      mkStepper('Спуск:', `${slot.floatDepthMeters.toFixed(1)}м`, () => setSlotDepth(state, view.viewedSlot, slot.floatDepthMeters - 0.2), () => setSlotDepth(state, view.viewedSlot, slot.floatDepthMeters + 0.2)),
    );
  } else {
    const spLbl = document.createElement('span');
    spLbl.style.cssText = 'font-size:10px;color:#bbf7d0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    spLbl.textContent = 'Спиннинг · проводка';
    tuneRow.appendChild(spLbl);
  }

  tuneRow.appendChild(
    mkStepper('Фр:', `${slot.dragLevel}`, () => setSlotDrag(state, view.viewedSlot, slot.dragLevel - 1), () => setSlotDrag(state, view.viewedSlot, slot.dragLevel + 1)),
  );
  if (onOpenTackleTune) {
    const tuneBtn = document.createElement('button');
    tuneBtn.className = 'rr-inv-step-btn';
    tuneBtn.style.width = '20px';
    tuneBtn.title = 'Тонкая настройка спуска и скорости катушки';
    tuneBtn.textContent = '🎯';
    tuneBtn.onclick = onOpenTackleTune;
    tuneRow.appendChild(tuneBtn);
  }
  specsBox.append(wlDiv, tuneRow);
  rodCol.append(dots, rodSel, rodCap, rodFrame, specsBox);
  return rodCol;
}
