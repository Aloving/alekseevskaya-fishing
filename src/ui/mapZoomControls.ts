/** Small +/−/reset button stack and 2-square map style controls overlaid on the world map. */
import type { MapStyle } from '../map/topoMapLayer';

const MAP_STYLE_STORAGE_KEY = 'af_map_style';

export function loadSavedMapStyle(): MapStyle {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MAP_STYLE_STORAGE_KEY) === 'topo'
      ? 'topo'
      : 'watercolor';
  } catch {
    return 'watercolor';
  }
}

export function saveMapStyle(style: MapStyle): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(MAP_STYLE_STORAGE_KEY, style);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getMapTitleText(style: MapStyle): string {
  return style === 'topo'
    ? '🧭 Карта станицы Алексеевской (Топокарта · 1:25 000)'
    : '🗺️ Карта станицы Алексеевской (OSM 2.5D · Акварель)';
}

export function createMapZoomControls(handlers: {
  initialStyle: MapStyle;
  onStyleChange: (style: MapStyle) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}): HTMLElement {
  const dock = document.createElement('div');
  dock.className = 'af-map-controls';

  const zoomStack = document.createElement('div');
  zoomStack.className = 'af-map-zoom';
  const addZoom = (label: string, title: string, onClick: () => void): void => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    b.onclick = onClick;
    zoomStack.appendChild(b);
  };
  addZoom('+', 'Приблизить', handlers.onZoomIn);
  addZoom('−', 'Отдалить', handlers.onZoomOut);
  addZoom('⌂', 'Вся карта', handlers.onReset);

  const stylePair = document.createElement('div');
  stylePair.className = 'af-map-style-pair';
  const opts: ReadonlyArray<{ id: MapStyle; icon: string; title: string }> = [
    { id: 'watercolor', icon: '🎨', title: 'Акварельная карта' },
    { id: 'topo', icon: '🧭', title: 'Топокарта (Генштаб 1:25 000)' },
  ];
  const buttons: Array<{ id: MapStyle; btn: HTMLButtonElement }> = [];
  const sync = (active: MapStyle): void => {
    for (const item of buttons) {
      item.btn.classList.toggle('active', item.id === active);
      item.btn.setAttribute('aria-pressed', item.id === active ? 'true' : 'false');
    }
  };
  for (const opt of opts) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = opt.icon;
    btn.title = opt.title;
    btn.setAttribute('aria-label', opt.title);
    btn.onclick = () => {
      saveMapStyle(opt.id);
      sync(opt.id);
      handlers.onStyleChange(opt.id);
    };
    buttons.push({ id: opt.id, btn });
    stylePair.appendChild(btn);
  }
  sync(handlers.initialStyle);

  dock.append(zoomStack, stylePair);
  return dock;
}
