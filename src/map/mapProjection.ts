/**
 * Equirectangular local projection & Canvas path tracing helpers for Stanitsa Alexeyevskaya.
 */
import type { VillageLonLat } from './alexeyevskayaGeometry';
import type { ScreenPt } from './villageBuildings';

export interface MapProjector {
  readonly cx: number;
  readonly cy: number;
  readonly scalePxPerDegLat: number;
  readonly cosLat: number;
  readonly centerLon: number;
  readonly centerLat: number;
  readonly zoom: number;
}

export function computeMapProjector(params: {
  width: number;
  height: number;
  panX: number;
  panY: number;
  zoom: number;
  centerLat: number;
  centerLon: number;
}): MapProjector {
  const baseScale = Math.min(params.width, params.height) * 21.5;
  return {
    cx: params.width * 0.5 + params.panX,
    cy: params.height * 0.5 + params.panY,
    scalePxPerDegLat: baseScale * params.zoom,
    cosLat: Math.cos((params.centerLat * Math.PI) / 180),
    centerLon: params.centerLon,
    centerLat: params.centerLat,
    zoom: params.zoom,
  };
}

export function projectLonLat(p: MapProjector, lon: number, lat: number): ScreenPt {
  return {
    x: p.cx + (lon - p.centerLon) * p.cosLat * p.scalePxPerDegLat,
    y: p.cy - (lat - p.centerLat) * p.scalePxPerDegLat,
  };
}

export function traceRing(
  ctx: CanvasRenderingContext2D,
  p: MapProjector,
  ring: readonly VillageLonLat[],
): void {
  const first = ring[0];
  if (!first) return;
  const s0 = projectLonLat(p, first[0], first[1]);
  ctx.beginPath();
  ctx.moveTo(s0.x, s0.y);
  for (let i = 1; i < ring.length; i++) {
    const pt = ring[i];
    if (!pt) continue;
    const s = projectLonLat(p, pt[0], pt[1]);
    ctx.lineTo(s.x, s.y);
  }
  ctx.closePath();
}

export function traceLine(
  ctx: CanvasRenderingContext2D,
  p: MapProjector,
  line: readonly VillageLonLat[],
): void {
  const first = line[0];
  if (!first || line.length < 2) return;
  const s0 = projectLonLat(p, first[0], first[1]);
  ctx.beginPath();
  ctx.moveTo(s0.x, s0.y);
  for (let i = 1; i < line.length; i++) {
    const pt = line[i];
    if (!pt) continue;
    const s = projectLonLat(p, pt[0], pt[1]);
    ctx.lineTo(s.x, s.y);
  }
}
