/**
 * Authentic Russian Fishing 1.6 Vertical Rods — refined modern silhouette:
 * Smoothly tapered multi-segment blank, glossy highlight, delicate metallic guide rings,
 * contoured cork/EVA grip, modern spinning reel, quiver-tip/float-tip, and active red arrow.
 */
import { computeRigStrengths } from '../core/inventory';
import { clamp, lerp } from '../core/rng';
import type { GameCatalogs, GameState, RigType } from '../core/types';
import { WATER_TOP_RATIO, waterNormToScreen } from './sceneMath';
import { paintFeederBell, paintTackleMarker, paintUserPins } from './tackleMarkerPainter';

export { paintUserPins };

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
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const a = quadPoint(p0x, p0y, cx, cy, p1x, p1y, t0);
    const b = quadPoint(p0x, p0y, cx, cy, p1x, p1y, t1);
    const tm = (t0 + t1) * 0.5;
    ctx.strokeStyle = colorAtT(tm);
    ctx.lineWidth = lerp(startWidth, endWidth, Math.pow(tm, 0.85));
    ctx.beginPath();
    ctx.moveTo(a.x + xOffset, a.y);
    ctx.lineTo(b.x + xOffset, b.y);
    ctx.stroke();
  }
}

function paintVerticalRR16Rod(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  h: number,
  bendPx: number,
  castPt: { sx: number; sy: number },
  rigType: RigType,
  isBamboo: boolean,
  isSelected: boolean,
  isCast: boolean,
  isBiting: boolean,
): { tipX: number; tipY: number } {
  const rodHeight = Math.min(295, h * 0.5);
  const handleTopY = h - 78;
  const leanX = isCast ? Math.sign(castPt.sx - baseX) * 4 : -2;
  const bendDir = isCast ? Math.sign(castPt.sx - baseX) || 1 : 1;
  const tipX = baseX + leanX + bendDir * bendPx * 0.78;
  const tipY = h - rodHeight + Math.abs(bendPx) * 0.44;
  const ctrlX = baseX + leanX * 0.35 + bendDir * bendPx * 0.14;
  const ctrlY = h - rodHeight * 0.58;

  const baseW = rigType === 'feeder' ? 4.1 : rigType === 'spin' ? 3.5 : 3.8;
  const tipW = rigType === 'feeder' ? 1.2 : 1.0;
  const tipStartT = rigType === 'feeder' ? 0.74 : 0.78;

  const shaftColor = isBamboo ? '#92400e' : rigType === 'spin' ? '#1e293b' : '#111827';
  const tipColor = isBiting ? '#fde047' : rigType === 'feeder' ? '#f97316' : '#dc2626';

  // Soft depth shadow behind blank for crisp separation from photo reeds
  paintTaperedCurve(ctx, baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, baseW + 1.8, tipW + 0.9, () => 'rgba(0,0,0,0.22)', 10, 1.2);

  // Smoothly tapered main blank with vivid quiver/float tip
  paintTaperedCurve(
    ctx, baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, baseW, tipW,
    (t) => (t >= tipStartT ? tipColor : shaftColor),
    16,
  );

  // Fine glossy highlight running up the tapered shaft
  paintTaperedCurve(
    ctx, baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, 1.15, 0.35,
    (t) => (t >= tipStartT ? 'rgba(255,255,255,0.28)' : isBamboo ? 'rgba(253,224,71,0.34)' : 'rgba(203,213,225,0.34)'),
    12,
    -0.8,
  );

  // Bamboo node rings or graphite ferrule joints
  for (const t of [0.26, 0.5, 0.72]) {
    const pt = quadPoint(baseX, handleTopY, ctrlX, ctrlY, tipX, tipY, t);
    ctx.fillStyle = isBamboo ? '#451a03' : '#334155';
    ctx.fillRect(pt.x - lerp(baseW, tipW, t) * 0.65, pt.y - 1.2, lerp(baseW, tipW, t) * 1.3, 2.4);
  }

  // Refined metallic line guide rings mounted along the blank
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
  // Tip-top eye
  ctx.strokeStyle = isBiting ? '#fef08a' : '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 1.8, 0, Math.PI * 2);
  ctx.stroke();

  // Slim contoured cork grip + dark anodized collar & butt cap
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

  // Subtle cork grain lines + metal winding check
  ctx.fillStyle = '#475569';
  ctx.fillRect(gripX - 0.8, handleTopY - 3.5, 8.6, 3);
  ctx.fillStyle = 'rgba(69,26,3,0.28)';
  for (let gy = handleTopY + 8; gy < handleTopY + 70; gy += 11) {
    ctx.fillRect(gripX + 1, gy, 5, 0.8);
  }

  // Modern reel seat + compact angled spinning reel silhouette
  const reelY = handleTopY + 25;
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(baseX - 4.4, reelY - 11, 8.8, 21);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(baseX - 4.6, reelY - 11, 9.2, 2.2);
  ctx.fillRect(baseX - 4.6, reelY + 8, 9.2, 2.2);

  // Reel foot + body + spool + slim crank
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

  // Iconic red active-slot arrow (slightly sleeker)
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

export function paintShorelineAndRods(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nowMs: number,
  state: GameState,
  catalogs: GameCatalogs,
  waterTopRatio = WATER_TOP_RATIO,
): void {
  const slotAnchors = [0.27, 0.44, 0.61];
  for (const idx of [0, 1, 2] as const) {
    const slot = state.rigSlots[idx];
    const rs = state.rodStates[idx];
    const isSelected = idx === state.activeSlotIndex;
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    if (!strengths) continue;

    const rodItem = state.inventory.find((i) => i.instanceId === slot.rodInstanceId);
    const isBamboo = Boolean(rodItem?.itemId.includes('bamboo'));
    const isFeeder = strengths.rigType === 'feeder';
    const baseX = w * (slotAnchors[idx] ?? 0.44);
    const castPt = waterNormToScreen(rs.castX, rs.castY, w, h, waterTopRatio);
    const bend =
      rs.phase === 'fighting'
        ? 18 + rs.rodLoadRatio * 74
        : rs.phase === 'strike'
          ? (isFeeder ? 24 : 14) + Math.sin(nowMs * (isFeeder ? 0.042 : 0.025)) * (isFeeder ? 10 : 6)
          : rs.phase === 'nibble'
            ? (isFeeder ? 7 : 0) + Math.sin(nowMs * (isFeeder ? 0.028 : 0.015)) * (isFeeder ? 5.5 : 3)
            : isFeeder && rs.phase === 'waiting'
              ? 4.5
              : 0;

    const { tipX, tipY } = paintVerticalRR16Rod(
      ctx, baseX, h, bend, castPt, strengths.rigType, isBamboo, isSelected, rs.phase !== 'idle', rs.phase === 'strike',
    );
    if (isFeeder && rs.phase !== 'idle' && rs.phase !== 'fighting') {
      paintFeederBell(ctx, tipX, tipY, rs, nowMs);
    }
    if (rs.phase === 'idle') continue;

    const fightDistNorm = rs.hooked
      ? clamp(rs.hooked.distanceMeters / Math.max(8, rs.hooked.initialDistanceMeters), 0.14, 1)
      : 1;
    const bobX = rs.phase === 'fighting' ? lerp(baseX, castPt.sx, fightDistNorm) : castPt.sx;
    const bobY =
      rs.phase === 'fighting'
        ? lerp(h - 24, castPt.sy, fightDistNorm)
        : isFeeder
          ? castPt.sy
          : castPt.sy + (rs.bite?.floatOffsetY ?? 0);

    const lineSag = rs.phase === 'fighting' ? 0 : isFeeder ? 5 : 18;
    ctx.strokeStyle =
      rs.phase === 'fighting' && rs.lineLoadRatio > 0.72
        ? 'rgba(248, 113, 113, 0.92)'
        : isFeeder
          ? 'rgba(241, 245, 249, 0.74)'
          : 'rgba(241, 245, 249, 0.62)';
    ctx.lineWidth = rs.phase === 'fighting' ? 1.5 : isFeeder ? 1.1 : 0.95;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.quadraticCurveTo((tipX + bobX) * 0.5, (tipY + bobY) * 0.5 + lineSag, bobX, bobY);
    ctx.stroke();

    paintTackleMarker(ctx, bobX, bobY, rs, strengths.rigType, isSelected, nowMs);
  }
}
