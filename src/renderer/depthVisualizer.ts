/**
 * Toggleable Fog-of-Depth & 3D Snag overlay on the fishing panorama canvas.
 * Shows only bathymetry cells revealed by probing, bottom dragging, or echo sounder.
 */
import { isFogRevealed } from '../core/bathymetry';
import { DEFAULT_PHOTO_DIMS, isScreenPointInWater, type PhotoDimensions } from '../core/shoreline';
import type { BakedBathymetry, WaterbodyConfig, WaterbodyEcosystem } from '../core/types';
import { WATER_BOTTOM_RATIO, WATER_TOP_RATIO } from './fishingSceneRenderer';

let cachedCanvas: HTMLCanvasElement | null = null;
let cachedKey = '';

function hashFogMask(mask: Uint8Array): number {
  let h = 2166136261;
  for (let i = 0; i < mask.length; i++) {
    h ^= mask[i]!;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function paintDepthCells(
  targetCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  top: number,
  waterH: number,
  topRatio: number,
  baked: BakedBathymetry,
  eco: WaterbodyEcosystem,
  waterbody: WaterbodyConfig | undefined,
  photoDims: PhotoDimensions,
): void {
  const step = 4;
  const cellW = (width / baked.width) * step;
  const cellH = (waterH / baked.height) * step;

  for (let gy = 0; gy < baked.height; gy += step) {
    for (let gx = 0; gx < baked.width; gx += step) {
      const sx = (gx / baked.width) * width;
      const sy = top + (gy / baked.height) * waterH;
      if (
        waterbody &&
        !isScreenPointInWater(sx + cellW * 0.5, sy + cellH * 0.5, width, height, waterbody, photoDims, topRatio)
      ) {
        continue;
      }

      if (!isFogRevealed(eco.fogMask, gx, gy)) {
        targetCtx.fillStyle = 'rgba(2, 6, 23, 0.28)';
        targetCtx.fillRect(sx, sy, cellW + 0.5, cellH + 0.5);
        continue;
      }

      const idx = gy * baked.width + gx;
      const depth = baked.depthGrid[idx] ?? 1.5;
      const sub = baked.substrateGrid[idx] ?? 0;

      const dNorm = Math.min(1, depth / 6.5);
      let color: string;
      if (sub === 2) {
        color = `rgba(250, 204, 21, ${0.22 + dNorm * 0.25})`; // shell
      } else if (sub === 1) {
        color = `rgba(16, 185, 129, ${0.18 + dNorm * 0.24})`; // silt
      } else if (sub === 3) {
        color = `rgba(203, 213, 225, ${0.2 + dNorm * 0.22})`; // pebble
      } else {
        color = `rgba(56, 189, 248, ${0.2 + dNorm * 0.35})`; // sand
      }
      targetCtx.fillStyle = color;
      targetCtx.fillRect(sx, sy, cellW + 0.5, cellH + 0.5);
    }
  }
}

export function renderDepthOverlay(params: {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly baked: BakedBathymetry;
  readonly eco: WaterbodyEcosystem;
  readonly showsSnags: boolean;
  readonly waterTopRatio?: number;
  readonly waterbody?: WaterbodyConfig;
  readonly photoDims?: PhotoDimensions;
}): void {
  const { ctx, width, height, baked, eco, showsSnags, waterbody } = params;
  const photoDims = params.photoDims ?? DEFAULT_PHOTO_DIMS;
  const topRatio = params.waterTopRatio ?? WATER_TOP_RATIO;
  const top = height * topRatio;
  const waterH = height * (WATER_BOTTOM_RATIO - topRatio);

  ctx.save();
  if (typeof document !== 'undefined') {
    const rw = Math.max(1, Math.round(width));
    const rh = Math.max(1, Math.round(height));
    const key = `${baked.waterbodyId}|${rw}|${rh}|${topRatio.toFixed(3)}|${photoDims.width}x${photoDims.height}|${hashFogMask(eco.fogMask)}`;
    if (!cachedCanvas) cachedCanvas = document.createElement('canvas');
    if (cachedKey !== key || cachedCanvas.width !== rw || cachedCanvas.height !== rh) {
      cachedCanvas.width = rw;
      cachedCanvas.height = rh;
      const offCtx = cachedCanvas.getContext('2d');
      if (offCtx) {
        offCtx.clearRect(0, 0, rw, rh);
        paintDepthCells(offCtx, width, height, top, waterH, topRatio, baked, eco, waterbody, photoDims);
        cachedKey = key;
      }
    }
    ctx.drawImage(cachedCanvas, 0, 0, width, height);
  } else {
    paintDepthCells(ctx, width, height, top, waterH, topRatio, baked, eco, waterbody, photoDims);
  }

  // Structural echo sounder shows 3D snags directly!
  if (showsSnags) {
    for (const snag of baked.snags) {
      const sx = snag.x * width;
      const sy = top + snag.y * waterH;
      const rx = snag.radiusNorm * width;
      const ry = snag.radiusNorm * waterH * 0.7;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(217, 119, 6, 0.38)';
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Коряга (${snag.heightAboveBottomMeters.toFixed(1)} м)`, sx, sy - ry - 4);
    }
  }

  ctx.restore();
}
