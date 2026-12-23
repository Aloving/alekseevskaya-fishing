/**
 * Interactive game overlays on the Stanitsa Alexeyevskaya 2.5D map:
 * travel routes, glowing node medallions, pill labels, and rain streaks.
 */
import type { WeatherCondition, WorldNode } from '../core/types';
import { type MapProjector, projectLonLat } from './mapProjection';
import type { WatercolorVillagePalette } from './watercolorPalette';

export interface ProjectedWorldNode {
  readonly node: WorldNode;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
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

export function drawMapPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  pal: WatercolorVillagePalette,
  accent: string,
): void {
  ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
  const w = ctx.measureText(text).width + 18;
  const h = 23;
  ctx.fillStyle = pal.pillBg;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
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
  now: number;
  nodes: readonly WorldNode[];
  roads: readonly (readonly [string, string])[];
  currentNodeId: string;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
}): ProjectedWorldNode[] {
  const { ctx, proj, pal, now, nodes, roads, currentNodeId, selectedNodeId, hoveredNodeId } = params;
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

  const projected: ProjectedWorldNode[] = [];
  for (const node of nodes) {
    const pt = projectLonLat(proj, node.lon, node.lat);
    const isCurrent = node.id === currentNodeId;
    const isSelected = node.id === selectedNodeId;
    const isHovered = node.id === hoveredNodeId;
    const baseR = isSelected || isHovered ? 22 : isCurrent ? 21 : 18;
    const accent = getNodeAccent(node);

    if (isCurrent) {
      const pulse = 1 + Math.sin(now * 0.005) * 0.2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, baseR * 1.38 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(pt.x, pt.y + 3, baseR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, baseR, 0, Math.PI * 2);
    ctx.fillStyle = isSelected ? '#fef3c7' : pal.isDark ? '#0f172a' : '#fffdf7';
    ctx.fill();
    ctx.strokeStyle = isCurrent ? '#f59e0b' : accent;
    ctx.lineWidth = isSelected || isHovered || isCurrent ? 3.4 : 2.5;
    ctx.stroke();

    ctx.font = `${baseR >= 21 ? 19 : 16}px system-ui, "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getNodeEmoji(node), pt.x, pt.y + 1);

    drawMapPill(
      ctx,
      pt.x,
      pt.y + baseR + 14,
      node.name.split(' (')[0] ?? node.name,
      pal,
      isCurrent ? '#f59e0b' : accent,
    );
    projected.push({ node, x: pt.x, y: pt.y, radius: baseR + 6 });
  }

  drawMapPill(ctx, 138, 26, 'ст. Алексеевская · OSM 2.5D', pal, pal.isDark ? '#38bdf8' : '#16a34a');
  return projected;
}
