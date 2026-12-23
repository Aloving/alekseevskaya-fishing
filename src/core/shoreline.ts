/**
 * Pure photo-space backdrop framing & shoreline polyline geometry.
 * Shared by core bathymetry, canvas pointer hit-testing, water ripples, fighting bounds, and depth overlay.
 * Zero DOM, zero Math.random, zero Date.now.
 */
import { clamp } from './rng';
import type { BackdropFraming, NormPoint, WaterbodyConfig } from './types';

export interface BackdropCropRect {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
}

export interface PhotoDimensions {
  readonly width: number;
  readonly height: number;
}

export const DEFAULT_PHOTO_DIMS: PhotoDimensions = { width: 1024, height: 768 };
const CANONICAL_VIEW_W = 1000;
const CANONICAL_VIEW_H = 640;

export function samplePolylineY(
  points: readonly NormPoint[] | undefined,
  x: number,
  fallbackY: number,
): number {
  if (!points || points.length === 0) return fallbackY;
  const first = points[0]!;
  if (points.length === 1 || x <= first[0]) return first[1];
  const last = points[points.length - 1]!;
  if (x >= last[0]) return last[1];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (x >= a[0] && x <= b[0]) {
      const span = Math.max(1e-6, b[0] - a[0]);
      const t = (x - a[0]) / span;
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return last[1];
}

/**
 * Aspect-preserving cover-fit crop rectangle in source image pixels,
 * supporting a subtle zoom (> 1) and focal anchor (0..1) with strict image-edge clamping.
 */
export function computeBackdropCrop(
  imgW: number,
  imgH: number,
  viewW: number,
  viewH: number,
  framing?: BackdropFraming,
): BackdropCropRect {
  const safeImgW = Math.max(1, imgW);
  const safeImgH = Math.max(1, imgH);
  const safeViewW = Math.max(1, viewW);
  const safeViewH = Math.max(1, viewH);
  const imgRatio = safeImgW / safeImgH;
  const viewRatio = safeViewW / safeViewH;

  let baseW = safeImgW;
  let baseH = safeImgH;
  if (imgRatio > viewRatio) {
    baseW = safeImgH * viewRatio;
  } else {
    baseH = safeImgW / viewRatio;
  }

  const zoom = clamp(framing?.zoom ?? 1, 1, 1.5);
  const sw = baseW / zoom;
  const sh = baseH / zoom;
  const anchorX = clamp(framing?.anchorX ?? 0.5, 0, 1);
  const anchorY = clamp(framing?.anchorY ?? 0.5, 0, 1);

  const sx = clamp((safeImgW - sw) * anchorX, 0, Math.max(0, safeImgW - sw));
  const sy = clamp((safeImgH - sh) * anchorY, 0, Math.max(0, safeImgH - sh));
  return { sx, sy, sw, sh };
}

export function screenToPhotoNorm(
  screenX: number,
  screenY: number,
  viewW: number,
  viewH: number,
  img: PhotoDimensions,
  framing?: BackdropFraming,
): { px: number; py: number } {
  const crop = computeBackdropCrop(img.width, img.height, viewW, viewH, framing);
  const ux = clamp(screenX / Math.max(1, viewW), 0, 1);
  const uy = clamp(screenY / Math.max(1, viewH), 0, 1);
  return {
    px: (crop.sx + ux * crop.sw) / Math.max(1, img.width),
    py: (crop.sy + uy * crop.sh) / Math.max(1, img.height),
  };
}

export function photoNormToScreen(
  px: number,
  py: number,
  viewW: number,
  viewH: number,
  img: PhotoDimensions,
  framing?: BackdropFraming,
): { sx: number; sy: number } {
  const crop = computeBackdropCrop(img.width, img.height, viewW, viewH, framing);
  return {
    sx: ((px * img.width - crop.sx) / Math.max(1, crop.sw)) * viewW,
    sy: ((py * img.height - crop.sy) / Math.max(1, crop.sh)) * viewH,
  };
}

export function getWaterScreenBoundsAtX(
  screenX: number,
  viewW: number,
  viewH: number,
  waterbody: WaterbodyConfig,
  img: PhotoDimensions = DEFAULT_PHOTO_DIMS,
  defaultTopRatio = 0.34,
): { topY: number; bottomY: number } {
  const fallbackTop = viewH * (waterbody.waterHorizonRatio ?? defaultTopRatio);
  const hasFar = Boolean(waterbody.farBankLine && waterbody.farBankLine.length > 0);
  const hasNear = Boolean(waterbody.nearShoreLine && waterbody.nearShoreLine.length > 0);
  if (!hasFar && !hasNear) {
    return { topY: fallbackTop, bottomY: viewH };
  }

  const { px } = screenToPhotoNorm(screenX, 0, viewW, viewH, img, waterbody.backdropFraming);
  const topY = hasFar
    ? photoNormToScreen(
        px,
        samplePolylineY(waterbody.farBankLine, px, waterbody.waterHorizonRatio ?? defaultTopRatio),
        viewW,
        viewH,
        img,
        waterbody.backdropFraming,
      ).sy
    : fallbackTop;

  const bottomY = hasNear
    ? photoNormToScreen(
        px,
        samplePolylineY(waterbody.nearShoreLine, px, 1),
        viewW,
        viewH,
        img,
        waterbody.backdropFraming,
      ).sy
    : viewH;

  return {
    topY: clamp(topY, 0, viewH),
    bottomY: clamp(bottomY, clamp(topY, 0, viewH), viewH),
  };
}

export function isPointInPolygon(
  px: number,
  py: number,
  polygon: readonly NormPoint[],
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    const dy = yj - yi;
    const intersects =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (dy === 0 ? 1e-12 : dy) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function isScreenPointInWater(
  screenX: number,
  screenY: number,
  viewW: number,
  viewH: number,
  waterbody: WaterbodyConfig,
  img: PhotoDimensions = DEFAULT_PHOTO_DIMS,
  defaultTopRatio = 0.34,
): boolean {
  if (screenX < 0 || screenX > viewW || screenY < 0 || screenY > viewH) return false;
  const { topY, bottomY } = getWaterScreenBoundsAtX(screenX, viewW, viewH, waterbody, img, defaultTopRatio);
  if (screenY < topY || screenY > bottomY) return false;
  if (waterbody.blockedCastPolygons && waterbody.blockedCastPolygons.length > 0) {
    const { px, py } = screenToPhotoNorm(screenX, screenY, viewW, viewH, img, waterbody.backdropFraming);
    for (const poly of waterbody.blockedCastPolygons) {
      if (isPointInPolygon(px, py, poly)) return false;
    }
  }
  return true;
}

/**
 * Canonical normalized water-grid Y (0 = far horizon, 1 = canvas bottom) of the near shoreline at nx,
 * used by deterministic core bathymetry so depth rises naturally toward diagonal/curved banks.
 */
export function getCanonicalNearShoreNormY(
  nx: number,
  waterbody: WaterbodyConfig,
  defaultTopRatio = 0.34,
): number {
  if (!waterbody.nearShoreLine || waterbody.nearShoreLine.length === 0) return 1;
  const topRatio = waterbody.waterHorizonRatio ?? defaultTopRatio;
  const { bottomY } = getWaterScreenBoundsAtX(
    nx * CANONICAL_VIEW_W,
    CANONICAL_VIEW_W,
    CANONICAL_VIEW_H,
    waterbody,
    DEFAULT_PHOTO_DIMS,
    topRatio,
  );
  const topPx = CANONICAL_VIEW_H * topRatio;
  const waterH = Math.max(1, CANONICAL_VIEW_H - topPx);
  return clamp((bottomY - topPx) / waterH, 0.2, 1);
}
