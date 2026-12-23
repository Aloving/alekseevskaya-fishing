/**
 * Water surface gradient, wind ripples, sun/moon shimmer, chum patches, reeds, and ambient rings.
 * Reed-safe masking ensures ripples and raindrop splash rings stay on open water behind reeds.
 */
import { getNightBlend } from '../core/ecology';
import { clamp } from '../core/rng';
import { getCurrentSimHours } from '../core/simulation';
import type { BakedBathymetry, GameState, WaterbodyConfig, WaterbodyEcosystem } from '../core/types';
import { getSkyColors, WATER_BOTTOM_RATIO, WATER_TOP_RATIO, waterNormToScreen } from './sceneMath';

export function isOpenWaterVisual(
  _baked: BakedBathymetry | null,
  waterbody: WaterbodyConfig,
  nx: number,
  ny: number,
): boolean {
  if (nx < 0.02 || nx > 0.98 || ny < 0.03 || ny > 0.97) return false;
  // Block surface ripples/splashes over emergent reed belts (but keep them over submerged snags)
  for (const feat of waterbody.features) {
    if (feat.type !== 'reed_belt') continue;
    const dx = (nx - feat.x) / Math.max(0.01, feat.rx);
    const dy = (ny - feat.y) / Math.max(0.01, feat.ry);
    if (dx * dx + dy * dy <= 1.0) return false;
  }
  // Photo backdrop foreground reed clusters specific to legacy buzuluk_summer.jpg framing
  if (waterbody.backgroundImage?.includes('buzuluk_summer')) {
    if (nx < 0.24 && ny > 0.12) return false;
    if (nx > 0.74 && ny > 0.08) return false;
  }
  return true;
}

export function paintWaterSurface(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nowMs: number,
  state: GameState,
  waterbody: WaterbodyConfig,
  eco: WaterbodyEcosystem,
  baked: BakedBathymetry | null = null,
): void {
  const { simHour } = state.player;
  const isRainy = state.weather.condition === 'rain' || state.weather.condition === 'storm';
  const isStorm = state.weather.condition === 'storm';
  const sky = getSkyColors(simHour, isRainy);
  const top = h * WATER_TOP_RATIO;
  const bot = h * WATER_BOTTOM_RATIO;
  const waterH = bot - top;

  const wg = ctx.createLinearGradient(0, top, 0, bot);
  wg.addColorStop(0, sky.waterTop);
  wg.addColorStop(0.55, sky.waterTop);
  wg.addColorStop(1, sky.waterBot);
  ctx.fillStyle = wg;
  ctx.fillRect(0, top, w, waterH);

  const wind = state.weather.windSpeedMps;
  const night = getNightBlend(simHour);
  ctx.fillStyle = night > 0.5 ? 'rgba(186,230,253,0.09)' : 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 36; i++) {
    const t = i / 36;
    const ny = t;
    const ry = top + t * waterH;
    const rx = ((i * 197 + nowMs * (0.014 + wind * 0.004) * (i % 2 === 0 ? 1 : -0.6)) % (w + 140)) - 70;
    const rw = 26 + t * 54 + Math.sin(nowMs * 0.002 + i) * 10;
    const midNx = clamp((rx + rw * 0.5) / Math.max(1, w), 0, 1);
    if (!isOpenWaterVisual(baked, waterbody, midNx, ny)) continue;
    ctx.fillRect(rx, ry, rw, 1 + t * 1.6);
  }

  if (!isRainy) {
    const shimmerX = night > 0.5 ? w * 0.74 : w * (0.12 + 0.76 * clamp((simHour - 5) / 14.5, 0, 1));
    ctx.fillStyle = night > 0.5 ? 'rgba(226, 232, 240, 0.14)' : 'rgba(255, 245, 185, 0.18)';
    for (let i = 0; i < 14; i++) {
      const sy = top + 12 + i * ((waterH - 24) / 14);
      const sw = 18 + i * 3 + Math.sin(nowMs * 0.004 + i) * 10;
      ctx.fillRect(shimmerX - sw * 0.5, sy, sw, 3);
    }
  }

  const curHours = getCurrentSimHours(state);
  for (const patch of eco.chumPatches) {
    const age = curHours - patch.createdAtHours;
    if (age < 0 || age >= patch.durationGameHours) continue;
    const alpha = clamp(1 - age / patch.durationGameHours, 0.12, 0.85);
    const { sx, sy } = waterNormToScreen(patch.x, patch.y, w, h);
    const r = patch.radiusNorm * w * 0.55 * (1 + Math.sin(nowMs * 0.004) * 0.12);
    ctx.beginPath();
    ctx.ellipse(sx, sy, r, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(217, 169, 82, ${alpha * 0.24})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(253, 224, 71, ${alpha * 0.45})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Ambient + raindrop rings drawn BEHIND foreground reeds and masked to open water
  const ringCount = isStorm ? 14 : isRainy ? 9 : 3;
  for (let i = 0; i < ringCount; i++) {
    const nx = isRainy ? 0.12 + ((i * 0.29 + Math.floor(nowMs / 1600 + i * 0.4) * 0.17) % 0.76) : 0.22 + i * 0.28 + Math.sin(i * 4.1) * 0.08;
    const ny = isRainy ? 0.1 + ((i * 0.37 + Math.floor(nowMs / 1300 + i * 0.6) * 0.23) % 0.78) : 0.25 + (i % 2) * 0.32;
    if (!isOpenWaterVisual(baked, waterbody, nx, ny)) continue;
    const phase = (nowMs * (isRainy ? 0.0014 : 0.0005) + i * 0.37) % 1;
    const { sx, sy } = waterNormToScreen(nx, ny, w, h);
    ctx.beginPath();
    ctx.ellipse(sx, sy, phase * (isRainy ? 14 : 26), phase * (isRainy ? 5.5 : 10), 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(224,242,254,${(1 - phase) * (isRainy ? 0.34 : 0.22)})`;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Foreground reed belts always sit cleanly IN FRONT of water ripples and splash rings
  for (const feat of waterbody.features) {
    if (feat.type !== 'reed_belt') continue;
    const { sx, sy } = waterNormToScreen(feat.x, feat.y, w, h);
    const rx = feat.rx * w * 0.55;
    const ry = feat.ry * waterH * 0.55;
    ctx.strokeStyle = night > 0.5 ? 'rgba(22, 52, 34, 0.9)' : 'rgba(62, 108, 44, 0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const ang = i * 2.399;
      const dist = Math.sqrt((i + 1) / 22);
      const px = sx + Math.cos(ang) * rx * dist;
      const py = sy + Math.sin(ang) * ry * dist;
      const sway = Math.sin(nowMs * 0.002 + i + wind * 0.3) * (2 + wind * 0.4);
      ctx.beginPath();
      ctx.moveTo(px, py + 4);
      ctx.lineTo(px + sway, py - 24 - (i % 4) * 6);
      ctx.stroke();
      if (i % 5 === 0) {
        ctx.fillStyle = '#5c3d22';
        ctx.beginPath();
        ctx.ellipse(px + sway, py - 26 - (i % 4) * 6, 2.5, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
