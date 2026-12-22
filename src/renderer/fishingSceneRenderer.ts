/**
 * Panoramic 2D Fishing Scene Renderer (Russian Fishing 1.6 vibe)
 * Tailored per Stanitsa Alexeyevskaya waterbody with dynamic 24h sky, weather,
 * far-bank silhouettes, ripples, up to 3 bending rods, animated bobbers & bite signatures.
 */
import { getNightBlend } from '../core/ecology';
import { computeRigStrengths } from '../core/inventory';
import { clamp, lerp } from '../core/rng';
import type {
  BakedBathymetry,
  GameCatalogs,
  GameState,
  RodRuntimeState,
  UserMapPin,
  WaterbodyConfig,
  WaterbodyEcosystem,
} from '../core/types';
import { getCurrentSimHours } from '../core/simulation';
import { renderDepthOverlay } from './depthVisualizer';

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
}

export const WATER_TOP_RATIO = 0.34;
export const WATER_BOTTOM_RATIO = 0.9;

export function screenToWaterNorm(
  sx: number,
  sy: number,
  width: number,
  height: number,
): { nx: number; ny: number; inWater: boolean } {
  const top = height * WATER_TOP_RATIO;
  const bot = height * WATER_BOTTOM_RATIO;
  const nx = clamp(sx / Math.max(1, width), 0.02, 0.98);
  const ny = (sy - top) / Math.max(1, bot - top);
  return {
    nx,
    ny: clamp(ny, 0.05, 0.92),
    inWater: sy >= top && sy <= bot,
  };
}

export function waterNormToScreen(
  nx: number,
  ny: number,
  width: number,
  height: number,
): { sx: number; sy: number } {
  const top = height * WATER_TOP_RATIO;
  const bot = height * WATER_BOTTOM_RATIO;
  return {
    sx: nx * width,
    sy: top + ny * (bot - top),
  };
}

function mixColor(a: readonly [number, number, number], b: readonly [number, number, number], t: number): string {
  const r = Math.round(lerp(a[0], b[0], clamp(t, 0, 1)));
  const g = Math.round(lerp(a[1], b[1], clamp(t, 0, 1)));
  const bl = Math.round(lerp(a[2], b[2], clamp(t, 0, 1)));
  return `rgb(${r},${g},${bl})`;
}

function getSkyColors(simHour: number, isRainy: boolean): { top: string; horizon: string; waterTop: string; waterBot: string } {
  const h = ((simHour % 24) + 24) % 24;
  const night = getNightBlend(h);
  const twilight = Math.max(
    h >= 4 && h <= 8 ? 1 - Math.abs(h - 6) / 2 : 0,
    h >= 17.5 && h <= 21.5 ? 1 - Math.abs(h - 19.5) / 2 : 0,
  );

  const dayTop: readonly [number, number, number] = isRainy ? [88, 108, 128] : [72, 148, 214];
  const dayHor: readonly [number, number, number] = isRainy ? [148, 166, 178] : [202, 232, 248];
  const nightTop: readonly [number, number, number] = [11, 20, 44];
  const nightHor: readonly [number, number, number] = [28, 46, 78];
  const duskHor: readonly [number, number, number] = [242, 152, 92];

  const top = mixColor(dayTop, nightTop, night);
  const baseHor = [
    lerp(dayHor[0], nightHor[0], night),
    lerp(dayHor[1], nightHor[1], night),
    lerp(dayHor[2], nightHor[2], night),
  ] as const;
  const horizon = mixColor(baseHor, duskHor, twilight * (isRainy ? 0.35 : 0.72));

  const wDayTop: readonly [number, number, number] = isRainy ? [46, 90, 108] : [36, 114, 156];
  const wDayBot: readonly [number, number, number] = isRainy ? [28, 56, 70] : [22, 68, 92];
  const wNightTop: readonly [number, number, number] = [12, 32, 54];
  const wNightBot: readonly [number, number, number] = [6, 18, 32];

  return {
    top,
    horizon,
    waterTop: mixColor(wDayTop, wNightTop, night),
    waterBot: mixColor(wDayBot, wNightBot, night),
  };
}

function drawSkyAndFarBank(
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

  // Sky gradient
  const sg = ctx.createLinearGradient(0, 0, 0, waterTop);
  sg.addColorStop(0, sky.top);
  sg.addColorStop(1, sky.horizon);
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, waterTop + 2);

  // Stars at night
  if (night > 0.35 && !isRainy) {
    ctx.fillStyle = `rgba(255,250,230,${(night - 0.35) * 0.9})`;
    for (let i = 0; i < 48; i++) {
      const sx = ((i * 173 + 29) % w);
      const sy = ((i * 71 + 13) % Math.max(20, waterTop * 0.78));
      const tw = 0.8 + Math.sin(nowMs * 0.002 + i * 1.9) * 0.45;
      ctx.fillRect(sx, sy, tw * 1.6, tw * 1.6);
    }
  }

  // Sun or Moon arc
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

  // Soft steppe clouds
  ctx.fillStyle = isRainy
    ? 'rgba(71, 85, 105, 0.55)'
    : night > 0.5
      ? 'rgba(51, 65, 85, 0.25)'
      : 'rgba(255, 253, 246, 0.55)';
  for (let i = 0; i < 5; i++) {
    const cx = (((i * 290 + nowMs * 0.008) % (w + 260)) - 130);
    const cy = waterTop * (0.2 + (i % 3) * 0.16);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62 + (i % 2) * 28, 16 + (i % 2) * 6, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, cy - 8, 42, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant steppe hill silhouette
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

  // Waterbody-specific landmark silhouettes
  if (wb.visualTheme === 'river_bridge') {
    // Poklonovsky bridge across Buzuluk river + weeping willow!
    ctx.fillStyle = mixColor([78, 86, 94], [24, 30, 40], bankDark);
    const bridgeY = waterTop - 22;
    ctx.fillRect(w * 0.62, bridgeY, w * 0.32, 11);
    for (let px = 0.65; px <= 0.91; px += 0.065) {
      ctx.fillRect(w * px, bridgeY, 9, 26);
    }
    // Bridge railings
    ctx.strokeStyle = mixColor([148, 163, 184], [48, 60, 74], bankDark);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.62, bridgeY - 5);
    ctx.lineTo(w * 0.94, bridgeY - 5);
    ctx.stroke();

    // Old weeping willow on left bank
    ctx.fillStyle = mixColor([48, 92, 50], [12, 28, 20], bankDark);
    ctx.beginPath();
    ctx.ellipse(w * 0.14, waterTop - 48, 56, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mixColor([92, 68, 42], [32, 24, 18], bankDark);
    ctx.fillRect(w * 0.135, waterTop - 36, 12, 40);
  } else if (wb.visualTheme === 'lake_reeds') {
    // Lake Tsaplino distant village cottages & pine line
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
    // Village roof hint
    ctx.fillStyle = mixColor([196, 118, 86], [58, 38, 32], bankDark);
    ctx.fillRect(w * 0.36, waterTop - 30, 32, 16);
    ctx.beginPath();
    ctx.moveTo(w * 0.355, waterTop - 30);
    ctx.lineTo(w * 0.376, waterTop - 42);
    ctx.lineTo(w * 0.397, waterTop - 30);
    ctx.closePath();
    ctx.fill();
  } else if (wb.visualTheme === 'deep_oxbow') {
    // Mokhovets steep pine bluff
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
  } else {
    // Chiganak wild misty backwater
    for (let x = 0; x < w; x += 40) {
      ctx.fillStyle = mixColor([44, 84, 58], [12, 26, 20], bankDark);
      ctx.beginPath();
      ctx.arc(x + 12, waterTop - 22 - (x % 3) * 10, 28, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Far bank mud/reed edge strip
  ctx.fillStyle = mixColor([88, 114, 58], [20, 32, 18], bankDark);
  ctx.fillRect(0, waterTop - 6, w, 10);

  // Lightning flash during storm
  if (isStorm && Math.sin(nowMs * 0.004) > 0.992) {
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, 0, w, h);
  }
}

function drawWaterSurface(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  params: FishingSceneRenderParams,
): void {
  const { simHour } = params.state.player;
  const isRainy = params.state.weather.condition === 'rain' || params.state.weather.condition === 'storm';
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

  // Subtle horizontal wind ripples
  const wind = params.state.weather.windSpeedMps;
  const night = getNightBlend(simHour);
  ctx.fillStyle = night > 0.5 ? 'rgba(186,230,253,0.09)' : 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 36; i++) {
    const t = i / 36;
    const ry = top + t * waterH;
    const rx = ((i * 197 + params.nowMs * (0.014 + wind * 0.004) * (i % 2 === 0 ? 1 : -0.6)) % (w + 140)) - 70;
    const rw = 26 + t * 54 + Math.sin(params.nowMs * 0.002 + i) * 10;
    ctx.fillRect(rx, ry, rw, 1 + t * 1.6);
  }

  // Sun / moon shimmer column
  if (!isRainy) {
    const shimmerX = night > 0.5 ? w * 0.74 : w * (0.12 + 0.76 * clamp((simHour - 5) / 14.5, 0, 1));
    ctx.fillStyle = night > 0.5 ? 'rgba(226, 232, 240, 0.14)' : 'rgba(255, 245, 185, 0.18)';
    for (let i = 0; i < 14; i++) {
      const sy = top + 12 + i * ((waterH - 24) / 14);
      const sw = 18 + i * 3 + Math.sin(params.nowMs * 0.004 + i) * 10;
      ctx.fillRect(shimmerX - sw * 0.5, sy, sw, 3);
    }
  }

  // Active groundbait chum patches
  const curHours = getCurrentSimHours(params.state);
  for (const patch of params.eco.chumPatches) {
    const age = curHours - patch.createdAtHours;
    if (age < 0 || age >= patch.durationGameHours) continue;
    const alpha = clamp(1 - age / patch.durationGameHours, 0.12, 0.85);
    const { sx, sy } = waterNormToScreen(patch.x, patch.y, w, h);
    const pulse = 1 + Math.sin(params.nowMs * 0.004) * 0.12;
    const r = patch.radiusNorm * w * 0.55 * pulse;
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

  // Reed belt clusters along shorelines
  for (const feat of params.waterbody.features) {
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
      const sway = Math.sin(params.nowMs * 0.002 + i + wind * 0.3) * (2 + wind * 0.4);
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

  // Ambient fish surface rings
  for (let i = 0; i < 3; i++) {
    const phase = ((params.nowMs * 0.0005 + i * 0.37) % 1);
    const { sx, sy } = waterNormToScreen(0.22 + i * 0.28 + Math.sin(i * 4.1) * 0.08, 0.25 + (i % 2) * 0.32, w, h);
    ctx.beginPath();
    ctx.ellipse(sx, sy, phase * 26, phase * 10, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,255,255,${(1 - phase) * 0.22})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawShorelineAndRods(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  params: FishingSceneRenderParams,
): void {
  const bot = h * WATER_BOTTOM_RATIO;
  const night = getNightBlend(params.state.player.simHour);

  // Foreground grassy bank
  const bankG = ctx.createLinearGradient(0, bot - 6, 0, h);
  bankG.addColorStop(0, mixColor([118, 134, 72], [24, 34, 22], night));
  bankG.addColorStop(1, mixColor([58, 72, 34], [12, 18, 12], night));
  ctx.fillStyle = bankG;
  ctx.fillRect(0, bot, w, h - bot);

  // Soft shoreline edge curve
  ctx.fillStyle = mixColor([194, 174, 128], [52, 48, 36], night);
  ctx.fillRect(0, bot - 3, w, 6);

  // Draw up to 3 rod slots
  const slotAnchors = [0.24, 0.5, 0.76];
  for (const idx of [0, 1, 2] as const) {
    const slot = params.state.rigSlots[idx];
    const rs = params.state.rodStates[idx];
    const isSelected = idx === params.state.activeSlotIndex;
    const strengths = computeRigStrengths(slot, params.state.inventory, params.catalogs.shop);
    const buttX = w * (slotAnchors[idx] ?? 0.5);
    const buttY = h + 4;

    if (!strengths) continue;

    // Fishing stand fork (рогатка)
    ctx.strokeStyle = '#5c4028';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(buttX, bot + 18);
    ctx.lineTo(buttX, bot - 14);
    ctx.stroke();

    // Rod tip geometry with dynamic bend proportional to rodLoadRatio!
    const castPt = waterNormToScreen(rs.castX, rs.castY, w, h);
    const bend = rs.phase === 'fighting' ? rs.rodLoadRatio * 52 : rs.phase === 'strike' ? 14 : 0;
    const tipBaseX = rs.phase === 'idle' ? buttX + (idx === 0 ? 18 : idx === 2 ? -18 : 0) : lerp(buttX, castPt.sx, 0.14);
    const tipBaseY = bot - (isSelected ? 78 : 64) + bend * 0.65;
    const ctrlX = lerp(buttX, tipBaseX, 0.45);
    const ctrlY = lerp(buttY, tipBaseY, 0.55) - bend * 0.45;

    ctx.strokeStyle = isSelected ? '#f59e0b' : '#b48a5a';
    ctx.lineWidth = isSelected ? 4.5 : 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(buttX, buttY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipBaseX, tipBaseY);
    ctx.stroke();

    // Active highlight ring near rod butt
    if (isSelected) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`#${idx + 1}`, buttX, bot + 22);
    }

    if (rs.phase === 'idle') continue;

    // Bobber / tackle position on water
    const biteOffsetY = rs.bite?.floatOffsetY ?? 0;
    const bobX = rs.phase === 'fighting' && rs.hooked
      ? lerp(buttX, castPt.sx, clamp(rs.hooked.distanceMeters / Math.max(8, rs.hooked.initialDistanceMeters), 0.12, 1))
      : castPt.sx;
    const bobY = rs.phase === 'fighting' && rs.hooked
      ? lerp(bot - 10, castPt.sy, clamp(rs.hooked.distanceMeters / Math.max(8, rs.hooked.initialDistanceMeters), 0.12, 1))
      : castPt.sy + biteOffsetY;

    // Fishing line
    ctx.strokeStyle = rs.phase === 'fighting' && rs.lineLoadRatio > 0.72
      ? 'rgba(248, 113, 113, 0.92)'
      : 'rgba(241, 245, 249, 0.7)';
    ctx.lineWidth = rs.phase === 'fighting' ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(tipBaseX, tipBaseY);
    const sag = rs.phase === 'fighting' ? 0 : 12;
    ctx.quadraticCurveTo((tipBaseX + bobX) * 0.5, (tipBaseY + bobY) * 0.5 + sag, bobX, bobY);
    ctx.stroke();

    // Bobber or Fight splash
    drawTackleMarker(ctx, bobX, bobY, rs, isSelected, params.nowMs);
  }
}

function drawTackleMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rs: RodRuntimeState,
  isSelected: boolean,
  nowMs: number,
): void {
  if (rs.phase === 'fighting') {
    // Dynamic fish splash rings!
    const r = 10 + Math.sin(nowMs * 0.018) * 6;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.6, r * 0.65, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    return;
  }

  if (rs.phase === 'snagged') {
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ ЗАЦЕП', x, y - 10);
    return;
  }

  // Water contact ring
  const pulse = rs.phase === 'strike' ? 1.8 : rs.phase === 'nibble' ? 1.25 : 1;
  const ringR = (9 + Math.sin(nowMs * 0.008) * 2.5) * pulse;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, ringR, ringR * 0.35, 0, 0, Math.PI * 2);
  ctx.strokeStyle = rs.phase === 'strike' ? 'rgba(251, 191, 36, 0.92)' : 'rgba(255,255,255,0.48)';
  ctx.lineWidth = rs.phase === 'strike' ? 2.4 : 1.2;
  ctx.stroke();

  // Classic red/white Russian Fishing 1.6 bobber
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rs.bite?.floatTilt ?? 0);
  // Antenna
  ctx.fillStyle = rs.phase === 'strike' ? '#fde047' : '#ef4444';
  ctx.fillRect(-1.5, -17, 3, 12);
  // Body
  ctx.beginPath();
  ctx.ellipse(0, -3, 5, 7, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -6, 4.6, 3.6, 0, Math.PI, 0);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.restore();

  // Slot badge above bobber
  ctx.fillStyle = rs.phase === 'strike' ? '#fde047' : isSelected ? '#38bdf8' : 'rgba(226,232,240,0.85)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(rs.phase === 'strike' ? `[${rs.slotIndex + 1}] !` : `${rs.slotIndex + 1}`, x, y - 24);
}

function drawUserPins(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pins: readonly UserMapPin[],
  waterbodyId: string,
): void {
  for (const pin of pins) {
    if (pin.waterbodyId !== waterbodyId) continue;
    const { sx, sy } = waterNormToScreen(pin.x, pin.y, w, h);
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(15,23,42,0.82)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    const tw = ctx.measureText(pin.label).width;
    ctx.fillRect(sx - tw * 0.5 - 4, sy - 21, tw + 8, 14);
    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pin.label, sx, sy - 14);
  }
}

export function renderFishingScene(params: FishingSceneRenderParams): void {
  const { ctx, width, height, nowMs, state, waterbody, baked, eco, hover } = params;
  const isRainy = state.weather.condition === 'rain' || state.weather.condition === 'storm';
  const isStorm = state.weather.condition === 'storm';

  drawSkyAndFarBank(ctx, width, height, state.player.simHour, waterbody, isRainy, isStorm, nowMs);
  drawWaterSurface(ctx, width, height, params);

  if (params.showDepthOverlay) {
    renderDepthOverlay({
      ctx,
      width,
      height,
      baked,
      eco,
      showsSnags: params.showsSnags,
    });
  }

  drawUserPins(ctx, width, height, state.userPins, waterbody.id);
  drawShorelineAndRods(ctx, width, height, params);

  // Hover cast reticle
  if (hover.inWater) {
    const { sx, sy } = waterNormToScreen(hover.waterX, hover.waterY, width, height);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 14, 6, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Rain streaks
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
