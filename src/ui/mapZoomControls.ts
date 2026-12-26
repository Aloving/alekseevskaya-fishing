/** Small +/−/reset button stack and map style toggle overlaid on the world map. */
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
    ? '🧭 Карта станицы Алексеевской (Топокарта · Генштаб 1:25 000)'
    : '🗺️ Карта станицы Алексеевской (OSM 2.5D · Акварель)';
}

export function createMapStyleToggle(
  initial: MapStyle,
  onChange: (style: MapStyle) => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'af-map-style-toggle';
  const opts: ReadonlyArray<{ id: MapStyle; label: string; title: string }> = [
    { id: 'watercolor', label: '🎨 Акварель', title: 'Акварельная 2.5D-карта станицы' },
    { id: 'topo', label: '🧭 Топокарта', title: 'Топографическая карта Генштаб М 1:25 000' },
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
    btn.textContent = opt.label;
    btn.title = opt.title;
    btn.onclick = () => {
      saveMapStyle(opt.id);
      sync(opt.id);
      onChange(opt.id);
    };
    buttons.push({ id: opt.id, btn });
    wrap.appendChild(btn);
  }
  sync(initial);
  return wrap;
}

export function createMapZoomControls(handlers: {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}): HTMLElement {
  const box = document.createElement('div');
  box.className = 'af-map-zoom';
  const add = (label: string, title: string, onClick: () => void): void => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    b.onclick = onClick;
    box.appendChild(b);
  };
  add('+', 'Приблизить', handlers.onZoomIn);
  add('−', 'Отдалить', handlers.onZoomOut);
  add('⌂', 'Вся карта', handlers.onReset);
  return box;
}
