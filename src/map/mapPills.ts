/**
 * Map label pills: measuring, collision-free placement and drawing.
 */
import type { WatercolorVillagePalette } from './watercolorPalette';

export interface PillBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function overlapArea(a: PillBox, b: PillBox): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

export function pickPillBox(params: {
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

const pillMeasureCache = new WeakMap<CanvasRenderingContext2D, Map<string, { w: number; h: number }>>();

export function measurePill(ctx: CanvasRenderingContext2D, text: string, subtext?: string): { w: number; h: number } {
  let byText = pillMeasureCache.get(ctx);
  const key = subtext ? `${text}\n${subtext}` : text;
  const cached = byText?.get(key);
  if (cached) return cached;
  ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
  let w = ctx.measureText(text).width + 18;
  if (subtext) {
    ctx.font = '600 10px system-ui, -apple-system, sans-serif';
    w = Math.max(w, ctx.measureText(subtext).width + 18);
  }
  const size = { w, h: subtext ? 34 : 23 };
  if (!byText) {
    byText = new Map();
    pillMeasureCache.set(ctx, byText);
  }
  if (byText.size > 128) byText.clear();
  byText.set(key, size);
  return size;
}

export function drawMapPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  pal: WatercolorVillagePalette,
  accent: string,
  glow = 0,
  subtext?: string,
  locked = false,
): void {
  const { w, h } = measurePill(ctx, text, subtext);
  const bx = x - w * 0.5;
  const by = y - h * 0.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 8);
  ctx.fillStyle = locked
    ? (pal.isDark ? 'rgba(30, 41, 59, 0.9)' : 'rgba(226, 232, 240, 0.94)')
    : pal.pillBg;
  ctx.fill();
  if (glow > 0.01 && !locked && !pal.isDark) {
    ctx.save();
    ctx.globalAlpha = glow * 0.9;
    ctx.fillStyle = '#fef9c3';
    ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = locked ? '#94a3b8' : accent;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  if (glow > 0.01) {
    // Soft cross-fade of the border colour; geometry never changes.
    ctx.save();
    ctx.globalAlpha = glow;
    ctx.strokeStyle = locked ? '#64748b' : '#f59e0b';
    ctx.stroke();
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mainInk = locked ? (pal.isDark ? '#cbd5e1' : '#475569') : pal.pillInk;
  if (subtext) {
    ctx.font = 'bold 11.5px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = mainInk;
    ctx.fillText(text, x, y - 6);
    ctx.font = '600 10px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = locked ? (pal.isDark ? '#94a3b8' : '#64748b') : accent;
    ctx.fillText(subtext, x, y + 7.5);
  } else {
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = mainInk;
    ctx.fillText(text, x, y + 0.5);
  }
}
