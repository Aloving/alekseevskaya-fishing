/**
 * Interactive 2.5D Watercolor World Map Modal for Stanitsa Alexeyevskaya.
 * Drag to pan, wheel to zoom, click any node to inspect and travel.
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
  modal.className = 'af-modal fullmap';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = '🗺️ Карта станицы Алексеевской (OSM 2.5D · Акварель)';
  const headerBtns = document.createElement('div');
  headerBtns.className = 'af-row';
  const resetBtn = document.createElement('button');
  resetBtn.className = 'af-btn';
  resetBtn.textContent = 'Центр';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'af-btn';
  closeBtn.textContent = 'Закрыть [Esc]';
  headerBtns.append(resetBtn, closeBtn);
  header.append(title, headerBtns);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  body.style.padding = '10px';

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
  let panX = 0;
  let panY = 0;
  let zoom = 0.92;
  let isDragging = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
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
        panX,
        panY,
        zoom,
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
    for (const p of projected) {
      if (Math.hypot(x - p.x, y - p.y) <= p.radius + 8) return p;
    }
    return null;
  }

  const onPointerDown = (e: PointerEvent): void => {
    isDragging = true;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onPointerMove = (e: PointerEvent): void => {
    const hit = hitTest(e.clientX, e.clientY);
    hoveredNodeId = hit?.node.id ?? null;
    canvas.style.cursor = hit ? 'pointer' : isDragging ? 'grabbing' : 'grab';
    if (!isDragging) return;
    panX += e.clientX - lastX;
    panY += e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onPointerUp = (e: PointerEvent): void => {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    isDragging = false;
    if (moved < 6) {
      const hit = hitTest(e.clientX, e.clientY);
      if (hit) {
        selectedNodeId = hit.node.id;
        renderNodeCard();
      }
    }
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.14 : 0.88;
    zoom = Math.max(0.45, Math.min(3.4, zoom * factor));
  };

  resetBtn.onclick = () => {
    panX = 0;
    panY = 0;
    zoom = 0.92;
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
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  resize();
  renderNodeCard();
  rafId = requestAnimationFrame(loop);

  function cleanup(): void {
    if (!alive) return;
    alive = false;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    backdrop.remove();
  }

  return cleanup;
}
