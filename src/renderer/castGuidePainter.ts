/**
 * Renders the subtle cast-range arc and smart aiming reticle on the water surface.
 * Uses the exact core cast geometry so players see float reach limits vs full-water feeder freedom.
 */
import { computeRigStrengths } from '../core/inventory';
import { clamp } from '../core/rng';
import {
  CAST_ORIGIN_X,
  CAST_ORIGIN_Y,
  CAST_X_SCALE,
  evaluateCastTarget,
} from '../core/simulation';
import type { BakedBathymetry, GameCatalogs, GameState, RodRuntimeState } from '../core/types';
import { waterNormToScreen } from './sceneMath';

export interface CastGuideParams {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly waterTopRatio: number;
  readonly state: GameState;
  readonly baked: BakedBathymetry;
  readonly catalogs: GameCatalogs;
  readonly hoverX: number;
  readonly hoverY: number;
  readonly nowMs?: number;
  readonly hoverMovedAtMs?: number;
}

const WAITING_HOVER_HOLD_MS = 1700;
const WAITING_HOVER_FADE_MS = 700;

export function computeCastGuideAlpha(
  phase: RodRuntimeState['phase'],
  nowMs?: number,
  hoverMovedAtMs?: number,
): number {
  if (phase !== 'idle' && phase !== 'waiting') return 0;
  if (phase === 'idle' || nowMs === undefined || hoverMovedAtMs === undefined) return 1;
  const idleMs = nowMs - hoverMovedAtMs;
  if (idleMs <= WAITING_HOVER_HOLD_MS) return 1;
  return clamp(1 - (idleMs - WAITING_HOVER_HOLD_MS) / WAITING_HOVER_FADE_MS, 0, 1);
}

function drawPillTag(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  width: number,
  text: string,
  borderColor: string,
  textColor: string,
): void {
  ctx.font = '600 9.5px "Segoe UI", system-ui, sans-serif';
  const tw = ctx.measureText(text).width + 10;
  const th = 15;
  const x = clamp(cx - tw * 0.5, 8, Math.max(8, width - tw - 8));
  const ty = Math.max(20, y);
  ctx.fillStyle = 'rgba(20, 30, 16, 0.78)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.roundRect(x, ty, tw, th, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + tw * 0.5, ty + th * 0.5 + 0.3);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

function drawMaxRangeArc(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  waterTopRatio: number,
  maxNormRadius: number,
  highlight: boolean,
  showLabel: boolean,
  effectiveRangeMeters: number,
  windPenaltyRatio: number,
): void {
  const pts: { sx: number; sy: number }[] = [];
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const angle = Math.PI - (i / steps) * Math.PI;
    const nx = CAST_ORIGIN_X + (Math.cos(angle) * maxNormRadius) / CAST_X_SCALE;
    const ny = CAST_ORIGIN_Y - Math.sin(angle) * maxNormRadius;
    if (nx < 0.02 || nx > 0.98 || ny < 0.04 || ny > 0.95) continue;
    pts.push(waterNormToScreen(nx, ny, width, height, waterTopRatio));
  }
  if (pts.length < 2) return;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0]!.sx, pts[0]!.sy);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i]!.sx, pts[i]!.sy);
  }
  ctx.strokeStyle = highlight ? 'rgba(253, 224, 71, 0.5)' : 'rgba(253, 224, 71, 0.22)';
  ctx.lineWidth = highlight ? 1.6 : 1.15;
  ctx.setLineDash([7, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  if (showLabel) {
    const mid = pts[Math.floor(pts.length / 2)]!;
    const windNote = windPenaltyRatio >= 0.03 ? ` · ветер -${Math.round(windPenaltyRatio * 100)}%` : '';
    ctx.font = '600 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = highlight ? 'rgba(254, 240, 138, 0.86)' : 'rgba(254, 249, 195, 0.58)';
    ctx.textAlign = 'center';
    ctx.fillText(`Предел ${effectiveRangeMeters.toFixed(1)} м${windNote}`, mid.sx, mid.sy - 5);
  }
  ctx.restore();
}

export function paintCastGuide(params: CastGuideParams): void {
  const {
    ctx,
    width,
    height,
    waterTopRatio,
    state,
    baked,
    catalogs,
    hoverX,
    hoverY,
    nowMs,
    hoverMovedAtMs,
  } = params;
  const activeSlot = state.rigSlots[state.activeSlotIndex];
  const activeRs = state.rodStates[state.activeSlotIndex];
  const strengths = computeRigStrengths(activeSlot, state.inventory, catalogs.shop);
  const guideAlpha = computeCastGuideAlpha(activeRs.phase, nowMs, hoverMovedAtMs);
  if (!strengths || guideAlpha <= 0.02) return;

  const { sx, sy } = waterNormToScreen(hoverX, hoverY, width, height, waterTopRatio);
  const ev = evaluateCastTarget({
    targetX: hoverX,
    targetY: hoverY,
    baseRangeMeters: strengths.castRangeMeters,
    rigType: strengths.rigType,
    windSpeedMps: state.weather.windSpeedMps,
    waterSpanMeters: baked.waterSpanMeters,
  });

  ctx.save();
  ctx.globalAlpha = guideAlpha;

  if (!ev.coversWholeWaterbody) {
    drawMaxRangeArc(
      ctx,
      width,
      height,
      waterTopRatio,
      ev.maxNormRadius,
      ev.outOfRange,
      activeRs.phase === 'idle' || ev.outOfRange,
      ev.effectiveRangeMeters,
      ev.windPenaltyRatio,
    );
  }

  if (ev.outOfRange) {
    const land = waterNormToScreen(ev.landX, ev.landY, width, height, waterTopRatio);

    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(land.sx, land.sy);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.52)';
    ctx.lineWidth = 1.15;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.ellipse(land.sx, land.sy, 10, 4.2, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.88)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(sx, sy, 12, 5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.84)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    const hint = `${ev.targetDistanceMeters.toFixed(1)} м · макс. ${ev.effectiveRangeMeters.toFixed(1)} м`;
    drawPillTag(ctx, sx, sy - 23, width, hint, '#f87171', '#fecaca');
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.ellipse(sx, sy, 12, 5, 0, 0, Math.PI * 2);
  ctx.strokeStyle = strengths.rigType === 'feeder' ? 'rgba(134, 239, 172, 0.82)' : 'rgba(254, 240, 138, 0.8)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  const tag = `${ev.targetDistanceMeters.toFixed(1)} м`;
  drawPillTag(
    ctx,
    sx,
    sy - 22,
    width,
    tag,
    strengths.rigType === 'feeder' ? 'rgba(134, 239, 172, 0.72)' : 'rgba(253, 224, 71, 0.72)',
    '#fef9c3',
  );
  ctx.restore();
}
