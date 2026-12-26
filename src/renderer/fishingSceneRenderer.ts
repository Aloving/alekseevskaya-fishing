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
import { DEFAULT_PHOTO_DIMS, isScreenPointInWater, type PhotoDimensions } from '../core/shoreline';
import { drawPhotoBackdropWithAtmosphere, getLoadedBackdrop } from './backdropLoader';
import { paintCastGuide } from './castGuidePainter';
import { renderDepthOverlay } from './depthVisualizer';
import { WATER_BOTTOM_RATIO, WATER_TOP_RATIO, waterNormToScreen } from './sceneMath';
import { paintSkyAndFarBank } from './skyAndBankPainter';
import { paintShorelineAndRods, paintUserPins } from './tacklePainter';
import { isOpenWaterVisual, paintWaterSurface } from './waterPainter';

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
  readonly movedAtMs?: number;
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
  waterbody: WaterbodyConfig,
  baked: BakedBathymetry,
  eco: WaterbodyEcosystem,
  photoDims: PhotoDimensions,
): void {
  const top = h * waterTopRatio;
  const waterH = h * (WATER_BOTTOM_RATIO - waterTopRatio);
  const wind = state.weather.windSpeedMps;
  const isRainy = state.weather.condition === 'rain' || state.weather.condition === 'storm';
  const isStorm = state.weather.condition === 'storm';

  ctx.fillStyle = 'rgba(255,255,255,0.11)';
  for (let i = 0; i < 18; i++) {
    const ny = i / 18;
    const ry = top + 12 + ny * (waterH - 18);
    const rx = ((i * 211 + nowMs * (0.012 + wind * 0.003)) % (w + 100)) - 50;
    const rw = 18 + ny * 34;
    const midX = rx + rw * 0.5;
    const midNx = clamp(midX / Math.max(1, w), 0, 1);
    if (!isOpenWaterVisual(baked, waterbody, midNx, ny)) continue;
    if (!isScreenPointInWater(midX, ry, w, h, waterbody, photoDims, waterTopRatio)) continue;
    ctx.fillRect(rx, ry, rw, 1.2);
  }

  // Open-water raindrop splash rings (never drawn over foreground reeds or dry shore)
  if (isRainy) {
    const drops = isStorm ? 14 : 9;
    for (let i = 0; i < drops; i++) {
      const slot = Math.floor(nowMs / 1100 + i * 0.43);
      const nx = 0.24 + ((i * 0.31 + slot * 0.17) % 0.5);
      const ny = 0.14 + ((i * 0.41 + slot * 0.23) % 0.72);
      if (!isOpenWaterVisual(baked, waterbody, nx, ny)) continue;
      const phase = (nowMs * 0.0014 + i * 0.37) % 1;
      const { sx, sy } = waterNormToScreen(nx, ny, w, h, waterTopRatio);
      if (!isScreenPointInWater(sx, sy, w, h, waterbody, photoDims, waterTopRatio)) continue;
      ctx.beginPath();
      ctx.ellipse(sx, sy, phase * 13, phase * 5, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(224,242,254,${(1 - phase) * 0.36})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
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
  const isRainy = state.weather.condition === 'rain' || state.weather.condition === 'storm';
  const isStorm = state.weather.condition === 'storm';

  const waterTopRatio = waterbody.waterHorizonRatio ?? WATER_TOP_RATIO;
  const photo = getLoadedBackdrop(waterbody.backgroundImage);
  const photoDims: PhotoDimensions = photo
    ? { width: photo.naturalWidth, height: photo.naturalHeight }
    : DEFAULT_PHOTO_DIMS;
  if (photo) {
    drawPhotoBackdropWithAtmosphere({
      ctx,
      img: photo,
      width,
      height,
      simHour: state.player.simHour,
      condition: state.weather.condition,
      nowMs,
      framing: waterbody.backdropFraming,
    });
    drawSubtlePhotoRipplesAndChum(
      ctx,
      width,
      height,
      waterTopRatio,
      nowMs,
      state,
      waterbody,
      baked,
      eco,
      photoDims,
    );
  } else {
    ctx.clearRect(0, 0, width, height);
    paintSkyAndFarBank(ctx, width, height, state.player.simHour, waterbody, isRainy, isStorm, nowMs);
    paintWaterSurface(ctx, width, height, nowMs, state, waterbody, eco, baked);
  }

  if (params.showDepthOverlay) {
    renderDepthOverlay({
      ctx,
      width,
      height,
      baked,
      eco,
      showsSnags: params.showsSnags,
      waterTopRatio,
      waterbody,
      photoDims,
    });
  }

  paintUserPins(ctx, width, height, state.userPins, waterbody.id, waterTopRatio);
  paintShorelineAndRods(ctx, width, height, nowMs, state, catalogs, waterTopRatio, waterbody, photoDims);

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
        nowMs,
        hoverMovedAtMs: hover.movedAtMs,
      });
    }
  }

  if (isRainy) {
    ctx.strokeStyle = isStorm ? 'rgba(203, 235, 255, 0.48)' : 'rgba(186, 230, 253, 0.32)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    const windSlant = clamp(state.weather.windSpeedMps * 1.15, 3, 14);
    const count = isStorm ? 115 : 70;
    for (let i = 0; i < count; i++) {
      const rx = ((i * 97 + nowMs * (0.18 + windSlant * 0.012)) % (width + 60)) - 30;
      const ry = ((i * 59 + nowMs * 0.88) % (height + 40)) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - windSlant, ry + (isStorm ? 22 : 14));
    }
    ctx.stroke();
  }
}
