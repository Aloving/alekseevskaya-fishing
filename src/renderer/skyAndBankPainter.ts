/**
 * Sky, 24h sun/moon/stars, clouds, steppe ridge, and Open-Closed Strategy bank painters
 * per Stanitsa Alexeyevskaya waterbody theme.
 */
import { getNightBlend } from '../core/ecology';
import { clamp } from '../core/rng';
import type { WaterbodyConfig, WaterbodyVisualTheme } from '../core/types';
import { getSkyColors, mixColor, WATER_TOP_RATIO } from './sceneMath';

type BankThemePainter = (
  ctx: CanvasRenderingContext2D,
  w: number,
  waterTop: number,
  bankDark: number,
) => void;

const BANK_THEME_PAINTERS: Readonly<Record<WaterbodyVisualTheme, BankThemePainter>> = {
  river_bridge: (ctx, w, waterTop, bankDark) => {
    ctx.fillStyle = mixColor([78, 86, 94], [24, 30, 40], bankDark);
    const bridgeY = waterTop - 22;
    ctx.fillRect(w * 0.62, bridgeY, w * 0.32, 11);
    for (let px = 0.65; px <= 0.91; px += 0.065) {
      ctx.fillRect(w * px, bridgeY, 9, 26);
    }
    ctx.strokeStyle = mixColor([148, 163, 184], [48, 60, 74], bankDark);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.62, bridgeY - 5);
    ctx.lineTo(w * 0.94, bridgeY - 5);
    ctx.stroke();

    ctx.fillStyle = mixColor([48, 92, 50], [12, 28, 20], bankDark);
    ctx.beginPath();
    ctx.ellipse(w * 0.14, waterTop - 48, 56, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mixColor([92, 68, 42], [32, 24, 18], bankDark);
    ctx.fillRect(w * 0.135, waterTop - 36, 12, 40);
  },
  lake_reeds: (ctx, w, waterTop, bankDark) => {
    for (let i = 0; i < 6; i++) {
      const tx = w * (0.08 + i * 0.15);
      ctx.fillStyle = mixColor([42, 88, 56], [14, 28, 22], bankDark);
      ctx.beginPath();
      ctx.moveTo(tx, waterTop - 68 - (i % 2) * 14);
      ctx.lineTo(tx - 24, waterTop - 12);
      ctx.lineTo(tx + 24, waterTop - 12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = mixColor([196, 118, 86], [58, 38, 32], bankDark);
    ctx.fillRect(w * 0.36, waterTop - 30, 32, 16);
    ctx.beginPath();
    ctx.moveTo(w * 0.355, waterTop - 30);
    ctx.lineTo(w * 0.376, waterTop - 42);
    ctx.lineTo(w * 0.397, waterTop - 30);
    ctx.closePath();
    ctx.fill();
  },
  deep_oxbow: (ctx, w, waterTop, bankDark) => {
    ctx.fillStyle = mixColor([36, 76, 52], [10, 24, 20], bankDark);
    for (let x = 24; x < w; x += 52) {
      const th = 58 + ((x * 13) % 34);
      ctx.beginPath();
      ctx.moveTo(x, waterTop - th);
      ctx.lineTo(x - 22, waterTop - 8);
      ctx.lineTo(x + 22, waterTop - 8);
      ctx.closePath();
      ctx.fill();
    }
  },
  wild_backwater: (ctx, w, waterTop, bankDark) => {
    ctx.fillStyle = mixColor([44, 84, 58], [12, 26, 20], bankDark);
    for (let x = 0; x < w; x += 40) {
      ctx.beginPath();
      ctx.arc(x + 12, waterTop - 22 - (x % 3) * 10, 28, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};

export function paintSkyAndFarBank(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  simHour: number,
  wb: WaterbodyConfig,
  isRainy: boolean,
  isStorm: boolean,
  nowMs: number,
): void {
  const waterTop = h * WATER_TOP_RATIO;
  const night = getNightBlend(simHour);
  const sky = getSkyColors(simHour, isRainy);

  const sg = ctx.createLinearGradient(0, 0, 0, waterTop);
  sg.addColorStop(0, sky.top);
  sg.addColorStop(1, sky.horizon);
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, waterTop + 2);

  if (night > 0.35 && !isRainy) {
    ctx.fillStyle = `rgba(255,250,230,${(night - 0.35) * 0.9})`;
    for (let i = 0; i < 48; i++) {
      const sx = (i * 173 + 29) % w;
      const sy = (i * 71 + 13) % Math.max(20, waterTop * 0.78);
      const tw = 0.8 + Math.sin(nowMs * 0.002 + i * 1.9) * 0.45;
      ctx.fillRect(sx, sy, tw * 1.6, tw * 1.6);
    }
  }

  const sunArc = ((simHour - 5) / 14) * Math.PI;
  if (simHour >= 5 && simHour <= 19.5 && !isRainy) {
    const sx = w * (0.12 + 0.76 * clamp((simHour - 5) / 14.5, 0, 1));
    const sy = waterTop - Math.sin(clamp(sunArc, 0, Math.PI)) * (waterTop * 0.72) - 18;
    const glow = ctx.createRadialGradient(sx, sy, 6, sx, sy, 76);
    glow.addColorStop(0, 'rgba(255, 248, 200, 0.95)');
    glow.addColorStop(0.35, 'rgba(255, 224, 130, 0.35)');
    glow.addColorStop(1, 'rgba(255, 200, 100, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, 76, 0, Math.PI * 2);
    ctx.fill();
  } else if (night > 0.35 && !isRainy) {
    const mx = w * 0.74;
    const my = waterTop * 0.36;
    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.beginPath();
    ctx.arc(mx, my, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = sky.top;
    ctx.beginPath();
    ctx.arc(mx + 6, my - 3, 15, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = isRainy
    ? 'rgba(71, 85, 105, 0.55)'
    : night > 0.5
      ? 'rgba(51, 65, 85, 0.25)'
      : 'rgba(255, 253, 246, 0.55)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 290 + nowMs * 0.008) % (w + 260)) - 130;
    const cy = waterTop * (0.2 + (i % 3) * 0.16);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62 + (i % 2) * 28, 16 + (i % 2) * 6, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, cy - 8, 42, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const bankDark = night > 0.5 ? 0.55 : 0;
  ctx.fillStyle = mixColor([68, 108, 66], [16, 30, 26], bankDark);
  ctx.beginPath();
  ctx.moveTo(0, waterTop + 2);
  for (let x = 0; x <= w; x += 36) {
    const ridge = Math.sin(x * 0.0055 + 1.2) * 18 + Math.cos(x * 0.013) * 8;
    ctx.lineTo(x, waterTop - 32 - Math.max(0, ridge));
  }
  ctx.lineTo(w, waterTop + 2);
  ctx.closePath();
  ctx.fill();

  BANK_THEME_PAINTERS[wb.visualTheme](ctx, w, waterTop, bankDark);

  ctx.fillStyle = mixColor([88, 114, 58], [20, 32, 18], bankDark);
  ctx.fillRect(0, waterTop - 6, w, 10);

  if (isStorm && Math.sin(nowMs * 0.004) > 0.992) {
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, 0, w, h);
  }
}
