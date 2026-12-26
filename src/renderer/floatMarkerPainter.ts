/**
 * Float tackle marker painter: waterline-anchored ripples, true submersion clipping,
 * over-depth lay-flat cue, bite pull drift, and auto-fading post-cast distance badge.
 */
import { getNightBlend } from '../core/ecology';
import { clamp } from '../core/rng';
import type { FloatDef, RodRuntimeState } from '../core/types';

export interface FloatMarkerParams {
  readonly ctx: CanvasRenderingContext2D;
  readonly x: number;
  readonly waterY: number;
  readonly rs: RodRuntimeState;
  readonly isSelected: boolean;
  readonly nowMs: number;
  readonly floatDef?: FloatDef | null;
  readonly simHour: number;
  readonly isOverDepth: boolean;
  readonly castLabelAlpha: number;
}

export function computeFloatPullOffsetX(rs: RodRuntimeState): number {
  if (rs.phase !== 'strike' || !rs.bite || rs.bite.signature !== 'dip_and_pull') return 0;
  const p = clamp(rs.bite.phaseElapsedSec / Math.max(0.1, rs.bite.phaseDurationSec), 0, 1);
  const dir = rs.castX >= 0.5 ? -1 : 1;
  return dir * p * 10;
}

export function computeFloatRenderOffsetY(rs: RodRuntimeState, nowMs: number): number {
  if (rs.phase === 'waiting') {
    return Math.sin(nowMs * 0.0026 + rs.slotIndex * 2.1) * 0.65;
  }
  const raw = rs.bite?.floatOffsetY ?? 0;
  // Soften upward lift so lift_lay rests naturally on the water surface instead of floating in midair
  return raw < 0 ? clamp(raw * 0.34, -3.6, 0) : clamp(raw, 0, 16);
}

function paintWaterlineRipples(
  ctx: CanvasRenderingContext2D,
  x: number,
  waterY: number,
  phase: RodRuntimeState['phase'],
  nowMs: number,
): void {
  if (phase === 'strike') {
    for (const offset of [0, 0.5]) {
      const t = (nowMs * 0.0014 + offset) % 1;
      const r = 6 + t * 18;
      const alpha = (1 - t) * 0.88;
      ctx.beginPath();
      ctx.ellipse(x, waterY + 1.5, r, r * 0.34, 0, 0, Math.PI * 2);
      ctx.strokeStyle = offset === 0 ? `rgba(253, 224, 71, ${alpha})` : `rgba(255, 255, 255, ${alpha * 0.8})`;
      ctx.lineWidth = 1.9 - t * 0.8;
      ctx.stroke();
    }
    return;
  }

  if (phase === 'nibble') {
    for (const offset of [0, 0.5]) {
      const t = (nowMs * 0.00095 + offset) % 1;
      const r = 5 + t * 12;
      const alpha = (1 - t) * 0.56;
      ctx.beginPath();
      ctx.ellipse(x, waterY + 1.5, r, r * 0.34, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(241, 245, 249, ${alpha})`;
      ctx.lineWidth = 1.25 - t * 0.4;
      ctx.stroke();
    }
    return;
  }

  const ringR = 6.5 + Math.sin(nowMs * 0.004) * 1.1;
  ctx.beginPath();
  ctx.ellipse(x, waterY + 1.5, ringR, ringR * 0.34, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.lineWidth = 1.0;
  ctx.stroke();
}

export function paintPostCastDistanceBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  distanceMeters: number,
  alpha: number,
): void {
  if (alpha <= 0.02 || distanceMeters <= 0) return;
  const text = `${distanceMeters.toFixed(1)} м`;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1) * 0.84;
  ctx.font = '600 9.5px "Segoe UI", system-ui, sans-serif';
  const tw = ctx.measureText(text).width + 10;
  const th = 14;
  const bx = x - tw * 0.5;
  const by = Math.max(18, y);

  ctx.fillStyle = 'rgba(18, 28, 16, 0.78)';
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.roundRect(bx, by, tw, th, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, by + th * 0.5 + 0.3);
  ctx.restore();
}

export function paintFloatMarker(params: FloatMarkerParams): void {
  const { ctx, x, waterY, rs, isSelected, nowMs, floatDef, simHour, isOverDepth, castLabelAlpha } = params;
  const style = floatDef?.visualStyle ?? 'classic';
  const night = getNightBlend(simHour);
  const offsetY = computeFloatRenderOffsetY(rs, nowMs);
  const floatY = waterY + offsetY;

  paintWaterlineRipples(ctx, x, waterY, rs.phase, nowMs);

  const restTilt = isOverDepth && rs.phase === 'waiting' ? 0.92 : style === 'quill' ? 0.14 : 0;
  const tilt = rs.bite ? rs.bite.floatTilt : restTilt;

  // Clip below the waterline so sinking floats visibly submerge beneath the water surface
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 30, waterY - 46, 60, 48.5);
  ctx.clip();

  ctx.translate(x, floatY);
  ctx.rotate(tilt);

  if (style === 'glow') {
    const glowAlpha = 0.28 + night * 0.45 + Math.sin(nowMs * 0.008) * 0.06;
    ctx.fillStyle = `rgba(74, 222, 128, ${glowAlpha})`;
    ctx.beginPath();
    ctx.arc(0, -12, 9 + night * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tipCol =
    rs.phase === 'strike'
      ? '#fde047'
      : style === 'glow'
        ? '#4ade80'
        : style === 'waggler'
          ? '#f97316'
          : style === 'bolognese'
            ? '#facc15'
            : '#ef4444';
  const antH = style === 'waggler' ? 16 : style === 'needle' ? 14 : 11;
  ctx.fillStyle = tipCol;
  ctx.fillRect(-1.3, -antH - 4, 2.6, antH);

  ctx.beginPath();
  ctx.ellipse(0, -3, style === 'needle' || style === 'quill' ? 2.5 : 4.2, style === 'quill' ? 7 : 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = style === 'waggler' || style === 'glow' ? '#1e293b' : style === 'bolognese' ? '#0284c7' : '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  if (style === 'classic' || style === 'quill') {
    ctx.beginPath();
    ctx.ellipse(0, -5.5, style === 'quill' ? 2.2 : 3.8, 3, 0, Math.PI, 0);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
  }
  ctx.restore();

  if (rs.phase === 'waiting' && castLabelAlpha > 0.02) {
    paintPostCastDistanceBadge(ctx, x, waterY - 35, rs.lineOutMeters, castLabelAlpha);
    return;
  }

  if (rs.phase === 'strike' || isSelected) {
    const label = rs.phase === 'strike' ? `[${rs.slotIndex + 1}] !` : `${rs.slotIndex + 1}`;
    ctx.save();
    ctx.font = rs.phase === 'strike' ? 'bold 11px system-ui, sans-serif' : 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeText(label, x, waterY - 22);
    ctx.fillStyle = rs.phase === 'strike' ? '#fde047' : 'rgba(255, 255, 255, 0.88)';
    ctx.fillText(label, x, waterY - 22);
    ctx.restore();
  }
}
