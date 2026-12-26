/**
 * Interactive game overlays on the Stanitsa Alexeyevskaya 2.5D map:
 * node medallions, locked "coming soon" badges, collision-free pill labels, and rain streaks.
 */
import type { WeatherCondition, WorldNode } from '../core/types';
import { type MapProjector, projectLonLat } from './mapProjection';
import type { WatercolorVillagePalette } from './watercolorPalette';
import { fanOutMarkers } from './mapFanOut';
import { type PillBox, drawMapPill, measurePill, pickPillBox } from './mapPills';
import { drawMapNodeIcon } from './mapSpotIcons';

export type { PillBox } from './mapPills';
export { getNodeEmoji } from './mapSpotIcons';

export interface ProjectedWorldNode {
  readonly node: WorldNode;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly pill: PillBox;
}

function getNodeAccent(node: WorldNode): string {
  if (node.locked) return '#94a3b8';
  if (node.type === 'cabin') return '#d97706';
  if (node.type === 'shop') return '#e11d48';
  return '#0284c7';
}


export function drawMapWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  now: number,
  condition: WeatherCondition,
): void {
  if (condition !== 'rain' && condition !== 'storm') return;
  ctx.save();
  ctx.strokeStyle =
    condition === 'storm' ? 'rgba(186,230,253,0.45)' : 'rgba(186,230,253,0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 65; i++) {
    const px = ((i * 97 + now * 0.35) % (width + 80)) - 40;
    const py = ((i * 61 + now * 0.72) % (height + 60)) - 30;
    ctx.moveTo(px, py);
    ctx.lineTo(px - 6, py + 15);
  }
  ctx.stroke();
  ctx.restore();
}

interface CachedMarkerEntry {
  readonly node: WorldNode;
  readonly home: { readonly x: number; readonly y: number };
  readonly pt: { readonly x: number; readonly y: number };
  readonly isLocked: boolean;
  readonly isCurrent: boolean;
  readonly isSelected: boolean;
  readonly baseR: number;
  readonly label: string;
  readonly sublabel: string | undefined;
  readonly accent: string;
  readonly pill: PillBox | undefined;
}

const layoutCache = new WeakMap<
  CanvasRenderingContext2D,
  { key: string; entries: readonly CachedMarkerEntry[] }
>();

export function drawNodeRoutesAndMarkers(params: {
  ctx: CanvasRenderingContext2D;
  proj: MapProjector;
  pal: WatercolorVillagePalette;
  width: number;
  height: number;
  now: number;
  nodes: readonly WorldNode[];
  roads: readonly (readonly [string, string])[];
  currentNodeId: string;
  selectedNodeId: string | null;
  /** Eased 0..1 emphasis per node id (hover/selection); layout ignores it. */
  emphasis: ReadonlyMap<string, number>;
  /** Phone layout: icon-only markers, labels only for current/selected nodes. */
  mobile: boolean;
  /** Active cartographic style (changes top-left stamp). */
  mapStyle?: 'watercolor' | 'topo';
}): ProjectedWorldNode[] {
  const { ctx, proj, pal, width, height, now, nodes, currentNodeId, selectedNodeId, emphasis, mobile, mapStyle } = params;

  const layoutKey = `${width}|${height}|${proj.cx.toFixed(1)}|${proj.cy.toFixed(1)}|${proj.scalePxPerDegLat.toFixed(1)}|${currentNodeId}|${selectedNodeId ?? ''}|${mobile ? 1 : 0}|${nodes.length}`;
  let cachedLayout = layoutCache.get(ctx);
  if (!cachedLayout || cachedLayout.key !== layoutKey) {
    const compact = nodes.length > 6;
    const rawEntries = nodes.map((node) => {
      const pt = projectLonLat(proj, node.lon, node.lat);
      const isLocked = Boolean(node.locked);
      const isCurrent = !isLocked && node.id === currentNodeId;
      const isSelected = node.id === selectedNodeId;
      const baseR = mobile && isLocked ? 12 : (compact ? 15 : 18) + (isCurrent ? 2 : 0);
      const label = node.name.split(' (')[0] ?? node.name;
      const sublabel = isLocked && !mobile ? (node.lockedReason ?? 'Скоро откроется!') : undefined;
      const showPill = !mobile || isSelected || isCurrent;
      const { w: pillW, h: pillH } = measurePill(ctx, label, sublabel);
      return { node, home: pt, pt: { ...pt }, isLocked, isCurrent, isSelected, baseR, label, sublabel, showPill, pillW, pillH, accent: getNodeAccent(node) };
    });

    const shown = fanOutMarkers(
      rawEntries.map((e) => ({ x: e.home.x, y: e.home.y, r: e.baseR })),
      { w: width, h: height },
    );
    rawEntries.forEach((e, i) => {
      e.pt = shown[i] ?? e.pt;
    });

    const nodeBoxes: PillBox[] = rawEntries.map((e) => ({
      x: e.pt.x - e.baseR - 4, y: e.pt.y - e.baseR - 4, w: (e.baseR + 4) * 2, h: (e.baseR + 4) * 2,
    }));
    const blockedRects: PillBox[] = mobile
      ? [
          { x: 6, y: 6, w: 126, h: 60 },
          { x: Math.max(0, width - 126), y: 6, w: 120, h: 118 },
          ...(selectedNodeId ? [{ x: 0, y: Math.max(0, height - 124), w: width, h: 124 }] : []),
        ]
      : [
          { x: 16, y: 10, w: 244, h: 32 },
          { x: Math.max(0, width - 282), y: 8, w: 274, h: 215 },
        ];

    const placementOrder = [...rawEntries].sort((a, b) => b.pillW - a.pillW);
    const pillById = new Map<string, PillBox>();
    const placedPills: PillBox[] = [];
    for (const e of placementOrder) {
      if (!e.showPill) continue;
      const pill = pickPillBox({
        x: e.pt.x, y: e.pt.y, baseR: e.baseR, w: e.pillW, h: e.pillH,
        width, height, nodeBoxes, placedPills, blockedRects,
      });
      pillById.set(e.node.id, pill);
      placedPills.push({ x: pill.x - 3, y: pill.y - 3, w: pill.w + 6, h: pill.h + 6 });
    }

    cachedLayout = {
      key: layoutKey,
      entries: rawEntries.map((e) => ({
        node: e.node,
        home: e.home,
        pt: e.pt,
        isLocked: e.isLocked,
        isCurrent: e.isCurrent,
        isSelected: e.isSelected,
        baseR: e.baseR,
        label: e.label,
        sublabel: e.sublabel,
        accent: e.accent,
        pill: pillById.get(e.node.id),
      })),
    };
    layoutCache.set(ctx, cachedLayout);
  }

  const entries = cachedLayout.entries.map((e) => ({
    ...e,
    emph: e.isLocked && !e.isSelected ? 0 : (emphasis.get(e.node.id) ?? 0),
  }));

  // Draw medallions, then pills (hovered/selected on top)
  const drawOrder = [...entries].sort((a, b) => {
    const pa = (a.isLocked ? -1 : 0) + (a.isSelected ? 2 : 0) + a.emph * 3;
    const pb = (b.isLocked ? -1 : 0) + (b.isSelected ? 2 : 0) + b.emph * 3;
    return pa - pb;
  });

  for (const e of entries) {
    if (Math.hypot(e.pt.x - e.home.x, e.pt.y - e.home.y) < 4) continue;
    ctx.beginPath();
    ctx.moveTo(e.home.x, e.home.y);
    ctx.lineTo(e.pt.x, e.pt.y);
    ctx.strokeStyle = e.isLocked ? 'rgba(100, 116, 139, 0.7)' : 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(e.home.x, e.home.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = e.isLocked ? '#94a3b8' : e.accent;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  for (const e of drawOrder) {
    if (e.isCurrent) {
      const pulse = 1 + Math.sin(now * 0.005) * 0.2;
      ctx.beginPath();
      ctx.arc(e.pt.x, e.pt.y, e.baseR * 1.38 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    if (e.emph > 0.01) {
      ctx.beginPath();
      ctx.arc(e.pt.x, e.pt.y, e.baseR + 3 + 4 * e.emph, 0, Math.PI * 2);
      ctx.save();
      ctx.globalAlpha = 0.2 * e.emph;
      ctx.fillStyle = e.isLocked ? '#64748b' : '#f59e0b';
      ctx.fill();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(e.pt.x, e.pt.y + 3, e.baseR, 0, Math.PI * 2);
    ctx.fillStyle = e.isLocked ? 'rgba(15, 23, 42, 0.18)' : 'rgba(15, 23, 42, 0.32)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(e.pt.x, e.pt.y, e.baseR, 0, Math.PI * 2);
    ctx.fillStyle = e.isLocked
      ? (pal.isDark ? (e.isSelected ? '#334155' : '#1e293b') : (e.isSelected ? '#cbd5e1' : '#e2e8f0'))
      : (e.isSelected ? '#fef3c7' : pal.isDark ? '#0f172a' : '#fffdf7');
    ctx.fill();
    ctx.strokeStyle = e.isLocked ? '#94a3b8' : e.isCurrent ? '#f59e0b' : e.accent;
    ctx.lineWidth = e.isCurrent ? 3.2 : 2.6;
    ctx.stroke();

    ctx.save();
    if (e.isLocked) ctx.globalAlpha = 0.45;
    const iconSize = e.baseR >= 20 ? 19 : e.baseR <= 12 ? 13 : 16;
    drawMapNodeIcon(ctx, e.node, e.pt.x, e.pt.y, iconSize);
    ctx.restore();

    if (e.isLocked && mobile) {
      ctx.font = '10px system-ui, "Segoe UI Emoji", sans-serif';
      ctx.fillText('🔒', e.pt.x + e.baseR * 0.7, e.pt.y + e.baseR * 0.7);
    }
  }

  const projected: ProjectedWorldNode[] = [];
  for (const e of drawOrder) {
    const pill = e.pill;
    if (pill) {
      drawMapPill(
        ctx, pill.x + pill.w * 0.5, pill.y + pill.h * 0.5, e.label, pal,
        e.isCurrent ? '#f59e0b' : e.accent, e.emph, e.sublabel, e.isLocked,
      );
    }
    // Touch targets: >= 44px for live nodes on phones, tight for locked ones.
    const radius = mobile ? (e.isLocked ? e.baseR + 4 : Math.max(22, e.baseR + 6)) : e.baseR + 6;
    projected.push({
      node: e.node, x: e.pt.x, y: e.pt.y, radius,
      pill: pill ?? { x: e.pt.x, y: e.pt.y, w: 0, h: 0 },
    });
  }

  if (!mobile) {
    const stamp = mapStyle === 'topo' ? 'М 1:25 000 · ст. Алексеевская' : 'ст. Алексеевская · OSM 2.5D';
    const stampAccent = mapStyle === 'topo' ? (pal.isDark ? '#d9a45b' : '#8b4d22') : (pal.isDark ? '#38bdf8' : '#16a34a');
    drawMapPill(ctx, 138, 26, stamp, pal, stampAccent);
  }
  return projected;
}
