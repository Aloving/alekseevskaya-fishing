/**
 * Russian Fishing 1.6 Float Depth & Reel Speed / Drag Tuning Modal:
 * Interactive water-column float cutaway SVG + precision depth controls ("По дну", ±0.1/±0.5 м),
 * plus Reel Retrieve Speed (1..5) and Friction Drag (1..10) tuning with Weakest Link feedback.
 */
import {
  computeRigStrengths,
  findReelDef,
  getInventoryItem,
  setSlotDepth,
  setSlotDrag,
  setSlotRetrieveSpeed,
} from '../core/inventory';
import type { GameCatalogs, GameState } from '../core/types';

const SPEED_LABELS = ['', 'Очень медл.', 'Медленная', 'Средняя', 'Быстрая', 'Скоростная'];

function renderFloatDepthDiagram(floatDepth: number, spotDepth: number): string {
  const maxDepth = Math.max(spotDepth, floatDepth, 3.0);
  const surfY = 38;
  const botY = 174;
  const pxPerM = (botY - surfY) / maxDepth;
  const spotY = Math.min(botY, surfY + spotDepth * pxPerM);
  const hookY = Math.min(spotY - 4, surfY + floatDepth * pxPerM);
  const onBottom = floatDepth >= spotDepth - 0.08;

  return `<svg viewBox="0 0 210 198" width="205" height="192">
    <rect x="0" y="0" width="210" height="${surfY}" fill="#dbeafe"/>
    <rect x="0" y="${surfY}" width="210" height="${198 - surfY}" fill="#0c4a6e"/>
    <path d="M0 ${spotY} Q52 ${spotY - 5} 105 ${spotY} T210 ${spotY} L210 198 L0 198 Z" fill="#92400e"/>
    <line x1="0" y1="${surfY}" x2="210" y2="${surfY}" stroke="#7dd3fc" stroke-width="2"/>
    <!-- Float bobber -->
    <line x1="105" y1="${surfY - 22}" x2="105" y2="${surfY + 12}" stroke="#ef4444" stroke-width="3.5" stroke-linecap="round"/>
    <ellipse cx="105" cy="${surfY + 2}" rx="6.5" ry="11" fill="#fef08a" stroke="#1e293b" stroke-width="1.5"/>
    <line x1="105" y1="${surfY + 13}" x2="105" y2="${hookY}" stroke="#e2e8f0" stroke-width="1.5" stroke-dasharray="3 2"/>
    <!-- Sinker & Hook -->
    <circle cx="105" cy="${Math.max(surfY + 20, hookY - 14)}" r="3.5" fill="#94a3b8" stroke="#0f172a"/>
    <path d="M105 ${hookY} L105 ${hookY + 7} C105 ${hookY + 12} 113 ${hookY + 12} 113 ${hookY + 6}" fill="none" stroke="#facc15" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="111" cy="${hookY + 9}" r="3.2" fill="#ef4444"/>
    <!-- Depth labels -->
    <text x="10" y="24" font-size="11" font-weight="800" fill="#1e3a5f">Поверхность (0.0 м)</text>
    <text x="122" y="${Math.max(surfY + 24, hookY + 4)}" font-size="11" font-weight="800" fill="#fef08a">Крючок: ${floatDepth.toFixed(1)} м</text>
    <text x="10" y="${Math.min(191, spotY + 16)}" font-size="11" font-weight="800" fill="#fef3c7">Дно: ${spotDepth.toFixed(1)} м${onBottom ? ' (у дна)' : ''}</text>
  </svg>`;
}

export function openTackleTuneModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, onChange, onClose } = params;
  let slotIdx: 0 | 1 | 2 = state.activeSlotIndex;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal rr-modal';
  modal.style.width = 'min(740px, 100%)';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.innerHTML = '<h3>🎯 Настройка поплавка и скорости катушки</h3>';
  const exitBtn = document.createElement('button');
  exitBtn.className = 'rr-green-btn';
  exitBtn.textContent = 'Готово ▸';
  header.appendChild(exitBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function render(): void {
    body.innerHTML = '';
    const slot = state.rigSlots[slotIdx];
    const rs = state.rodStates[slotIdx];
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    const reelItem = getInventoryItem(state, slot.reelInstanceId);
    const reelDef = reelItem ? findReelDef(catalogs.shop, reelItem.itemId) : null;
    const spotDepth = rs.waterDepthAtCast > 0.2 ? rs.waterDepthAtCast : 2.6;
    const speedLvl = slot.retrieveSpeedLevel ?? 3;
    const effSpeed = (reelDef?.retrieveSpeedMps ?? 1.0) * (0.55 + speedLvl * 0.15);

    // Slot switcher tabs
    const tabs = document.createElement('div');
    tabs.className = 'af-row';
    for (const idx of [0, 1, 2] as const) {
      const b = document.createElement('button');
      b.className = idx === slotIdx ? 'rr-green-btn' : 'af-wood-btn';
      b.textContent = `Удочка #${idx + 1}${idx === state.activeSlotIndex ? ' (активная)' : ''}`;
      b.onclick = () => { slotIdx = idx; render(); };
      tabs.appendChild(b);
    }
    body.appendChild(tabs);

    const grid = document.createElement('div');
    grid.className = 'af-grid-2';

    // Left: Float & Depth Panel
    const floatPanel = document.createElement('div');
    floatPanel.className = 'rr-panel';
    floatPanel.innerHTML = `<h4>🎈 Глубина спуска поплавка: ${slot.floatDepthMeters.toFixed(1)} м</h4>`;

    const diagram = document.createElement('div');
    diagram.className = 'rr-showcase';
    diagram.style.padding = '4px';
    diagram.innerHTML = renderFloatDepthDiagram(slot.floatDepthMeters, spotDepth);

    const depthRange = document.createElement('input');
    depthRange.type = 'range';
    depthRange.min = '0.2';
    depthRange.max = '7.5';
    depthRange.step = '0.1';
    depthRange.value = String(slot.floatDepthMeters);
    depthRange.oninput = () => {
      setSlotDepth(state, slotIdx, parseFloat(depthRange.value));
      onChange();
      render();
    };

    const depthBtns = document.createElement('div');
    depthBtns.className = 'af-row';
    for (const delta of [-0.5, -0.1, 0.1, 0.5]) {
      const b = document.createElement('button');
      b.className = 'af-wood-btn';
      b.textContent = delta > 0 ? `+${delta} м` : `${delta} м`;
      b.onclick = () => {
        setSlotDepth(state, slotIdx, slot.floatDepthMeters + delta);
        onChange();
        render();
      };
      depthBtns.appendChild(b);
    }
    const bottomBtn = document.createElement('button');
    bottomBtn.className = 'rr-green-btn';
    bottomBtn.textContent = `По дну (${spotDepth.toFixed(1)} м)`;
    bottomBtn.onclick = () => {
      setSlotDepth(state, slotIdx, spotDepth);
      onChange();
      render();
    };
    depthBtns.appendChild(bottomBtn);
    floatPanel.append(diagram, depthRange, depthBtns);

    // Right: Reel Speed & Drag Panel
    const reelPanel = document.createElement('div');
    reelPanel.className = 'rr-panel';
    reelPanel.innerHTML = `
      <h4>⚙️ Катушка: ${reelDef?.name ?? 'Без катушки'}</h4>
      <div style="font-size:11.5px;color:#ecfccb;">
        Скорость подмотки: <b style="color:#fef08a;">${speedLvl}/5 (${SPEED_LABELS[speedLvl]}) · ${effSpeed.toFixed(2)} м/с</b>
      </div>
    `;

    const speedRow = document.createElement('div');
    speedRow.className = 'af-row';
    for (const lvl of [1, 2, 3, 4, 5]) {
      const b = document.createElement('button');
      b.className = lvl === speedLvl ? 'rr-green-btn' : 'af-wood-btn';
      b.style.flex = '1';
      b.textContent = `${lvl}`;
      b.title = SPEED_LABELS[lvl] ?? '';
      b.onclick = () => {
        setSlotRetrieveSpeed(state, slotIdx, lvl);
        onChange();
        render();
      };
      speedRow.appendChild(b);
    }

    const dragInfo = document.createElement('div');
    dragInfo.style.cssText = 'font-size:11.5px;color:#ecfccb;margin-top:8px;';
    const dragKg = (strengths?.reelDragMaxKg ?? 2.0) * (slot.dragLevel / 10);
    dragInfo.innerHTML = `Фрикционный тормоз: <b style="color:#fef08a;">${slot.dragLevel}/10 (~${dragKg.toFixed(1)} кг)</b>`;

    const dragRange = document.createElement('input');
    dragRange.type = 'range';
    dragRange.min = '1';
    dragRange.max = '10';
    dragRange.step = '1';
    dragRange.value = String(slot.dragLevel);
    dragRange.oninput = () => {
      setSlotDrag(state, slotIdx, parseInt(dragRange.value, 10));
      onChange();
      render();
    };

    const dragBtns = document.createElement('div');
    dragBtns.className = 'af-row';
    const softBtn = document.createElement('button');
    softBtn.className = 'af-wood-btn';
    softBtn.textContent = 'Мягкий (3)';
    softBtn.onclick = () => { setSlotDrag(state, slotIdx, 3); onChange(); render(); };
    const medBtn = document.createElement('button');
    medBtn.className = 'af-wood-btn';
    medBtn.textContent = 'Средний (6)';
    medBtn.onclick = () => { setSlotDrag(state, slotIdx, 6); onChange(); render(); };
    const hardBtn = document.createElement('button');
    hardBtn.className = 'af-wood-btn';
    hardBtn.textContent = 'Жёсткий (9)';
    hardBtn.onclick = () => { setSlotDrag(state, slotIdx, 9); onChange(); render(); };
    dragBtns.append(softBtn, medBtn, hardBtn);

    const tip = document.createElement('div');
    tip.style.cssText =
      'margin-top:auto;padding:8px;border-radius:5px;background:rgba(30,20,10,0.75);border:1px solid #8a5e32;font-size:11px;color:#fef3c7;line-height:1.4;';
    tip.innerHTML = strengths
      ? `<b>Сборка слота #${slotIdx + 1}:</b> Бланк ${strengths.rodMaxLoadKg.toFixed(1)} кг · Леска/поводок ${strengths.effectiveLineBreakKg.toFixed(1)} кг.<br/>Горячие клавиши у воды: <b>[ / ]</b> — спуск, <b>− / +</b> — фрикцион.`
      : 'Соберите удилище и леску в Рюкзаке, чтобы забрасывать этот слот.';

    reelPanel.append(speedRow, dragInfo, dragRange, dragBtns, tip);
    grid.append(floatPanel, reelPanel);
    body.appendChild(grid);
  }

  function close(): void {
    backdrop.remove();
    onClose();
  }

  exitBtn.onclick = close;
  backdrop.onclick = (e) => { if (e.target === backdrop) close(); };

  render();
  return () => backdrop.remove();
}
