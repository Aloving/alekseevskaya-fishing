/**
 * Authentic Russian Fishing 1.6 Vertical Rods, Reels, Red Active Arrow, and Feeder Bells.
 * Renders upright rods in the foreground reeds with cork grip, reel, rings, red/quiver tip,
 * dynamic fight bend, taut fishing line, and delegates water markers to tackleMarkerPainter.
 */
import { computeRigStrengths } from '../core/inventory';
import { clamp, lerp } from '../core/rng';
import type { GameCatalogs, GameState, RigType } from '../core/types';
import { WATER_TOP_RATIO, waterNormToScreen } from './sceneMath';
import { paintFeederBell, paintTackleMarker, paintUserPins } from './tackleMarkerPainter';

export { paintUserPins };

function paintVerticalRR16Rod(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  h: number,
  bendPx: number,
  castPt: { sx: number; sy: number },
  rigType: RigType,
  isSelected: boolean,
  isCast: boolean,
  isBiting: boolean,
): { tipX: number; tipY: number } {
  const rodHeight = Math.min(285, h * 0.48);
  const handleTopY = h - 78;
  const bendDir = isCast ? Math.sign(castPt.sx - baseX) || 1 : 0;
  const tipX = baseX + bendDir * bendPx * 0.72;
  const tipY = h - rodHeight + Math.abs(bendPx) * 0.45;
  const ctrlX = baseX + bendDir * bendPx * 0.16;
  const ctrlY = h - rodHeight * 0.56;

  // Matte black carbon/fiberglass blank (feeder slightly thicker near butt)
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#14171a';
  ctx.lineWidth = rigType === 'feeder' ? 5.2 : 4.6;
  ctx.beginPath();
  ctx.moveTo(baseX, handleTopY);
  ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
  ctx.stroke();

  // Subtle metallic highlight along rod shaft
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(baseX - 1, handleTopY);
  ctx.quadraticCurveTo(ctrlX - 1, ctrlY, tipX - 0.5, tipY);
  ctx.stroke();

  // Upper tip section: bright chartreuse/orange quiver-tip for feeder, iconic RR red for float
  const tipStartT = rigType === 'feeder' ? 0.74 : 0.78;
  const sx =
    (1 - tipStartT) * (1 - tipStartT) * baseX +
    2 * (1 - tipStartT) * tipStartT * ctrlX +
    tipStartT * tipStartT * tipX;
  const sy =
    (1 - tipStartT) * (1 - tipStartT) * handleTopY +
    2 * (1 - tipStartT) * tipStartT * ctrlY +
    tipStartT * tipStartT * tipY;
  ctx.strokeStyle = isBiting ? '#fde047' : rigType === 'feeder' ? '#f97316' : '#dc2626';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Guide rings along the blank
  ctx.fillStyle = '#0f172a';
  for (const t of [0.28, 0.48, 0.66, 0.82]) {
    const gx = (1 - t) * (1 - t) * baseX + 2 * (1 - t) * t * ctrlX + t * t * tipX;
    const gy = (1 - t) * (1 - t) * handleTopY + 2 * (1 - t) * t * ctrlY + t * t * tipY;
    ctx.fillRect(gx - 4.5, gy - 1.5, 4, 3);
  }

  // Warm orange-tan cork handle
  const corkGrad = ctx.createLinearGradient(baseX - 5, 0, baseX + 5, 0);
  corkGrad.addColorStop(0, '#a16207');
  corkGrad.addColorStop(0.45, '#f59e0b');
  corkGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = corkGrad;
  ctx.fillRect(baseX - 4.5, handleTopY, 9, 82);
  ctx.strokeStyle = '#3b1f08';
  ctx.lineWidth = 1;
  ctx.strokeRect(baseX - 4.5, handleTopY, 9, 82);

  // Reel seat + spinning reel silhouette on left side of grip
  const reelY = handleTopY + 26;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(baseX - 5.5, reelY - 12, 11, 24);
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.ellipse(baseX - 13, reelY + 2, 7.5, 10, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(baseX - 13, reelY + 2);
  ctx.lineTo(baseX - 20, reelY + 12);
  ctx.stroke();

  // Iconic bright red arrow pointing at active slot reel
  if (isSelected) {
    const ax = baseX - 24;
    const ay = reelY;
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - 12, ay - 9);
    ctx.lineTo(ax - 9, ay - 3);
    ctx.lineTo(ax - 19, ay - 5);
    ctx.lineTo(ax - 19, ay + 5);
    ctx.lineTo(ax - 9, ay + 3);
    ctx.lineTo(ax - 12, ay + 9);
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
      ctx,
      baseX,
      h,
      bend,
      castPt,
      strengths.rigType,
      isSelected,
      rs.phase !== 'idle',
      rs.phase === 'strike',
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
    ctx.lineWidth = rs.phase === 'fighting' ? 1.6 : isFeeder ? 1.15 : 1.0;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.quadraticCurveTo((tipX + bobX) * 0.5, (tipY + bobY) * 0.5 + lineSag, bobX, bobY);
    ctx.stroke();

    paintTackleMarker(ctx, bobX, bobY, rs, strengths.rigType, isSelected, nowMs);
  }
}
