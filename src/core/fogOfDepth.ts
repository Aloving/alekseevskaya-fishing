/**
 * Persistent Fog-of-Depth bitmask (160x90) and pure base64 codec.
 */
import { clamp } from './rng';

export const GRID_W = 160;
export const GRID_H = 90;
export const FOG_BYTE_LENGTH = Math.ceil((GRID_W * GRID_H) / 8);

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const POPCOUNT_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let v = i;
  let c = 0;
  while (v) {
    v &= v - 1;
    c++;
  }
  POPCOUNT_LUT[i] = c;
}

export function createFogMask(): Uint8Array {
  return new Uint8Array(FOG_BYTE_LENGTH);
}

function setFogBit(mask: Uint8Array, gx: number, gy: number): void {
  if (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H) return;
  const bit = gy * GRID_W + gx;
  const byteIdx = bit >> 3;
  const prev = mask[byteIdx];
  if (prev !== undefined) {
    mask[byteIdx] = prev | (1 << (bit & 7));
  }
}

export function isFogRevealed(mask: Uint8Array, gx: number, gy: number): boolean {
  if (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H) return false;
  const bit = gy * GRID_W + gx;
  const val = mask[bit >> 3];
  if (val === undefined) return false;
  return (val & (1 << (bit & 7))) !== 0;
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
  const len = Math.min(mask.length, FOG_BYTE_LENGTH);
  for (let i = 0; i < len; i++) {
    const byte = mask[i]!;
    if (byte !== 0) count += POPCOUNT_LUT[byte]!;
  }
  return Math.round((count / total) * 1000) / 10;
}

export function encodeFogMaskBase64(mask: Uint8Array): string {
  let out = '';
  for (let i = 0; i < mask.length; i += 3) {
    const b0 = mask[i] ?? 0;
    const b1 = mask[i + 1] ?? 0;
    const b2 = mask[i + 2] ?? 0;
    const trip = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS.charAt((trip >> 18) & 63);
    out += B64_CHARS.charAt((trip >> 12) & 63);
    out += i + 1 < mask.length ? B64_CHARS.charAt((trip >> 6) & 63) : '=';
    out += i + 2 < mask.length ? B64_CHARS.charAt(trip & 63) : '=';
  }
  return out;
}

export function decodeFogMaskBase64(encoded: string): Uint8Array {
  const out = createFogMask();
  if (!encoded) return out;
  let byteIdx = 0;
  for (let i = 0; i < encoded.length && byteIdx < out.length; i += 4) {
    const c0 = B64_CHARS.indexOf(encoded.charAt(i));
    const c1 = B64_CHARS.indexOf(encoded.charAt(i + 1));
    const c2 = encoded.charAt(i + 2) === '=' ? 0 : B64_CHARS.indexOf(encoded.charAt(i + 2));
    const c3 = encoded.charAt(i + 3) === '=' ? 0 : B64_CHARS.indexOf(encoded.charAt(i + 3));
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
