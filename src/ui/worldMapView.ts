/**
 * Fixed 2.5D Watercolor World Map Modal for Stanitsa Alexeyevskaya.
 * Auto-fits all locations into the viewport — click any node or label to inspect and travel.
 */
import type { GameCatalogs, GameState } from '../core/types';
import { computeMapProjector, projectLonLat, type MapProjector } from '../map/mapProjection';
import { IDENTITY_VIEW, type MapView, easeView, focusView, zoomAt } from '../map/mapView';
import { hitTestNodes } from '../map/mapHitTest';
import { preloadBackdrop } from '../renderer/backdropLoader';
import { attachMapGestures } from './mapGestures';
import { createMapZoomControls } from './mapZoomControls';
import { renderMapNodeCard } from './worldMapCard';
import { createWorldMapList } from './worldMapList';
import {
  AlekseevskayaMapRenderer,
  type ProjectedWorldNode,
} from '../map/alekseevskayaMapRenderer';

export function openWorldMapModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onClose: () => void;
  onBackToMenu?: () => void;
  onTravel: (nodeId: string) => void;
}): () => void {
  const { root, state, catalogs, onClose, onBackToMenu, onTravel } = params;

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
  if (onBackToMenu) {
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'af-wood-btn';
    menuBtn.textContent = 'Вернуться в меню';
    menuBtn.title = 'Вернуться на главный экран';
    menuBtn.onclick = () => {
      cleanup();
      onBackToMenu();
    };
    headerBtns.append(menuBtn);
  }
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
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

  mapWrap.appendChild(
    createMapZoomControls({
      onZoomIn: () => zoomBy(1.5),
      onZoomOut: () => zoomBy(1 / 1.5),
      onReset: () => {
        goalView = IDENTITY_VIEW;
      },
    }),
  );

  const layout = document.createElement('div');
  layout.className = 'af-map-layout';
  const list = createWorldMapList({
    nodes: catalogs.region.nodes,
    currentNodeId: state.player.currentNodeId,
    selectedNodeId: state.player.currentNodeId,
    onPick: (id) => select(id, true),
  });
  layout.append(list.root, mapWrap);
  body.appendChild(layout);
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  const renderer = new AlekseevskayaMapRenderer();
  let selectedNodeId: string | null = state.player.currentNodeId;
  let hoveredNodeId: string | null = null;
  let projected: ProjectedWorldNode[] = [];
  let rafId = 0;
  let view: MapView = IDENTITY_VIEW;
  let goalView: MapView = IDENTITY_VIEW;
  let lastNow = 0;
  const FOCUS_ZOOM = 2.4;
  let alive = true;

  function renderNodeCard(): void {
    renderMapNodeCard({
      card,
      node: catalogs.region.nodes.find((n) => n.id === selectedNodeId),
      state,
      catalogs,
      onHide: () => select(null, false),
      onTravel: (id) => {
        onTravel(id);
        cleanup();
      },
    });
  }

  /** Selects a node (card + list highlight); optionally flies the map to it. */
  function select(nodeId: string | null, focus: boolean): void {
    selectedNodeId = nodeId;
    renderNodeCard();
    list.setSelected(nodeId);
    const node = catalogs.region.nodes.find((n) => n.id === nodeId);
    if (node?.waterbodyId) void preloadBackdrop(state.waterbodyConfigs[node.waterbodyId]?.backgroundImage);
    if (!node || !focus) return;
    const rect = mapWrap.getBoundingClientRect();
    const base = projectLonLat(baseProjector(rect.width, rect.height), node.lon, node.lat);
    const mobile = isMobile();
    const target = mobile ? { x: rect.width / 2, y: (rect.height - 120) / 2 } : { x: rect.width * 0.42, y: rect.height / 2 };
    goalView = focusView(base, rect.width, rect.height, Math.max(goalView.zoom, FOCUS_ZOOM), target);
  }

  function baseProjector(w: number, h: number): MapProjector {
    return computeMapProjector({
      width: w,
      height: h,
      centerLat: catalogs.region.center.lat,
      centerLon: catalogs.region.center.lon,
      nodes: catalogs.region.nodes,
    });
  }

  /** Same breakpoint as the CSS that docks the node card to the bottom. */
  function isMobile(): boolean {
    return window.matchMedia('(max-width: 820px), (max-height: 500px)').matches;
  }

  function zoomBy(factor: number): void {
    const rect = mapWrap.getBoundingClientRect();
    goalView = zoomAt(goalView, factor, rect.width / 2, rect.height / 2, rect.width, rect.height);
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
    const dt = lastNow === 0 ? 0 : Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    view = easeView(view, goalView, 1 - Math.exp(-dt * 10));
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
        mobile: isMobile(),
        view,
        centerLat: catalogs.region.center.lat,
        centerLon: catalogs.region.center.lon,
      });
    }
    rafId = requestAnimationFrame(loop);
  }

  function hitTest(clientX: number, clientY: number): ProjectedWorldNode | null {
    const rect = canvas.getBoundingClientRect();
    return hitTestNodes(projected, clientX - rect.left, clientY - rect.top);
  }

  const onPointerMove = (e: PointerEvent): void => {
    const hit = hitTest(e.clientX, e.clientY);
    // Locked ("coming soon") nodes stay inert on hover: no highlight, no pointer cursor.
    const active = hit && !hit.node.locked ? hit : null;
    hoveredNodeId = active?.node.id ?? null;
    canvas.style.cursor = active ? 'pointer' : 'default';
  };
  const onPointerLeave = (): void => {
    hoveredNodeId = null;
    canvas.style.cursor = 'default';
  };
  const onClick = (e: MouseEvent): void => {
    if (gestures.wasDragged()) return;
    const hit = hitTest(e.clientX, e.clientY);
    if (hit) select(hit.node.id, false);
  };
  const onDblClick = (e: MouseEvent): void => {
    const hit = hitTest(e.clientX, e.clientY);
    if (!hit) {
      // Double-click on empty map zooms in around the cursor.
      const r = canvas.getBoundingClientRect();
      goalView = zoomAt(goalView, 1.8, e.clientX - r.left, e.clientY - r.top, r.width, r.height);
      return;
    }
    if (hit.node.locked) {
      select(hit.node.id, false);
      return;
    }
    onTravel(hit.node.id);
    cleanup();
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

  const gestures = attachMapGestures(canvas, {
    getView: () => view,
    setView: (v) => {
      view = v;
      goalView = v;
    },
    size: () => {
      const r = mapWrap.getBoundingClientRect();
      return { w: r.width, h: r.height };
    },
  });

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
    gestures.detach();
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('click', onClick);
    canvas.removeEventListener('dblclick', onDblClick);
    backdrop.remove();
  }

  return cleanup;
}
