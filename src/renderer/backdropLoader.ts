/**
 * Asynchronous image cache for real/generated waterbody photo backdrops.
 * Draws with aspect-preserving cover fit + subtle 24h diurnal lighting wash.
 */
import { getNightBlend } from '../core/ecology';
import { clamp } from '../core/rng';
import type { WeatherCondition } from '../core/types';

const imageCache = new Map<string, HTMLImageElement | 'loading' | 'error'>();

export function getLoadedBackdrop(src: string | undefined): HTMLImageElement | null {
  if (!src || typeof Image === 'undefined') return null;
  const cached = imageCache.get(src);
  if (cached && cached !== 'loading' && cached !== 'error') return cached;
  if (cached === 'loading' || cached === 'error') return null;

  imageCache.set(src, 'loading');
  const img = new Image();
  img.onload = () => imageCache.set(src, img);
  img.onerror = () => imageCache.set(src, 'error');
  img.src = src;
  return null;
}

export function drawPhotoBackdropWithAtmosphere(params: {
  ctx: CanvasRenderingContext2D;
  img: HTMLImageElement;
  width: number;
  height: number;
  simHour: number;
  condition: WeatherCondition;
  nowMs: number;
}): void {
  const { ctx, img, width, height, simHour, condition, nowMs } = params;
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const viewRatio = width / Math.max(1, height);

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgRatio > viewRatio) {
    sw = img.naturalHeight * viewRatio;
    sx = (img.naturalWidth - sw) * 0.5;
  } else {
    sh = img.naturalWidth / viewRatio;
    sy = (img.naturalHeight - sh) * 0.5;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);

  // Subtle 24-hour diurnal lighting tint over the photo
  const h = ((simHour % 24) + 24) % 24;
  const night = getNightBlend(h);
  const twilight = Math.max(
    h >= 4.5 && h <= 7.5 ? 1 - Math.abs(h - 6) / 1.5 : 0,
    h >= 18 && h <= 21 ? 1 - Math.abs(h - 19.5) / 1.5 : 0,
  );

  if (twilight > 0.05) {
    ctx.fillStyle = `rgba(245, 130, 56, ${clamp(twilight * 0.24, 0, 0.26)})`;
    ctx.fillRect(0, 0, width, height);
  }
  if (night > 0.05) {
    ctx.fillStyle = `rgba(8, 18, 42, ${clamp(night * 0.62, 0, 0.64)})`;
    ctx.fillRect(0, 0, width, height);
  }
  if (condition === 'rain' || condition === 'storm') {
    ctx.fillStyle = condition === 'storm' ? 'rgba(15, 28, 44, 0.36)' : 'rgba(30, 48, 66, 0.22)';
    ctx.fillRect(0, 0, width, height);
  }
  if (condition === 'storm' && Math.sin(nowMs * 0.004) > 0.992) {
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fillRect(0, 0, width, height);
  }
}
