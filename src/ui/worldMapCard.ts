/**
 * Node info card of the world map: description, known species, travel cost and the action button.
 */
import { getNodeTravelCost } from '../core/worldMap';
import type { GameCatalogs, GameState, WorldNode } from '../core/types';

export function renderMapNodeCard(params: {
  card: HTMLElement;
  node: WorldNode | undefined;
  state: GameState;
  catalogs: GameCatalogs;
  onHide: () => void;
  onTravel: (nodeId: string) => void;
}): void {
  const { card, node, state, catalogs, onHide, onTravel } = params;
  if (!node) {
    card.style.display = 'none';
    return;
  }
  card.style.display = 'flex';
  const isLocked = Boolean(node.locked);
  const lockedText = node.lockedReason ?? 'Скоро откроется!';
  const isCurrent = !isLocked && node.id === state.player.currentNodeId;
  const cost = getNodeTravelCost(catalogs.region, state.player.currentNodeId, node.id);
  const speciesHtml =
    node.knownSpecies && node.knownSpecies.length > 0
      ? `<div style="font-size:11px;color:${isLocked ? '#94a3b8' : '#7dd3fc'};">Виды: ${node.knownSpecies
          .map((id) => catalogs.speciesMap[id]?.name ?? id)
          .join(', ')}</div>`
      : '';

  const costHtml = isLocked
    ? `<div style="color:#94a3b8;font-size:12px;font-weight:700;">🔒 ${lockedText}</div>`
    : isCurrent
      ? `<div style="color:#86efac;font-size:12px;font-weight:700;">Вы сейчас здесь</div>`
      : `<div style="font-size:11px;color:#fde68a;">Путь: ~${cost.minutes} мин · -${cost.energyCost}% бодр. · -${cost.hungerCost}% сыт.</div>`;

  card.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
      <div style="font-weight:700;font-size:14px;color:${isLocked ? '#cbd5e1' : '#fef3c7'};">${node.name}</div>
      <button type="button" class="af-olive-toggle af-map-card-close" title="Скрыть карточку">×</button>
    </div>
    <div class="af-map-card-desc" style="font-size:12px;color:${isLocked ? '#94a3b8' : '#cbd5e1'};line-height:1.35;">${node.description}</div>
    ${speciesHtml}
    ${costHtml}
  `;
  const hideBtn = card.querySelector<HTMLButtonElement>('.af-map-card-close');
  if (hideBtn) hideBtn.onclick = onHide;

  const actionBtn = document.createElement('button');
  if (isLocked) {
    actionBtn.className = 'af-btn';
    actionBtn.disabled = true;
    actionBtn.style.opacity = '0.6';
    actionBtn.style.cursor = 'not-allowed';
    actionBtn.textContent = `🔒 ${lockedText}`;
  } else {
    actionBtn.className = isCurrent ? 'af-btn' : 'af-btn primary';
    actionBtn.textContent = isCurrent
      ? node.type === 'shop'
        ? 'Открыть магазин'
        : node.type === 'cabin'
          ? 'Зайти в Дом охотника'
          : 'Вернуться к рыбалке'
      : 'Отправиться сюда';
    actionBtn.onclick = () => onTravel(node.id);
  }
  card.appendChild(actionBtn);
}
