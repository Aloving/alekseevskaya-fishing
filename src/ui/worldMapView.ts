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
import { createMapStyleToggle, createMapZoomControls, getMapTitleText, loadSavedMapStyle } from './mapZoomControls';
import { renderMapNodeCard } from './worldMapCard';
import { createWorldMapList } from './worldMapList';
import { AlekseevskayaMapRenderer, type MapStyle, type ProjectedWorldNode } from '../map/alekseevskayaMapRenderer';

export function openWorldMapModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onClose: () => void;
  onBackToMenu?: () => void;
  onTravel: (nodeId: string) => void;
}): () => void {
  const { root, state, catalogs, onClose, onBackToMenu, onTravel } = params;

  const backdrop = Object.assign(document.createElement('div'), { className: 'af-modal-backdrop' });
  const modal = Object.assign(document.createElement('div'), { className: 'af-modal rr-modal fullmap' });
  const header = Object.assign(document.createElement('div'), { className: 'af-modal-header' });
  let mapStyle: MapStyle = loadSavedMapStyle();
  const title = Object.assign(document.createElement('h3'), { textContent: getMapTitleText(mapStyle) });
  const headerBtns = Object.assign(document.createElement('div'), { className: 'af-row' });
  headerBtns.append(createMapStyleToggle(mapStyle, (next) => { mapStyle = next; title.textContent = getMapTitleText(next); }));
  if (onBackToMenu) {
    const menuBtn = Object.assign(document.createElement('button'), {
      type: 'button', className: 'af-wood-btn', textContent: 'Вернуться в меню', title: 'Вернуться на главный экран',
    });
    menuBtn.onclick = () => { cleanup(); onBackToMenu(); };
    headerBtns.append(menuBtn);
  }
  const closeBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'rr-green-btn', textContent: 'Выход ▸' });
  headerBtns.append(closeBtn);
  header.append(title, headerBtns);

  const body = Object.assign(document.createElement('div'), { className: 'af-modal-body' });
  body.style.padding = '8px';
  body.style.overflow = 'hidden';

  const mapWrap = Object.assign(document.createElement('div'), { className: 'af-map-wrap' });
  const canvas = Object.assign(document.createElement('canvas'), { className: 'af-map-canvas' });
  const card = Object.assign(document.createElement('div'), { className: 'af-map-card' });
  const attrib = Object.assign(document.createElement('a'), {
    className: 'af-map-attrib',
    href: 'https://www.openstreetmap.org/copyright',
    target: '_blank',
    rel: 'noopener noreferrer',
    textContent: '© OpenStreetMap (ODbL)',
  });
  mapWrap.append(
    canvas,
    card,
    attrib,
    createMapZoomControls({
      onZoomIn: () => zoomBy(1.5),
      onZoomOut: () => zoomBy(1 / 1.5),
      onReset: () => { goalView = IDENTITY_VIEW; },
    }),
  );

  const layout = Object.assign(document.createElement('div'), { className: 'af-map-layout' });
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
  let lastGestureMs = -1000;
  let viewW = 0;
  let viewH = 0;
  let viewDpr = 1;
  let appliedDpr = 0;
  let mobileLayout = false;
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
    const w = viewW > 10 ? viewW : mapWrap.getBoundingClientRect().width;
    const h = viewH > 10 ? viewH : mapWrap.getBoundingClientRect().height;
    const base = projectLonLat(baseProjector(w, h), node.lon, node.lat);
    const target = mobileLayout ? { x: w / 2, y: (h - 120) / 2 } : { x: w * 0.42, y: h / 2 };
    goalView = focusView(base, w, h, Math.max(goalView.zoom, FOCUS_ZOOM), target);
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

  function zoomBy(factor: number): void {
    const w = viewW > 10 ? viewW : mapWrap.getBoundingClientRect().width;
    const h = viewH > 10 ? viewH : mapWrap.getBoundingClientRect().height;
    goalView = zoomAt(goalView, factor, w / 2, h / 2, w, h);
  }

  function resize(): void {
    const rect = mapWrap.getBoundingClientRect();
    viewW = rect.width;
    viewH = rect.height;
    viewDpr = Math.min(2, window.devicePixelRatio || 1);
    mobileLayout = window.matchMedia('(max-width: 820px), (max-height: 500px)').matches;
    const nextW = Math.max(1, Math.round(viewW * viewDpr));
    const nextH = Math.max(1, Math.round(viewH * viewDpr));
    if (canvas.width === nextW && canvas.height === nextH && appliedDpr === viewDpr) return;
    canvas.width = nextW;
    canvas.height = nextH;
    appliedDpr = viewDpr;
    if (mapCtx) mapCtx.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
  }

  const mapCtx = canvas.getContext('2d', { alpha: false });
  function loop(now: number): void {
    if (!alive) return;
    const dt = lastNow === 0 ? 0 : Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    const prevView = view;
    view = easeView(view, goalView, 1 - Math.exp(-dt * 10));
    const viewMoving = view !== goalView || view !== prevView || now - lastGestureMs < 140;
    if (mapCtx && viewW > 10 && viewH > 10) {
      projected = renderer.render(mapCtx, {
        width: viewW,
        height: viewH,
        dpr: viewDpr,
        now,
        simHour: state.player.simHour,
        weatherCondition: state.weather.condition,
        nodes: catalogs.region.nodes,
        roads: catalogs.region.roads,
        currentNodeId: state.player.currentNodeId,
        selectedNodeId,
        hoveredNodeId,
        mapStyle,
        mobile: mobileLayout,
        view,
        viewMoving,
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
      lastGestureMs = performance.now();
    },
    size: () => ({ w: viewW, h: viewH }),
  });

  const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObs?.observe(mapWrap);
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
    resizeObs?.disconnect();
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
