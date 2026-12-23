/**
 * Interactive game overlays on the Stanitsa Alexeyevskaya 2.5D map:
 * travel routes, glowing node medallions, collision-free pill labels, and rain streaks.
 */
import type { WeatherCondition, WorldNode } from '../core/types';
import { type MapProjector, projectLonLat } from './mapProjection';
import type { WatercolorVillagePalette } from './watercolorPalette';

export interface PillBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ProjectedWorldNode {
  readonly node: WorldNode;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly pill: PillBox;
}

function getNodeEmoji(node: WorldNode): string {
  if (node.type === 'cabin') return '🏡';
  if (node.type === 'shop') return '🛒';
  if (node.waterbodyId === 'tsaplino_lake') return '🦆';
  if (node.waterbodyId === 'buzuluk_bridge') return '🌉';
  if (node.waterbodyId === 'mokhovets_deep') return '🐚';
  return '🌿';
}

function getNodeAccent(node: WorldNode): string {
  if (node.type === 'cabin') return '#d97706';
  if (node.type === 'shop') return '#e11d48';
  return '#0284c7';
}

function overlapArea(a: PillBox, b: PillBox): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

function pickPillBox(params: {
  x: number;
  y: number;
  baseR: number;
  w: number;
  h: number;
  width: number;
  height: number;
  nodeBoxes: readonly PillBox[];
  placedPills: readonly PillBox[];
  blockedRects: readonly PillBox[];
}): PillBox {
  const { x, y, baseR, w, h, width, height, nodeBoxes, placedPills, blockedRects } = params;
  const gap = 14;
  const sideGap = 8;
  const centers: readonly [number, number][] = [
    [x, y + baseR + gap],
    [x, y - baseR - gap],
    [x - baseR - sideGap - w * 0.5, y],
    [x + baseR + sideGap + w * 0.5, y],
    [x - baseR * 0.6 - w * 0.35, y + baseR + gap],
    [x + baseR * 0.6 + w * 0.35, y + baseR + gap],
    [x - baseR * 0.6 - w * 0.35, y - baseR - gap],
    [x + baseR * 0.6 + w * 0.35, y - baseR - gap],
  ];

  let best: PillBox = { x: x - w * 0.5, y: y + baseR + gap - h * 0.5, w, h };
  let bestScore = Infinity;

  for (let i = 0; i < centers.length; i++) {
    const c = centers[i]!;
    const cx = Math.max(8 + w * 0.5, Math.min(width - 8 - w * 0.5, c[0]));
    const cy = Math.max(8 + h * 0.5, Math.min(height - 8 - h * 0.5, c[1]));
    const box: PillBox = { x: cx - w * 0.5, y: cy - h * 0.5, w, h };

    let penalty = i * 4;
    for (const nb of nodeBoxes) penalty += overlapArea(box, nb) * 10;
    for (const pb of placedPills) penalty += overlapArea(box, pb) * 6;
    for (const br of blockedRects) penalty += overlapArea(box, br) * 4;
    if (penalty < bestScore) {
      bestScore = penalty;
      best = box;
    }
  }
  return best;
}

export function drawMapPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  pal: WatercolorVillagePalette,
  accent: string,
  highlighted = false,
): void {
  ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
  const w = ctx.measureText(text).width + 18;
  const h = 23;
  ctx.fillStyle = highlighted && !pal.isDark ? '#fef9c3' : pal.pillBg;
  ctx.strokeStyle = highlighted ? '#f59e0b' : accent;
  ctx.lineWidth = highlighted ? 2.2 : 1.6;
  ctx.beginPath();
  ctx.roundRect(x - w * 0.5, y - h * 0.5, w, h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = pal.pillInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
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
  hoveredNodeId: string | null;
}): ProjectedWorldNode[] {
  const { ctx, proj, pal, width, height, now, nodes, roads, currentNodeId, selectedNodeId, hoveredNodeId } = params;
  const nodeMap = new Map<string, WorldNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.lineDashOffset = -(now * 0.015) % 13;
  for (const [aId, bId] of roads) {
    const a = nodeMap.get(aId);
    const b = nodeMap.get(bId);
    if (!a || !b) continue;
    const pa = projectLonLat(proj, a.lon, a.lat);
    const pb = projectLonLat(proj, b.lon, b.lat);
    const isActive =
      aId === currentNodeId || bId === currentNodeId || aId === selectedNodeId || bId === selectedNodeId;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.quadraticCurveTo((pa.x + pb.x) * 0.5, (pa.y + pb.y) * 0.5 - 14, pb.x, pb.y);
    ctx.strokeStyle = isActive
      ? '#f59e0b'
      : pal.isDark
        ? 'rgba(148, 163, 184, 0.55)'
        : 'rgba(56, 48, 38, 0.42)';
    ctx.lineWidth = isActive ? 3.2 : 2.1;
    ctx.stroke();
  }
  ctx.restore();

  ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
  const entries = nodes.map((node) => {
    const pt = projectLonLat(proj, node.lon, node.lat);
    const isCurrent = node.id === currentNodeId;
    const isSelected = node.id === selectedNodeId;
    const isHovered = node.id === hoveredNodeId;
    const baseR = isSelected || isHovered ? 22 : isCurrent ? 21 : 18;
    const label = node.name.split(' (')[0] ?? node.name;
    const pillW = ctx.measureText(label).width + 18;
    return { node, pt, isCurrent, isSelected, isHovered, baseR, label, pillW, accent: getNodeAccent(node) };
  });

  const nodeBoxes: PillBox[] = entries.map((e) => ({
    x: e.pt.x - e.baseR - 4,
    y: e.pt.y - e.baseR - 4,
    w: (e.baseR + 4) * 2,
    h: (e.baseR + 4) * 2,
  }));
  const blockedRects: PillBox[] = [
    { x: 16, y: 10, w: 244, h: 32 },
    { x: Math.max(0, width - 282), y: 8, w: 274, h: 215 },
  ];

  // Place wider labels first so long titles claim clean space cleanly
  const placementOrder = [...entries].sort((a, b) => b.pillW - a.pillW);
  const pillById = new Map<string, PillBox>();
  const placedPills: PillBox[] = [];
  for (const e of placementOrder) {
    const pill = pickPillBox({
      x: e.pt.x,
      y: e.pt.y,
      baseR: e.baseR,
      w: e.pillW,
      h: 23,
      width,
      height,
      nodeBoxes,
      placedPills,
      blockedRects,
    });
    pillById.set(e.node.id, pill);
    placedPills.push({ x: pill.x - 3, y: pill.y - 3, w: pill.w + 6, h: pill.h + 6 });
  }

  // Draw medallions, then pills (hovered/selected on top)
  const drawOrder = [...entries].sort((a, b) => {
    const pa = (a.isSelected ? 1 : 0) + (a.isHovered ? 2 : 0);
    const pb = (b.isSelected ? 1 : 0) + (b.isHovered ? 2 : 0);
    return pa - pb;
  });

  for (const e of drawOrder) {
    if (e.isCurrent) {
      const pulse = 1 + Math.sin(now * 0.005) * 0.2;
      ctx.beginPath();
      ctx.arc(e.pt.x, e.pt.y, e.baseR * 1.38 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(e.pt.x, e.pt.y + 3, e.baseR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(e.pt.x, e.pt.y, e.baseR, 0, Math.PI * 2);
    ctx.fillStyle = e.isSelected ? '#fef3c7' : pal.isDark ? '#0f172a' : '#fffdf7';
    ctx.fill();
    ctx.strokeStyle = e.isCurrent ? '#f59e0b' : e.accent;
    ctx.lineWidth = e.isSelected || e.isHovered || e.isCurrent ? 3.4 : 2.5;
    ctx.stroke();

    ctx.font = `${e.baseR >= 21 ? 19 : 16}px system-ui, "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getNodeEmoji(e.node), e.pt.x, e.pt.y + 1);
  }

  const projected: ProjectedWorldNode[] = [];
  for (const e of drawOrder) {
    const pill = pillById.get(e.node.id)!;
    drawMapPill(
      ctx,
      pill.x + pill.w * 0.5,
      pill.y + pill.h * 0.5,
      e.label,
      pal,
      e.isCurrent ? '#f59e0b' : e.accent,
      e.isSelected || e.isHovered,
    );
    projected.push({ node: e.node, x: e.pt.x, y: e.pt.y, radius: e.baseR + 6, pill });
  }

  drawMapPill(ctx, 138, 26, 'ст. Алексеевская · OSM 2.5D', pal, pal.isDark ? '#38bdf8' : '#16a34a');
  return projected;
}
