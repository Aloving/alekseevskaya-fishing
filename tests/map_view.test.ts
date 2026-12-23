import { describe, expect, it } from 'vitest';
import { fanOutMarkers } from '../src/map/mapFanOut';
import { IDENTITY_VIEW, MAX_ZOOM, MIN_ZOOM, focusView, zoomAt } from '../src/map/mapView';

describe('map view helpers', () => {
  it('fans out overlapping markers deterministically and keeps them near home', () => {
    const items = [{ x: 100, y: 100, r: 15 }, { x: 102, y: 101, r: 15 }, { x: 100, y: 100, r: 15 }];
    const a = fanOutMarkers(items, { w: 400, h: 300 });
    const b = fanOutMarkers(items, { w: 400, h: 300 });
    expect(a).toEqual(b);
    for (let i = 0; i < a.length; i++) {
      for (let j = i + 1; j < a.length; j++) {
        expect(Math.hypot(a[i]!.x - a[j]!.x, a[i]!.y - a[j]!.y)).toBeGreaterThanOrEqual(30);
      }
      expect(Math.hypot(a[i]!.x - 100, a[i]!.y - 100)).toBeLessThanOrEqual(73);
    }
  });

  it('leaves distant markers untouched', () => {
    const out = fanOutMarkers([{ x: 50, y: 50, r: 15 }, { x: 250, y: 150, r: 15 }], { w: 400, h: 300 });
    expect(out).toEqual([{ x: 50, y: 50 }, { x: 250, y: 150 }]);
  });

  it('zoomAt keeps the anchor point fixed and clamps zoom', () => {
    const w = 400;
    const h = 300;
    const v = zoomAt(IDENTITY_VIEW, 2, 300, 100, w, h);
    // base point under (300,100) at identity must still map to (300,100)
    const sx = w / 2 + (300 - w / 2) * v.zoom + v.panX;
    const sy = h / 2 + (100 - h / 2) * v.zoom + v.panY;
    expect(sx).toBeCloseTo(300, 5);
    expect(sy).toBeCloseTo(100, 5);
    expect(zoomAt(IDENTITY_VIEW, 100, 0, 0, w, h).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(IDENTITY_VIEW, 0.01, 0, 0, w, h).zoom).toBe(MIN_ZOOM);
  });

  it('focusView places the node at the requested screen point', () => {
    const v = focusView({ x: 120, y: 80 }, 400, 300, 2.4, { x: 200, y: 150 });
    expect(200 + (120 - 200) * v.zoom + v.panX).toBeCloseTo(200, 5);
    expect(150 + (80 - 150) * v.zoom + v.panY).toBeCloseTo(150, 5);
  });
});
