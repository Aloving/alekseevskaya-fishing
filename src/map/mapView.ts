/**
 * Pan/zoom view transform for the world map. Pure helpers, no DOM.
 * Screen = C + (base - C) * zoom + pan, where C is the canvas centre.
 */
import type { MapProjector } from './mapProjection';

export interface MapView {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

export interface Pt {
  readonly x: number;
  readonly y: number;
}

export const IDENTITY_VIEW: MapView = { zoom: 1, panX: 0, panY: 0 };
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Keeps the fitted content from being dragged completely out of the viewport. */
export function clampView(v: MapView, w: number, h: number): MapView {
  const zoom = clamp(v.zoom, MIN_ZOOM, MAX_ZOOM);
  const limX = (w * zoom) / 2 + w * 0.1;
  const limY = (h * zoom) / 2 + h * 0.1;
  return { zoom, panX: clamp(v.panX, -limX, limX), panY: clamp(v.panY, -limY, limY) };
}

/** Zooms by `factor`, keeping the map point under screen point (px, py) fixed. */
export function zoomAt(v: MapView, factor: number, px: number, py: number, w: number, h: number): MapView {
  const zoom = clamp(v.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  const k = zoom / v.zoom;
  const cx = w / 2;
  const cy = h / 2;
  return clampView({
    zoom,
    panX: px - cx - (px - cx - v.panX) * k,
    panY: py - cy - (py - cy - v.panY) * k,
  }, w, h);
}

/** View that places the base-screen point `base` at screen point `target`. */
export function focusView(base: Pt, w: number, h: number, zoom: number, target: Pt): MapView {
  const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  return clampView({
    zoom: z,
    panX: target.x - w / 2 - (base.x - w / 2) * z,
    panY: target.y - h / 2 - (base.y - h / 2) * z,
  }, w, h);
}

export function easeView(cur: MapView, goal: MapView, k: number): MapView {
  const near = Math.abs(goal.zoom - cur.zoom) < 0.002 && Math.abs(goal.panX - cur.panX) < 0.4 && Math.abs(goal.panY - cur.panY) < 0.4;
  if (near) return goal;
  return {
    zoom: cur.zoom + (goal.zoom - cur.zoom) * k,
    panX: cur.panX + (goal.panX - cur.panX) * k,
    panY: cur.panY + (goal.panY - cur.panY) * k,
  };
}

export function applyViewToProjector(p: MapProjector, v: MapView, w: number, h: number): MapProjector {
  const cx = w / 2;
  const cy = h / 2;
  return {
    ...p,
    cx: cx + (p.cx - cx) * v.zoom + v.panX,
    cy: cy + (p.cy - cy) * v.zoom + v.panY,
    scalePxPerDegLat: p.scalePxPerDegLat * v.zoom,
    // Detail sizes (buildings, trees) grow gently so close zoom stays readable.
    zoom: p.zoom * Math.sqrt(v.zoom),
  };
}
