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
import type { BakedBathymetry, GameCatalogs, GameState } from '../core/types';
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
  ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
  const tw = ctx.measureText(text).width + 12;
  const x = clamp(cx - tw * 0.5, 8, Math.max(8, width - tw - 8));
  const ty = Math.max(22, y);
  ctx.fillStyle = 'rgba(22, 32, 16, 0.86)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.1;
  ctx.fillRect(x, ty, tw, 17);
  ctx.strokeRect(x, ty, tw, 17);
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + tw * 0.5, ty + 8.5);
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
  ctx.strokeStyle = highlight ? 'rgba(253, 224, 71, 0.52)' : 'rgba(253, 224, 71, 0.24)';
  ctx.lineWidth = highlight ? 1.7 : 1.25;
  ctx.setLineDash([7, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  const mid = pts[Math.floor(pts.length / 2)]!;
  const windNote = windPenaltyRatio >= 0.03 ? ` · ветер -${Math.round(windPenaltyRatio * 100)}%` : '';
  ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = highlight ? 'rgba(254, 240, 138, 0.88)' : 'rgba(254, 249, 195, 0.62)';
  ctx.textAlign = 'center';
  ctx.fillText(`Предел заброса ${effectiveRangeMeters.toFixed(1)} м${windNote}`, mid.sx, mid.sy - 5);
  ctx.restore();
}

export function paintCastGuide(params: CastGuideParams): void {
  const { ctx, width, height, waterTopRatio, state, baked, catalogs, hoverX, hoverY } = params;
  const activeSlot = state.rigSlots[state.activeSlotIndex];
  const activeRs = state.rodStates[state.activeSlotIndex];
  const strengths = computeRigStrengths(activeSlot, state.inventory, catalogs.shop);
  const { sx, sy } = waterNormToScreen(hoverX, hoverY, width, height, waterTopRatio);

  if (!strengths || activeRs.phase === 'fighting' || activeRs.phase === 'snagged') {
    ctx.beginPath();
    ctx.ellipse(sx, sy, 13, 5.5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }

  const ev = evaluateCastTarget({
    targetX: hoverX,
    targetY: hoverY,
    baseRangeMeters: strengths.castRangeMeters,
    rigType: strengths.rigType,
    windSpeedMps: state.weather.windSpeedMps,
    waterSpanMeters: baked.waterSpanMeters,
  });

  if (!ev.coversWholeWaterbody) {
    drawMaxRangeArc(
      ctx,
      width,
      height,
      waterTopRatio,
      ev.maxNormRadius,
      ev.outOfRange,
      ev.effectiveRangeMeters,
      ev.windPenaltyRatio,
    );
  }

  const rigLabel =
    strengths.rigType === 'feeder'
      ? 'Донка'
      : strengths.rigType === 'spin'
        ? 'Спиннинг'
        : 'Поплавок';

  if (ev.outOfRange) {
    const land = waterNormToScreen(ev.landX, ev.landY, width, height, waterTopRatio);

    // Connector line showing actual landing spot on the arc
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(land.sx, land.sy);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Actual landing ring on the arc
    ctx.beginPath();
    ctx.ellipse(land.sx, land.sy, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Out-of-range reticle at cursor
    ctx.beginPath();
    ctx.ellipse(sx, sy, 13, 5.5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.88)';
    ctx.lineWidth = 1.7;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    const hint =
      strengths.rigType === 'float'
        ? `${ev.targetDistanceMeters.toFixed(1)} м · макс. ${ev.effectiveRangeMeters.toFixed(1)} м (нужна донка/матч)`
        : `${ev.targetDistanceMeters.toFixed(1)} м · макс. ${ev.effectiveRangeMeters.toFixed(1)} м`;
    drawPillTag(ctx, sx, sy - 27, width, hint, '#f87171', '#fecaca');
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(sx, sy, 13, 5.5, 0, 0, Math.PI * 2);
  ctx.strokeStyle = strengths.rigType === 'feeder' ? 'rgba(134, 239, 172, 0.88)' : 'rgba(254, 240, 138, 0.86)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  const tag = `${ev.targetDistanceMeters.toFixed(1)} м · ${rigLabel}`;
  drawPillTag(
    ctx,
    sx,
    sy - 26,
    width,
    tag,
    strengths.rigType === 'feeder' ? '#86efac' : '#fde047',
    '#fef9c3',
  );
  ctx.restore();
}
