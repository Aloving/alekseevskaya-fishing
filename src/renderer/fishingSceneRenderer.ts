/**
 * Panoramic scene compositor: uses real/generated photo backdrop when configured
 * (with smooth procedural fallback while loading), layered water ripples, chum,
 * Fog-of-Depth overlay, user pins, vertical RR 1.6 rods, and rain FX.
 */
import type {
  BakedBathymetry,
  GameCatalogs,
  GameState,
  WaterbodyConfig,
  WaterbodyEcosystem,
} from '../core/types';
import { sampleBathymetry } from '../core/bathymetry';
import { getCurrentSimHours } from '../core/simulation';
import { clamp } from '../core/rng';
import { drawPhotoBackdropWithAtmosphere, getLoadedBackdrop } from './backdropLoader';
import { paintCastGuide } from './castGuidePainter';
import { renderDepthOverlay } from './depthVisualizer';
import { WATER_BOTTOM_RATIO, WATER_TOP_RATIO, waterNormToScreen } from './sceneMath';
import { paintSkyAndFarBank } from './skyAndBankPainter';
import { paintShorelineAndRods, paintUserPins } from './tacklePainter';
import { paintWaterSurface } from './waterPainter';

export {
  WATER_BOTTOM_RATIO,
  WATER_TOP_RATIO,
  screenToWaterNorm,
  waterNormToScreen,
} from './sceneMath';

export interface SceneHoverState {
  readonly waterX: number;
  readonly waterY: number;
  readonly inWater: boolean;
}

export interface FishingSceneRenderParams {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly nowMs: number;
  readonly state: GameState;
  readonly waterbody: WaterbodyConfig;
  readonly baked: BakedBathymetry;
  readonly eco: WaterbodyEcosystem;
  readonly catalogs: GameCatalogs;
  readonly showDepthOverlay: boolean;
  readonly showsSnags: boolean;
  readonly hover: SceneHoverState;
  readonly chumPreview?: { readonly radiusNorm: number; readonly name: string } | null;
}

function drawSubtlePhotoRipplesAndChum(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  waterTopRatio: number,
  nowMs: number,
  state: GameState,
  eco: WaterbodyEcosystem,
): void {
  const top = h * waterTopRatio;
  const waterH = h * (WATER_BOTTOM_RATIO - waterTopRatio);
  const wind = state.weather.windSpeedMps;

  ctx.fillStyle = 'rgba(255,255,255,0.11)';
  for (let i = 0; i < 18; i++) {
    const t = i / 18;
    const ry = top + 12 + t * (waterH - 18);
    const rx = ((i * 211 + nowMs * (0.012 + wind * 0.003)) % (w + 100)) - 50;
    ctx.fillRect(rx, ry, 18 + t * 34, 1.2);
  }

  const curHours = getCurrentSimHours(state);
  for (const patch of eco.chumPatches) {
    const age = curHours - patch.createdAtHours;
    if (age < 0 || age >= patch.durationGameHours) continue;
    const alpha = clamp(1 - age / patch.durationGameHours, 0.14, 0.85);
    const { sx, sy } = waterNormToScreen(patch.x, patch.y, w, h, waterTopRatio);
    const r = patch.radiusNorm * w * 0.52 * (1 + Math.sin(nowMs * 0.004) * 0.1);
    ctx.beginPath();
    ctx.ellipse(sx, sy, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(217, 169, 82, ${alpha * 0.22})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(253, 224, 71, ${alpha * 0.45})`;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

export function renderFishingScene(params: FishingSceneRenderParams): void {
  const { ctx, width, height, nowMs, state, waterbody, baked, eco, catalogs, hover } = params;
  ctx.clearRect(0, 0, width, height);
  const isRainy = state.weather.condition === 'rain' || state.weather.condition === 'storm';
  const isStorm = state.weather.condition === 'storm';

  const waterTopRatio = waterbody.waterHorizonRatio ?? WATER_TOP_RATIO;
  const photo = getLoadedBackdrop(waterbody.backgroundImage);
  if (photo) {
    drawPhotoBackdropWithAtmosphere({
      ctx,
      img: photo,
      width,
      height,
      simHour: state.player.simHour,
      condition: state.weather.condition,
      nowMs,
    });
    drawSubtlePhotoRipplesAndChum(ctx, width, height, waterTopRatio, nowMs, state, eco);
  } else {
    paintSkyAndFarBank(ctx, width, height, state.player.simHour, waterbody, isRainy, isStorm, nowMs);
    paintWaterSurface(ctx, width, height, nowMs, state, waterbody, eco);
  }

  if (params.showDepthOverlay) {
    renderDepthOverlay({ ctx, width, height, baked, eco, showsSnags: params.showsSnags, waterTopRatio });
  }

  paintUserPins(ctx, width, height, state.userPins, waterbody.id, waterTopRatio);
  paintShorelineAndRods(ctx, width, height, nowMs, state, catalogs, waterTopRatio);

  if (hover.inWater) {
    const { sx, sy } = waterNormToScreen(hover.waterX, hover.waterY, width, height, waterTopRatio);
    if (params.chumPreview) {
      const r = params.chumPreview.radiusNorm * width * 0.52;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.95)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#fef08a';
      ctx.fill();

      const depth = sampleBathymetry(baked, hover.waterX, hover.waterY).depthMeters;
      const tag = `🥣 Бросить сюда · ${depth.toFixed(1)} м`;
      ctx.font = '700 11px "Segoe UI", sans-serif';
      const tw = ctx.measureText(tag).width + 14;
      const ty = Math.max(24, sy - r * 0.36 - 24);
      ctx.fillStyle = 'rgba(30, 46, 16, 0.88)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.fillRect(sx - tw / 2, ty, tw, 18);
      ctx.strokeRect(sx - tw / 2, ty, tw, 18);
      ctx.fillStyle = '#fef9c3';
      ctx.textAlign = 'center';
      ctx.fillText(tag, sx, ty + 13);
      ctx.textAlign = 'start';
    } else {
      paintCastGuide({
        ctx,
        width,
        height,
        waterTopRatio,
        state,
        baked,
        catalogs,
        hoverX: hover.waterX,
        hoverY: hover.waterY,
      });
    }
  }

  if (isRainy) {
    ctx.strokeStyle = isStorm ? 'rgba(203, 235, 255, 0.52)' : 'rgba(186, 230, 253, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const count = isStorm ? 120 : 75;
    for (let i = 0; i < count; i++) {
      const rx = ((i * 97 + nowMs * 0.25) % (width + 60)) - 30;
      const ry = ((i * 59 + nowMs * 0.92) % (height + 40)) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - (isStorm ? 10 : 5), ry + (isStorm ? 22 : 14));
    }
    ctx.stroke();
  }
}
