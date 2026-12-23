/**
 * Spreads overlapping map markers apart ("fan-out") while keeping each one near its true location.
 * Deterministic: no randomness, same input gives the same layout.
 */
import type { Pt } from './mapView';

export interface FanItem {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export function fanOutMarkers(
  items: readonly FanItem[],
  bounds: { readonly w: number; readonly h: number },
  gap = 6,
  maxShift = 72,
): Pt[] {
  const pos = items.map((it) => ({ x: it.x, y: it.y }));
  for (let iter = 0; iter < 40; iter++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = pos[i]!;
        const b = pos[j]!;
        const minD = items[i]!.r + items[j]!.r + gap;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= minD) continue;
        if (d < 0.5) {
          const ang = (i * 7 + j * 3) * 2.399963;
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          d = 1;
        }
        const push = (minD - d) * 0.5;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        moved = true;
      }
    }
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      const p = pos[i]!;
      const ox = p.x - it.x;
      const oy = p.y - it.y;
      const od = Math.hypot(ox, oy);
      if (od > maxShift) {
        p.x = it.x + (ox / od) * maxShift;
        p.y = it.y + (oy / od) * maxShift;
      }
      p.x = Math.max(it.r + 4, Math.min(bounds.w - it.r - 4, p.x));
      p.y = Math.max(it.r + 4, Math.min(bounds.h - it.r - 4, p.y));
    }
    if (!moved) break;
  }
  return pos;
}
