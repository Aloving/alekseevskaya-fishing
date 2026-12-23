/** Picks the topmost world-map node under a canvas-local point (marker disc first, then label pill). */
import type { ProjectedWorldNode } from './mapOverlays';

export function hitTestNodes(projected: readonly ProjectedWorldNode[], x: number, y: number): ProjectedWorldNode | null {
  for (let i = projected.length - 1; i >= 0; i--) {
    const p = projected[i]!;
    if (Math.hypot(x - p.x, y - p.y) <= p.radius) return p;
  }
  for (let i = projected.length - 1; i >= 0; i--) {
    const p = projected[i]!;
    const b = p.pill;
    if (b.w > 0 && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return p;
  }
  return null;
}
