/**
 * Fixed 2.5D Watercolor World Map Modal for Stanitsa Alexeyevskaya.
 * Auto-fits all locations into the viewport — click any node or label to inspect and travel.
 */
import { getNodeTravelCost } from '../core/worldMap';
import type { GameCatalogs, GameState, WorldNode } from '../core/types';
import {
  AlekseevskayaMapRenderer,
  type ProjectedWorldNode,
} from '../map/alekseevskayaMapRenderer';

export function openWorldMapModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onClose: () => void;
  onTravel: (nodeId: string) => void;
}): () => void {
  const { root, state, catalogs, onClose, onTravel } = params;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'af-modal rr-modal fullmap';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = '🗺️ Карта станицы Алексеевской (OSM 2.5D · Акварель)';
  const headerBtns = document.createElement('div');
  headerBtns.className = 'af-row';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'rr-green-btn';
  closeBtn.textContent = 'Выход ▸';
  headerBtns.append(closeBtn);
  header.append(title, headerBtns);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  body.style.padding = '8px';
  body.style.overflow = 'hidden';

  const mapWrap = document.createElement('div');
  mapWrap.className = 'af-map-wrap';
  const canvas = document.createElement('canvas');
  canvas.className = 'af-map-canvas';
  mapWrap.appendChild(canvas);

  const card = document.createElement('div');
  card.className = 'af-map-card';
  mapWrap.appendChild(card);

  body.appendChild(mapWrap);
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  const renderer = new AlekseevskayaMapRenderer();
  let selectedNodeId: string | null = state.player.currentNodeId;
  let hoveredNodeId: string | null = null;
  let projected: ProjectedWorldNode[] = [];
  let rafId = 0;
  let alive = true;

  function renderNodeCard(): void {
    const node: WorldNode | undefined = catalogs.region.nodes.find((n) => n.id === selectedNodeId);
    if (!node) {
      card.style.display = 'none';
      return;
    }
    card.style.display = 'flex';
    const isCurrent = node.id === state.player.currentNodeId;
    const cost = getNodeTravelCost(catalogs.region, state.player.currentNodeId, node.id);
    const speciesHtml =
      node.knownSpecies && node.knownSpecies.length > 0
        ? `<div style="font-size:11px;color:#7dd3fc;">Виды: ${node.knownSpecies
            .map((id) => catalogs.speciesMap[id]?.name ?? id)
            .join(', ')}</div>`
        : '';

    const costHtml = isCurrent
      ? `<div style="color:#86efac;font-size:12px;font-weight:700;">Вы сейчас здесь</div>`
      : `<div style="font-size:11px;color:#fde68a;">Путь: ~${cost.minutes} мин · -${cost.energyCost}% бодр. · -${cost.hungerCost}% сыт.</div>`;

    card.innerHTML = `
      <div style="font-weight:700;font-size:14px;color:#fef3c7;">${node.name}</div>
      <div style="font-size:12px;color:#cbd5e1;line-height:1.4;">${node.description}</div>
      ${speciesHtml}
      ${costHtml}
    `;

    const actionBtn = document.createElement('button');
    actionBtn.className = isCurrent ? 'af-btn' : 'af-btn primary';
    actionBtn.textContent = isCurrent
      ? node.type === 'shop'
        ? 'Открыть магазин'
        : node.type === 'cabin'
          ? 'Зайти в домик'
          : 'Вернуться к рыбалке'
      : 'Отправиться сюда';
    actionBtn.onclick = () => {
      onTravel(node.id);
      cleanup();
    };
    card.appendChild(actionBtn);
  }

  function resize(): void {
    const rect = mapWrap.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function loop(now: number): void {
    if (!alive) return;
    const rect = mapWrap.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (ctx && rect.width > 10 && rect.height > 10) {
      projected = renderer.render(ctx, {
        width: rect.width,
        height: rect.height,
        now,
        simHour: state.player.simHour,
        weatherCondition: state.weather.condition,
        nodes: catalogs.region.nodes,
        roads: catalogs.region.roads,
        currentNodeId: state.player.currentNodeId,
        selectedNodeId,
        hoveredNodeId,
        centerLat: catalogs.region.center.lat,
        centerLon: catalogs.region.center.lon,
      });
    }
    rafId = requestAnimationFrame(loop);
  }

  function hitTest(clientX: number, clientY: number): ProjectedWorldNode | null {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (let i = projected.length - 1; i >= 0; i--) {
      const p = projected[i]!;
      if (Math.hypot(x - p.x, y - p.y) <= p.radius + 6) return p;
    }
    for (let i = projected.length - 1; i >= 0; i--) {
      const p = projected[i]!;
      const b = p.pill;
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return p;
    }
    return null;
  }

  const onPointerMove = (e: PointerEvent): void => {
    const hit = hitTest(e.clientX, e.clientY);
    hoveredNodeId = hit?.node.id ?? null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  };
  const onPointerLeave = (): void => {
    hoveredNodeId = null;
    canvas.style.cursor = 'default';
  };
  const onClick = (e: MouseEvent): void => {
    const hit = hitTest(e.clientX, e.clientY);
    if (hit) {
      selectedNodeId = hit.node.id;
      renderNodeCard();
    }
  };
  const onDblClick = (e: MouseEvent): void => {
    const hit = hitTest(e.clientX, e.clientY);
    if (hit) {
      onTravel(hit.node.id);
      cleanup();
    }
  };

  closeBtn.onclick = () => {
    cleanup();
    onClose();
  };
  backdrop.onclick = (e) => {
    if (e.target === backdrop) {
      cleanup();
      onClose();
    }
  };

  window.addEventListener('resize', resize);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('dblclick', onDblClick);

  resize();
  requestAnimationFrame(resize);
  renderNodeCard();
  rafId = requestAnimationFrame(loop);

  function cleanup(): void {
    if (!alive) return;
    alive = false;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('click', onClick);
    canvas.removeEventListener('dblclick', onDblClick);
    backdrop.remove();
  }

  return cleanup;
}
