/**
 * Asynchronous image cache and preloader for real/generated waterbody photo backdrops.
 * Supports deduplicated preloading + decode() so location transitions can show a spinner
 * until the target photo is ready, plus aspect-preserving cover fit and 24h lighting wash.
 */
import { getNightBlend } from '../core/ecology';
import { clamp } from '../core/rng';
import { computeBackdropCrop } from '../core/shoreline';
import type { BackdropFraming, WeatherCondition } from '../core/types';

const imageCache = new Map<string, HTMLImageElement | 'loading' | 'error'>();
const inFlightCache = new Map<string, Promise<boolean>>();

export function isBackdropLoaded(src: string | undefined): boolean {
  if (!src || typeof Image === 'undefined') return true;
  const cached = imageCache.get(src);
  return Boolean(cached && cached !== 'loading' && cached !== 'error');
}

export function preloadBackdrop(src: string | undefined, timeoutMs = 15_000): Promise<boolean> {
  if (!src || typeof Image === 'undefined') return Promise.resolve(true);
  const cached = imageCache.get(src);
  if (cached && cached !== 'loading' && cached !== 'error') {
    return Promise.resolve(true);
  }
  const existing = inFlightCache.get(src);
  if (existing) return existing;

  imageCache.set(src, 'loading');
  const promise = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean, img?: HTMLImageElement) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      inFlightCache.delete(src);
      imageCache.set(src, ok && img ? img : 'error');
      resolve(ok);
    };

    const timer = setTimeout(() => finish(false), timeoutMs);
    const img = new Image();
    img.onload = () => {
      const decodePromise =
        typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve();
      void decodePromise.then(() => finish(true, img));
    };
    img.onerror = () => finish(false);
    img.src = src;
  });

  inFlightCache.set(src, promise);
  return promise;
}

export function getLoadedBackdrop(src: string | undefined): HTMLImageElement | null {
  if (!src || typeof Image === 'undefined') return null;
  const cached = imageCache.get(src);
  if (cached && cached !== 'loading' && cached !== 'error') return cached;
  if (cached === 'loading' || cached === 'error') return null;
  void preloadBackdrop(src);
  return null;
}

export function resetBackdropCacheForTests(): void {
  imageCache.clear();
  inFlightCache.clear();
}

export function drawPhotoBackdropWithAtmosphere(params: {
  ctx: CanvasRenderingContext2D;
  img: HTMLImageElement;
  width: number;
  height: number;
  simHour: number;
  condition: WeatherCondition;
  nowMs: number;
  framing?: BackdropFraming;
}): void {
  const { ctx, img, width, height, simHour, condition, nowMs, framing } = params;
  const { sx, sy, sw, sh } = computeBackdropCrop(
    img.naturalWidth,
    img.naturalHeight,
    width,
    height,
    framing,
  );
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
