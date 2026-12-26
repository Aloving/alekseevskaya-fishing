/**
 * Authentic Russian Fishing 1.6 Vertical Rod Blank & Reel Renderer.
 * Smoothly tapered multi-segment blank, glossy highlight, metallic guide rings,
 * contoured cork grip, spinning reel, and active-slot red arrow.
 */
import { lerp } from '../core/rng';
import type { RigType, RodAction } from '../core/types';

function quadPoint(
  p0x: number, p0y: number,
  cx: number, cy: number,
  p1x: number, p1y: number,
  t: number,
): { x: number; y: number } {
  const mt = 1 - t;
  return {
    x: mt * mt * p0x + 2 * mt * t * cx + t * t * p1x,
    y: mt * mt * p0y + 2 * mt * t * cy + t * t * p1y,
  };
}

function paintTaperedCurve(
  ctx: CanvasRenderingContext2D,
  p0x: number, p0y: number,
  cx: number, cy: number,
  p1x: number, p1y: number,
  startWidth: number,
  endWidth: number,
  colorAtT: (t: number) => string,
  segments = 16,
  xOffset = 0,
): void {
  ctx.lineCap = 'round';
  let prevX = p0x + xOffset;
  let prevY = p0y;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const mt1 = 1 - t1;
    const bx = mt1 * mt1 * p0x + 2 * mt1 * t1 * cx + t1 * t1 * p1x + xOffset;
    const by = mt1 * mt1 * p0y + 2 * mt1 * t1 * cy + t1 * t1 * p1y;
    const tm = (t0 + t1) * 0.5;
    ctx.strokeStyle = colorAtT(tm);
    ctx.lineWidth = lerp(startWidth, endWidth, Math.pow(tm, 0.85));
    ctx.beginPath();
    ctx.moveTo(prevX, prevY);
    ctx.lineTo(bx, by);
    ctx.stroke();
    prevX = bx;
    prevY = by;
  }
}

export function paintVerticalRR16Rod(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  rodBaseY: number,
  h: number,
  bendPx: number,
  castPt: { sx: number; sy: number },
  rigType: RigType,
  isBamboo: boolean,
  isSelected: boolean,
  isCast: boolean,
  isBiting: boolean,
  leanOverride?: number,
  rodAction: RodAction = 'medium',
): { tipX: number; tipY: number } {
  const rodHeight = Math.min(295, h * 0.5);
  const handleTopY = rodBaseY - 78;
  const leanX = leanOverride ?? (isCast ? Math.sign(castPt.sx - baseX) * 4 : -2);
  const bendDir = isCast ? Math.sign(castPt.sx - baseX) || 1 : 1;
  // Stiff bamboo resists bend near butt and jerks harshly; slow parabolic arcs smoothly from mid-blank
  const bendScale = rodAction === 'stiff_bamboo' ? 0.68 : rodAction === 'slow' ? 1.12 : rodAction === 'fast' ? 0.94 : 1.0;
  const effBend = bendPx * bendScale;
  const ctrlRatio = rodAction === 'slow' ? 0.34 : rodAction === 'stiff_bamboo' ? 0.06 : rodAction === 'fast' ? 0.1 : 0.2;
  const ctrlHeightRatio = rodAction === 'slow' ? 0.5 : rodAction === 'fast' ? 0.68 : 0.58;
  const tipX = baseX + leanX + bendDir * effBend * 0.78;
  const tipY = rodBaseY - rodHeight + Math.abs(effBend) * 0.44;
  const ctrlX = baseX + leanX * 0.35 + bendDir * effBend * ctrlRatio;
  const ctrlY = rodBaseY - rodHeight * ctrlHeightRatio;

  const baseW = rigType === 'feeder' ? 4.1 : rigType === 'spin' ? 3.5 : 3.8;
  const tipW = rigType === 'feeder' ? 1.2 : 1.0;
  const tipStartT = rigType === 'feeder' ? 0.74 : 0.78;

  const shaftColor = isBamboo ? '#92400e' : rigType === 'spin' ? '#1e293b' : '#111827';
  const tipColor = isBiting ? '#fde047' : rigType === 'feeder' ? '#f97316' : '#dc2626';

  const isStraight = Math.abs(effBend) < 1.5;
  paintTaperedCurve(ctx, baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, baseW + 1.8, tipW + 0.9, () => 'rgba(0,0,0,0.22)', isStraight ? 4 : 8, 1.2);
  paintTaperedCurve(ctx, baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, baseW, tipW, (t) => (t >= tipStartT ? tipColor : shaftColor), isStraight ? 5 : 12);
  paintTaperedCurve(
    ctx, baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, 1.15, 0.35,
    (t) => (t >= tipStartT ? 'rgba(255,255,255,0.28)' : isBamboo ? 'rgba(253,224,71,0.34)' : 'rgba(203,213,225,0.34)'),
    isStraight ? 4 : 8, -0.8,
  );

  for (const t of [0.26, 0.5, 0.72]) {
    const pt = quadPoint(baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, t);
    ctx.fillStyle = isBamboo ? '#451a03' : '#334155';
    ctx.fillRect(pt.x - lerp(baseW, tipW, t) * 0.65, pt.y - 1.2, lerp(baseW, tipW, t) * 1.3, 2.4);
  }

  const side = bendDir >= 0 ? -1 : 1;
  for (const [t, r] of [[0.24, 3.0], [0.44, 2.4], [0.62, 1.9], [0.78, 1.5], [0.91, 1.2]] as const) {
    const pt = quadPoint(baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, t);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y + 1.2);
    ctx.lineTo(pt.x + side * (r + 1.6), pt.y);
    ctx.stroke();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(pt.x + side * (r + 2.6), pt.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = isBiting ? '#fef08a' : '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 1.8, 0, Math.PI * 2);
  ctx.stroke();

  const gripX = baseX - 3.5;
  const corkGrad = ctx.createLinearGradient(gripX, 0, gripX + 7, 0);
  corkGrad.addColorStop(0, '#92400e');
  corkGrad.addColorStop(0.4, '#f59e0b');
  corkGrad.addColorStop(0.75, '#d97706');
  corkGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = corkGrad;
  ctx.beginPath();
  ctx.roundRect(gripX, handleTopY - 2, 7, 82, 2.5);
  ctx.fill();
  ctx.strokeStyle = '#3b1f08';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.fillRect(gripX - 0.8, handleTopY - 3.5, 8.6, 3);
  ctx.fillStyle = 'rgba(69,26,3,0.28)';
  for (let gy = handleTopY + 8; gy < handleTopY + 70; gy += 11) {
    ctx.fillRect(gripX + 1, gy, 5, 0.8);
  }

  const reelY = handleTopY + 25;
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(baseX - 4.4, reelY - 11, 8.8, 21);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(baseX - 4.6, reelY - 11, 9.2, 2.2);
  ctx.fillRect(baseX - 4.6, reelY + 8, 9.2, 2.2);

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(baseX - 4, reelY);
  ctx.lineTo(baseX - 11, reelY + 2);
  ctx.stroke();

  const spoolGrad = ctx.createLinearGradient(baseX - 19, reelY - 6, baseX - 7, reelY + 10);
  spoolGrad.addColorStop(0, '#94a3b8');
  spoolGrad.addColorStop(0.5, '#334155');
  spoolGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = spoolGrad;
  ctx.beginPath();
  ctx.ellipse(baseX - 12.5, reelY + 2, 6.2, 9.0, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(baseX - 12.5, reelY + 2);
  ctx.lineTo(baseX - 19, reelY + 10);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(baseX - 19.5, reelY + 10.5, 2.1, 0, Math.PI * 2);
  ctx.fill();

  if (isSelected) {
    const ax = baseX - 23;
    const ay = reelY;
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - 10, ay - 7.5);
    ctx.lineTo(ax - 7.5, ay - 2.6);
    ctx.lineTo(ax - 17, ay - 4);
    ctx.lineTo(ax - 17, ay + 4);
    ctx.lineTo(ax - 7.5, ay + 2.6);
    ctx.lineTo(ax - 10, ay + 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  return { tipX, tipY };
}
