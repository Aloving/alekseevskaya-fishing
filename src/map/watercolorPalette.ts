/**
 * Watercolor × Snap Map palette & cold-press paper grain texture.
 * Ported from lemon-boards/web/src/app/lab/globe/globe-village-watercolor.ts
 * and adapted to game time (simHour) & WeatherCondition.
 */
import type { WeatherCondition } from '../core/types';
import { getNightBlend } from '../core/ecology';

export interface WatercolorVillagePalette {
  readonly isDark: boolean;
  readonly meadowStops: readonly [string, string, string];
  readonly steppeWash: string;
  readonly villageLand: string;
  readonly villageBorder: string;
  readonly forestPineBase: string;
  readonly forestLeafBase: string;
  readonly forestGlow: string;
  readonly waterSandRim: string;
  readonly waterShallow: string;
  readonly waterDeep: string;
  readonly waterGlint: string;
  readonly roadPrimary: string;
  readonly roadPrimaryCasing: string;
  readonly roadSecondary: string;
  readonly roadSecondaryCasing: string;
  readonly roadService: string;
  readonly streetInk: string;
  readonly streetHalo: string;
  readonly parkFill: string;
  readonly parkAccent: string;
  readonly pitchTrack: string;
  readonly pitchGrass: string;
  readonly cemeteryFill: string;
  readonly pillBg: string;
  readonly pillInk: string;
  readonly paperAlpha: number;
}

let cachedPaperCanvas: HTMLCanvasElement | null = null;
const cachedPatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

export function getWatercolorPaperPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  const hit = cachedPatterns.get(ctx);
  if (hit) return hit;
  if (!cachedPaperCanvas) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (!g) return null;

    g.fillStyle = '#fcf8ef';
    g.fillRect(0, 0, size, size);

    let seed = 13379;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 42; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 18 + rand() * 44;
      const grad = g.createRadialGradient(x, y, 2, x, y, r);
      const warm = rand() > 0.45;
      grad.addColorStop(0, warm ? 'rgba(222, 206, 174, 0.16)' : 'rgba(184, 208, 186, 0.12)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    for (let i = 0; i < 900; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1 + rand() * 2.2;
      const h = 0.8 + rand() * 1.4;
      g.fillStyle = rand() > 0.5 ? 'rgba(138, 120, 92, 0.055)' : 'rgba(255, 255, 255, 0.14)';
      g.fillRect(x, y, w, h);
    }
    cachedPaperCanvas = c;
  }
  const pattern = ctx.createPattern(cachedPaperCanvas, 'repeat');
  if (pattern) cachedPatterns.set(ctx, pattern);
  return pattern;
}

export function getWatercolorPaletteForGame(
  simHour: number,
  condition: WeatherCondition,
): WatercolorVillagePalette {
  const isNight = getNightBlend(simHour) > 0.55;
  const isRainy = condition === 'rain' || condition === 'storm';

  if (isNight) {
    return {
      isDark: true,
      meadowStops: ['#1b2c27', '#162522', '#111d1b'],
      steppeWash: 'rgba(196, 168, 96, 0.12)',
      villageLand: '#243630',
      villageBorder: 'rgba(125, 211, 252, 0.34)',
      forestPineBase: '#1b4737',
      forestLeafBase: '#245740',
      forestGlow: 'rgba(110, 231, 183, 0.12)',
      waterSandRim: 'rgba(218, 196, 146, 0.22)',
      waterShallow: '#1b5a82',
      waterDeep: '#124264',
      waterGlint: 'rgba(210, 240, 255, 0.34)',
      roadPrimary: '#6d7f96',
      roadPrimaryCasing: '#293548',
      roadSecondary: '#526278',
      roadSecondaryCasing: '#243042',
      roadService: 'rgba(100, 116, 139, 0.42)',
      streetInk: '#cbd5e1',
      streetHalo: 'rgba(15, 23, 42, 0.85)',
      parkFill: 'rgba(52, 168, 108, 0.3)',
      parkAccent: 'rgba(110, 231, 183, 0.22)',
      pitchTrack: '#7c5347',
      pitchGrass: '#287a4e',
      cemeteryFill: 'rgba(100, 116, 139, 0.28)',
      pillBg: 'rgba(14, 23, 42, 0.92)',
      pillInk: '#f8fafc',
      paperAlpha: 0.08,
    };
  }

  return {
    isDark: false,
    meadowStops: isRainy
      ? ['#c4d8bf', '#b7cfb3', '#c8d2b4']
      : ['#d9efc4', '#cbe8b4', '#e4e8b8'],
    steppeWash: isRainy ? 'rgba(202, 192, 146, 0.38)' : 'rgba(244, 218, 134, 0.5)',
    villageLand: isRainy ? '#ebe9de' : '#f7f3e4',
    villageBorder: 'rgba(104, 156, 112, 0.42)',
    forestPineBase: '#62a477',
    forestLeafBase: '#80bc86',
    forestGlow: 'rgba(254, 249, 195, 0.28)',
    waterSandRim: '#f3d99d',
    waterShallow: isRainy ? '#5cb0d2' : '#74ccf0',
    waterDeep: isRainy ? '#3b8eb5' : '#49b1e2',
    waterGlint: 'rgba(255, 255, 255, 0.65)',
    roadPrimary: '#fff6de',
    roadPrimaryCasing: '#d9bc88',
    roadSecondary: '#fffdf7',
    roadSecondaryCasing: '#ded8c8',
    roadService: 'rgba(255, 252, 244, 0.74)',
    streetInk: '#544b3e',
    streetHalo: 'rgba(255, 253, 246, 0.94)',
    parkFill: '#b5e3b4',
    parkAccent: '#93d697',
    pitchTrack: '#de9a7e',
    pitchGrass: '#87d48c',
    cemeteryFill: '#cfd9df',
    pillBg: 'rgba(255, 252, 245, 0.95)',
    pillInk: '#363028',
    paperAlpha: 0.3,
  };
}
