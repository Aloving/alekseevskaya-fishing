/**
 * Foreground bank, 3 simultaneous bending rods, fishing lines, bobber/fight/snag markers, and user pins.
 */
import { getNightBlend } from '../core/ecology';
import { computeRigStrengths } from '../core/inventory';
import { clamp, lerp } from '../core/rng';
import type { GameCatalogs, GameState, RodRuntimeState, UserMapPin } from '../core/types';
import { mixColor, WATER_BOTTOM_RATIO, waterNormToScreen } from './sceneMath';

export function paintUserPins(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pins: readonly UserMapPin[],
  waterbodyId: string,
): void {
  for (const pin of pins) {
    if (pin.waterbodyId !== waterbodyId) continue;
    const { sx, sy } = waterNormToScreen(pin.x, pin.y, w, h);
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(15,23,42,0.82)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    const tw = ctx.measureText(pin.label).width;
    ctx.fillRect(sx - tw * 0.5 - 4, sy - 21, tw + 8, 14);
    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pin.label, sx, sy - 14);
  }
}

function paintTackleMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rs: RodRuntimeState,
  isSelected: boolean,
  nowMs: number,
): void {
  if (rs.phase === 'fighting') {
    const r = 10 + Math.sin(nowMs * 0.018) * 6;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.6, r * 0.65, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    return;
  }

  if (rs.phase === 'snagged') {
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ ЗАЦЕП', x, y - 10);
    return;
  }

  const pulse = rs.phase === 'strike' ? 1.8 : rs.phase === 'nibble' ? 1.25 : 1;
  const ringR = (9 + Math.sin(nowMs * 0.008) * 2.5) * pulse;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, ringR, ringR * 0.35, 0, 0, Math.PI * 2);
  ctx.strokeStyle = rs.phase === 'strike' ? 'rgba(251, 191, 36, 0.92)' : 'rgba(255,255,255,0.48)';
  ctx.lineWidth = rs.phase === 'strike' ? 2.4 : 1.2;
  ctx.stroke();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rs.bite?.floatTilt ?? 0);
  ctx.fillStyle = rs.phase === 'strike' ? '#fde047' : '#ef4444';
  ctx.fillRect(-1.5, -17, 3, 12);
  ctx.beginPath();
  ctx.ellipse(0, -3, 5, 7, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -6, 4.6, 3.6, 0, Math.PI, 0);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = rs.phase === 'strike' ? '#fde047' : isSelected ? '#38bdf8' : 'rgba(226,232,240,0.85)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(rs.phase === 'strike' ? `[${rs.slotIndex + 1}] !` : `${rs.slotIndex + 1}`, x, y - 24);
}

export function paintShorelineAndRods(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nowMs: number,
  state: GameState,
  catalogs: GameCatalogs,
): void {
  const bot = h * WATER_BOTTOM_RATIO;
  const night = getNightBlend(state.player.simHour);

  const bankG = ctx.createLinearGradient(0, bot - 6, 0, h);
  bankG.addColorStop(0, mixColor([118, 134, 72], [24, 34, 22], night));
  bankG.addColorStop(1, mixColor([58, 72, 34], [12, 18, 12], night));
  ctx.fillStyle = bankG;
  ctx.fillRect(0, bot, w, h - bot);

  ctx.fillStyle = mixColor([194, 174, 128], [52, 48, 36], night);
  ctx.fillRect(0, bot - 3, w, 6);

  const slotAnchors = [0.24, 0.5, 0.76];
  for (const idx of [0, 1, 2] as const) {
    const slot = state.rigSlots[idx];
    const rs = state.rodStates[idx];
    const isSelected = idx === state.activeSlotIndex;
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    if (!strengths) continue;

    const buttX = w * (slotAnchors[idx] ?? 0.5);
    const buttY = h + 4;

    ctx.strokeStyle = '#5c4028';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(buttX, bot + 18);
    ctx.lineTo(buttX, bot - 14);
    ctx.stroke();

    const castPt = waterNormToScreen(rs.castX, rs.castY, w, h);
    const bend = rs.phase === 'fighting' ? rs.rodLoadRatio * 52 : rs.phase === 'strike' ? 14 : 0;
    const tipBaseX =
      rs.phase === 'idle' ? buttX + (idx === 0 ? 18 : idx === 2 ? -18 : 0) : lerp(buttX, castPt.sx, 0.14);
    const tipBaseY = bot - (isSelected ? 78 : 64) + bend * 0.65;

    ctx.strokeStyle = isSelected ? '#f59e0b' : '#b48a5a';
    ctx.lineWidth = isSelected ? 4.5 : 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(buttX, buttY);
    ctx.quadraticCurveTo(lerp(buttX, tipBaseX, 0.45), lerp(buttY, tipBaseY, 0.55) - bend * 0.45, tipBaseX, tipBaseY);
    ctx.stroke();

    if (isSelected) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`#${idx + 1}`, buttX, bot + 22);
    }

    if (rs.phase === 'idle') continue;

    const fightDistNorm = rs.hooked
      ? clamp(rs.hooked.distanceMeters / Math.max(8, rs.hooked.initialDistanceMeters), 0.12, 1)
      : 1;
    const bobX = rs.phase === 'fighting' ? lerp(buttX, castPt.sx, fightDistNorm) : castPt.sx;
    const bobY =
      rs.phase === 'fighting' ? lerp(bot - 10, castPt.sy, fightDistNorm) : castPt.sy + (rs.bite?.floatOffsetY ?? 0);

    ctx.strokeStyle =
      rs.phase === 'fighting' && rs.lineLoadRatio > 0.72 ? 'rgba(248, 113, 113, 0.92)' : 'rgba(241, 245, 249, 0.7)';
    ctx.lineWidth = rs.phase === 'fighting' ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(tipBaseX, tipBaseY);
    ctx.quadraticCurveTo(
      (tipBaseX + bobX) * 0.5,
      (tipBaseY + bobY) * 0.5 + (rs.phase === 'fighting' ? 0 : 12),
      bobX,
      bobY,
    );
    ctx.stroke();

    paintTackleMarker(ctx, bobX, bobY, rs, isSelected, nowMs);
  }
}
