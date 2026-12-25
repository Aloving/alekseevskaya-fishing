/**
 * Compact list of places (waterbodies first, then shop/cabin) for the world map.
 * Sidebar on wide screens, horizontal chip strip on phones (layout is pure CSS).
 */
import { getNodeListIconHtml } from '../map/mapSpotIcons';
import type { WorldNode } from '../core/types';
import { el } from './domHelpers';

export interface WorldMapList {
  readonly root: HTMLElement;
  setSelected(nodeId: string | null): void;
}

function shortName(node: WorldNode): string {
  return node.name.split(' (')[0] ?? node.name;
}

function rank(node: WorldNode): number {
  if (node.type === 'fishing_spot') return node.locked ? 1 : 0;
  return 2;
}

export function createWorldMapList(params: {
  nodes: readonly WorldNode[];
  currentNodeId: string;
  selectedNodeId: string | null;
  onPick: (nodeId: string) => void;
}): WorldMapList {
  const { nodes, currentNodeId, onPick } = params;
  const root = el('nav', 'af-map-list');
  root.setAttribute('aria-label', 'Места');
  const rows = new Map<string, HTMLButtonElement>();

  const sorted = nodes.map((n, i) => ({ n, i })).sort((a, b) => rank(a.n) - rank(b.n) || a.i - b.i);
  let lastRank = -1;
  for (const { n } of sorted) {
    const r = rank(n);
    if (r !== lastRank) {
      lastRank = r;
      root.append(el('div', 'af-map-list-title', r === 0 ? 'Водоёмы' : r === 1 ? 'Скоро' : 'Места'));
    }
    const row = el('button', 'af-map-list-item');
    row.type = 'button';
    if (n.locked) row.classList.add('locked');
    if (!n.locked && n.id === currentNodeId) row.classList.add('current');
    const iconEl = el('span', 'af-map-list-icon');
    const iconContent = getNodeListIconHtml(n);
    if (iconContent.startsWith('<svg')) iconEl.innerHTML = iconContent;
    else iconEl.textContent = iconContent;
    row.append(iconEl, el('span', 'af-map-list-name', shortName(n)));
    if (n.locked) row.append(el('span', 'af-map-list-badge', '🔒'));
    else if (n.id === currentNodeId) row.append(el('span', 'af-map-list-badge here', '●'));
    row.title = n.name;
    row.onclick = () => onPick(n.id);
    rows.set(n.id, row);
    root.append(row);
  }

  function setSelected(nodeId: string | null): void {
    for (const [id, row] of rows) row.classList.toggle('selected', id === nodeId);
    if (nodeId) rows.get(nodeId)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  setSelected(params.selectedNodeId);
  return { root, setSelected };
}
