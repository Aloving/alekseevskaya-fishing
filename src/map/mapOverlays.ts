/**
 * Interactive game overlays on the Stanitsa Alexeyevskaya 2.5D map:
 * node medallions, locked "coming soon" badges, collision-free pill labels, and rain streaks.
 */
import type { WeatherCondition, WorldNode } from '../core/types';
import { type MapProjector, projectLonLat } from './mapProjection';
import type { WatercolorVillagePalette } from './watercolorPalette';
import { fanOutMarkers } from './mapFanOut';
import { type PillBox, drawMapPill, measurePill, pickPillBox } from './mapPills';

export type { PillBox } from './mapPills';

export interface ProjectedWorldNode {
  readonly node: WorldNode;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly pill: PillBox;
}

const SPOT_ICONS: Readonly<Record<string, string>> = {
  tsaplino_lake: '🦆', buzuluk_bridge: '🌉', mokhovets_deep: '🐚',
  chiganak: '🪷', chiganak_oxbow: '🌊', ostroluchka_1: '🏖️', ostroluchka_2: '⚓',
};

export function getNodeEmoji(node: WorldNode): string {
  if (node.type === 'cabin') return '🏡';
  if (node.type === 'shop') return '🛒';
  return (node.waterbodyId && SPOT_ICONS[node.waterbodyId]) || '🌿';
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
}): ProjectedWorldNode[] {
  const { ctx, proj, pal, width, height, now, nodes, currentNodeId, selectedNodeId, emphasis, mobile } = params;

  const compact = nodes.length > 6;
  const entries = nodes.map((node) => {
    const pt = projectLonLat(proj, node.lon, node.lat);
    const isLocked = Boolean(node.locked);
    const isCurrent = !isLocked && node.id === currentNodeId;
    const isSelected = node.id === selectedNodeId;
    // Constant geometry: hover/selection never change radius, so labels never shift.
    const baseR = mobile && isLocked ? 12 : (compact ? 15 : 18) + (isCurrent ? 2 : 0);
    const emph = isLocked && !isSelected ? 0 : (emphasis.get(node.id) ?? 0);
    const label = node.name.split(' (')[0] ?? node.name;
    // On phones the lock reason lives in the bottom card, not in a pill.
    const sublabel = isLocked && !mobile ? (node.lockedReason ?? 'Скоро откроется!') : undefined;
    const showPill = !mobile || isSelected || isCurrent;
    const { w: pillW, h: pillH } = measurePill(ctx, label, sublabel);
    return { node, home: pt, pt: { ...pt }, isLocked, isCurrent, isSelected, emph, baseR, label, sublabel, showPill, pillW, pillH, accent: getNodeAccent(node) };
  });

  // Fan out markers that would overlap; each keeps a leader line to its true location.
  const shown = fanOutMarkers(
    entries.map((e) => ({ x: e.home.x, y: e.home.y, r: e.baseR })),
    { w: width, h: height },
  );
  entries.forEach((e, i) => {
    e.pt = shown[i] ?? e.pt;
  });

  const nodeBoxes: PillBox[] = entries.map((e) => ({
    x: e.pt.x - e.baseR - 4, y: e.pt.y - e.baseR - 4, w: (e.baseR + 4) * 2, h: (e.baseR + 4) * 2,
  }));
  // Reserve the area covered by the node card: top-right on desktop, bottom strip on phones.
  const blockedRects: PillBox[] = mobile
    ? [
        { x: 16, y: 10, w: 244, h: 32 },
        { x: Math.max(0, width - 52), y: 6, w: 52, h: 120 }, // zoom buttons (top-right on phones)
        ...(selectedNodeId ? [{ x: 0, y: Math.max(0, height - 120), w: width, h: 120 }] : []),
      ]
    : [
        { x: 16, y: 10, w: 244, h: 32 },
        { x: Math.max(0, width - 282), y: 8, w: 274, h: 215 },
      ];

  // Place wider labels first so long titles claim clean space cleanly
  const placementOrder = [...entries].sort((a, b) => b.pillW - a.pillW);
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
    ctx.font = `${e.baseR >= 20 ? 19 : e.baseR <= 12 ? 13 : 16}px system-ui, "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getNodeEmoji(e.node), e.pt.x, e.pt.y + 1);
    ctx.restore();

    if (e.isLocked && mobile) {
      ctx.font = '10px system-ui, "Segoe UI Emoji", sans-serif';
      ctx.fillText('🔒', e.pt.x + e.baseR * 0.7, e.pt.y + e.baseR * 0.7);
    }
  }

  const projected: ProjectedWorldNode[] = [];
  for (const e of drawOrder) {
    const pill = pillById.get(e.node.id);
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

  drawMapPill(ctx, 138, 26, 'ст. Алексеевская · OSM 2.5D', pal, pal.isDark ? '#38bdf8' : '#16a34a');
  return projected;
}
