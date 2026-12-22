/**
 * Vector-to-Grid bathymetry baker, Fog of Depth bitmask, 3D snag collision,
 * and JSON roundtrip serialization. Pure TypeScript — zero DOM/Canvas/random.
 */
import { clamp } from './rng';
import type {
  BakedBathymetry,
  BathymetrySample,
  Snag3D,
  SubstrateType,
  WaterbodyConfig,
} from './types';

export const GRID_W = 160;
export const GRID_H = 90;
export const FOG_BYTE_LENGTH = Math.ceil((GRID_W * GRID_H) / 8);

const SUBSTRATE_TO_CODE: Readonly<Record<SubstrateType, number>> = {
  sand: 0,
  silt: 1,
  shell: 2,
  pebble: 3,
};

const CODE_TO_SUBSTRATE: readonly SubstrateType[] = ['sand', 'silt', 'shell', 'pebble'];

function substrateCodeToName(code: number): SubstrateType {
  return CODE_TO_SUBSTRATE[code] ?? 'sand';
}

export function bakeBathymetry(config: WaterbodyConfig): BakedBathymetry {
  const size = GRID_W * GRID_H;
  const depthGrid = new Float32Array(size);
  const substrateGrid = new Uint8Array(size);
  const dropOffGrid = new Float32Array(size);
  const coverGrid = new Float32Array(size);
  const defaultCode = SUBSTRATE_TO_CODE[config.defaultSubstrate];

  for (let gy = 0; gy < GRID_H; gy++) {
    const ny = gy / (GRID_H - 1);
    for (let gx = 0; gx < GRID_W; gx++) {
      const nx = gx / (GRID_W - 1);
      const idx = gy * GRID_W + gx;

      // Baseline slope from near bank (y=1) toward far bank/channel (y=0)
      let depth = 0.55 + Math.pow(1 - ny, 0.88) * config.baseShoreSlopeMeters;
      let substrate = defaultCode;
      let cover = 0;

      for (const feat of config.features) {
        const dx = (nx - feat.x) / Math.max(0.01, feat.rx);
        const dy = (ny - feat.y) / Math.max(0.01, feat.ry);
        const dist = Math.hypot(dx, dy);
        if (dist >= 1) continue;

        const t = 1 - dist;
        const power = feat.edgeSharpness ?? 2.0;
        const smooth = power <= 2
          ? t * t * (3 - 2 * t)
          : Math.pow(clamp(t * 1.15, 0, 1), 1 / Math.max(1.2, power * 0.55));
        depth += feat.depthOffset * smooth;

        if (t > 0.28) {
          substrate = SUBSTRATE_TO_CODE[feat.substrate];
        }
        if (feat.coverBonus > 0) {
          cover = Math.max(cover, feat.coverBonus * clamp(t * 1.4, 0, 1));
        }
      }

      depthGrid[idx] = Math.max(0.3, Math.round(depth * 100) / 100);
      substrateGrid[idx] = substrate;
      coverGrid[idx] = clamp(cover, 0, 1);
    }
  }

  // Finite-difference drop-off gradient (highlights бровки)
  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const idx = gy * GRID_W + gx;
      const dLeft = depthGrid[gy * GRID_W + Math.max(0, gx - 1)] ?? 0;
      const dRight = depthGrid[gy * GRID_W + Math.min(GRID_W - 1, gx + 1)] ?? 0;
      const dUp = depthGrid[Math.max(0, gy - 1) * GRID_W + gx] ?? 0;
      const dDown = depthGrid[Math.min(GRID_H - 1, gy + 1) * GRID_W + gx] ?? 0;
      const gradX = (dRight - dLeft) * 0.5;
      const gradY = (dDown - dUp) * 0.5;
      dropOffGrid[idx] = Math.hypot(gradX, gradY);
    }
  }

  return {
    waterbodyId: config.id,
    width: GRID_W,
    height: GRID_H,
    depthGrid,
    substrateGrid,
    dropOffGrid,
    coverGrid,
    features: config.features,
    snags: config.snags,
    currentStrength: config.currentStrength,
  };
}

export function isHookInsideSnag(
  hookDepthMeters: number,
  waterDepthMeters: number,
  snag: Snag3D,
): boolean {
  const snagTopDepth = waterDepthMeters - snag.heightAboveBottomMeters;
  return hookDepthMeters >= snagTopDepth;
}

function buildTactileLog(
  substrate: SubstrateType,
  dropOff: number,
  nearSnag: Snag3D | null,
  inSnagRadius: boolean,
): string {
  if (nearSnag && inSnagRadius) {
    return 'Чиркнуло по ветке коряги!';
  }
  if (dropOff > 0.2) {
    return 'Чувствуется резкая бровка.';
  }
  switch (substrate) {
    case 'shell':
      return 'Груз звонко стучит по ракушечнику.';
    case 'pebble':
      return 'Груз катится по мелкой гальке и перекату.';
    case 'silt':
      return 'Груз мягко увяз в илу.';
    case 'sand':
      return 'Ровное песчаное дно.';
  }
}

export function sampleBathymetry(
  baked: BakedBathymetry,
  nx: number,
  ny: number,
): BathymetrySample {
  const cx = clamp(nx, 0, 1);
  const cy = clamp(ny, 0, 1);

  const fx = cx * (baked.width - 1);
  const fy = cy * (baked.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(baked.width - 1, x0 + 1);
  const y1 = Math.min(baked.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = y0 * baked.width + x0;
  const i10 = y0 * baked.width + x1;
  const i01 = y1 * baked.width + x0;
  const i11 = y1 * baked.width + x1;

  const d00 = baked.depthGrid[i00] ?? 1.5;
  const d10 = baked.depthGrid[i10] ?? d00;
  const d01 = baked.depthGrid[i01] ?? d00;
  const d11 = baked.depthGrid[i11] ?? d00;
  const depthTop = d00 + (d10 - d00) * tx;
  const depthBot = d01 + (d11 - d01) * tx;
  const depthMeters = Math.max(0.3, depthTop + (depthBot - depthTop) * ty);

  const gx = Math.round(fx);
  const gy = Math.round(fy);
  const nearIdx = gy * baked.width + gx;
  const substrate = substrateCodeToName(baked.substrateGrid[nearIdx] ?? 0);
  const dropOff = baked.dropOffGrid[nearIdx] ?? 0;
  const coverBonus = baked.coverGrid[nearIdx] ?? 0;

  let nearSnag: Snag3D | null = null;
  let minDist = Number.POSITIVE_INFINITY;
  let inShelter = false;
  let shelterBonus = 0;

  for (const snag of baked.snags) {
    const dist = Math.hypot(cx - snag.x, cy - snag.y);
    if (dist < minDist) {
      minDist = dist;
      nearSnag = snag;
    }
    if (dist <= snag.shelterRadiusNorm) {
      inShelter = true;
      const proximity = 1 - dist / Math.max(0.001, snag.shelterRadiusNorm);
      shelterBonus = Math.max(shelterBonus, 0.45 + 0.45 * proximity);
    }
  }

  const inSnagRadius = nearSnag !== null && minDist <= nearSnag.radiusNorm;
  const combinedCover = clamp(Math.max(coverBonus, shelterBonus * 0.75), 0, 1);

  return {
    x: cx,
    y: cy,
    depthMeters,
    substrate,
    dropOff,
    coverBonus: combinedCover,
    nearSnag,
    snagDistanceNorm: Number.isFinite(minDist) ? minDist : 99,
    inShelter,
    shelterBonus,
    tactileLog: buildTactileLog(substrate, dropOff, nearSnag, inSnagRadius),
  };
}

// --- Fog of Depth bitmask ---

export function createFogMask(): Uint8Array {
  return new Uint8Array(FOG_BYTE_LENGTH);
}

function setFogBit(mask: Uint8Array, gx: number, gy: number): void {
  if (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H) return;
  const bit = gy * GRID_W + gx;
  const byteIdx = bit >> 3;
  const bitOffset = bit & 7;
  const prev = mask[byteIdx];
  if (prev !== undefined) {
    mask[byteIdx] = prev | (1 << bitOffset);
  }
}

export function isFogRevealed(mask: Uint8Array, gx: number, gy: number): boolean {
  if (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H) return false;
  const bit = gy * GRID_W + gx;
  const byteIdx = bit >> 3;
  const bitOffset = bit & 7;
  const val = mask[byteIdx];
  if (val === undefined) return false;
  return (val & (1 << bitOffset)) !== 0;
}

export function revealFogCircle(
  mask: Uint8Array,
  nx: number,
  ny: number,
  radiusNorm: number,
): void {
  const rx = Math.ceil(radiusNorm * GRID_W);
  const ry = Math.ceil(radiusNorm * GRID_H);
  const cx = Math.round(clamp(nx, 0, 1) * (GRID_W - 1));
  const cy = Math.round(clamp(ny, 0, 1) * (GRID_H - 1));
  const r2 = radiusNorm * radiusNorm;

  for (let dy = -ry; dy <= ry; dy++) {
    const gy = cy + dy;
    if (gy < 0 || gy >= GRID_H) continue;
    const normDy = dy / GRID_H;
    for (let dx = -rx; dx <= rx; dx++) {
      const gx = cx + dx;
      if (gx < 0 || gx >= GRID_W) continue;
      const normDx = dx / GRID_W;
      if (normDx * normDx + normDy * normDy <= r2) {
        setFogBit(mask, gx, gy);
      }
    }
  }
}

export function revealFogLine(
  mask: Uint8Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radiusNorm: number,
): void {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / Math.max(0.01, radiusNorm * 0.6)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    revealFogCircle(mask, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radiusNorm);
  }
}

export function getFogRevealPercent(mask: Uint8Array): number {
  let count = 0;
  const total = GRID_W * GRID_H;
  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      if (isFogRevealed(mask, gx, gy)) count++;
    }
  }
  return Math.round((count / total) * 1000) / 10;
}

export function encodeFogMaskBase64(mask: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < mask.length; i += 3) {
    const b0 = mask[i] ?? 0;
    const b1 = mask[i + 1] ?? 0;
    const b2 = mask[i + 2] ?? 0;
    const trip = (b0 << 16) | (b1 << 8) | b2;
    out += chars.charAt((trip >> 18) & 63);
    out += chars.charAt((trip >> 12) & 63);
    out += i + 1 < mask.length ? chars.charAt((trip >> 6) & 63) : '=';
    out += i + 2 < mask.length ? chars.charAt(trip & 63) : '=';
  }
  return out;
}

export function decodeFogMaskBase64(encoded: string): Uint8Array {
  const out = createFogMask();
  if (!encoded) return out;
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let byteIdx = 0;
  for (let i = 0; i < encoded.length && byteIdx < out.length; i += 4) {
    const c0 = chars.indexOf(encoded.charAt(i));
    const c1 = chars.indexOf(encoded.charAt(i + 1));
    const c2 = encoded.charAt(i + 2) === '=' ? 0 : chars.indexOf(encoded.charAt(i + 2));
    const c3 = encoded.charAt(i + 3) === '=' ? 0 : chars.indexOf(encoded.charAt(i + 3));
    if (c0 < 0 || c1 < 0) break;
    const trip = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[byteIdx++] = (trip >> 16) & 0xff;
    if (byteIdx < out.length && encoded.charAt(i + 2) !== '=') {
      out[byteIdx++] = (trip >> 8) & 0xff;
    }
    if (byteIdx < out.length && encoded.charAt(i + 3) !== '=') {
      out[byteIdx++] = trip & 0xff;
    }
  }
  return out;
}

// --- JSON Roundtrip (T-10) ---

export function exportWaterbodyJson(config: WaterbodyConfig): string {
  return JSON.stringify(config, null, 2);
}

export function importWaterbodyJson(json: string): WaterbodyConfig {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Invalid waterbody JSON: expected object');
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj['id'] !== 'string' || typeof obj['name'] !== 'string') {
    throw new Error('Invalid waterbody JSON: missing id or name');
  }
  if (!Array.isArray(obj['features']) || !Array.isArray(obj['snags'])) {
    throw new Error('Invalid waterbody JSON: missing features or snags array');
  }
  return parsed as WaterbodyConfig;
}
