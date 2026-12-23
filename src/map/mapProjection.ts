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

export interface MapProjectorParams {
  readonly width: number;
  readonly height: number;
  readonly centerLat: number;
  readonly centerLon: number;
  readonly nodes?: readonly { readonly lat: number; readonly lon: number }[];
}

export function computeMapProjector(params: MapProjectorParams): MapProjector {
  const baseScale = Math.max(1, Math.min(params.width, params.height) * 21.5);
  const nodes = params.nodes;
  if (!nodes || nodes.length === 0) {
    return {
      cx: params.width * 0.5,
      cy: params.height * 0.5,
      scalePxPerDegLat: baseScale * 0.92,
      cosLat: Math.cos((params.centerLat * Math.PI) / 180),
      centerLon: params.centerLon,
      centerLat: params.centerLat,
      zoom: 0.92,
    };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const n of nodes) {
    if (n.lat < minLat) minLat = n.lat;
    if (n.lat > maxLat) maxLat = n.lat;
    if (n.lon < minLon) minLon = n.lon;
    if (n.lon > maxLon) maxLon = n.lon;
  }

  const midLat = (minLat + maxLat) * 0.5;
  const midLon = (minLon + maxLon) * 0.5;
  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const spanX = Math.max(0.008, (maxLon - minLon) * cosLat);
  const spanY = Math.max(0.008, maxLat - minLat);

  const padLeft = Math.min(130, params.width * 0.14);
  const padRight = Math.min(130, params.width * 0.14);
  const padTop = Math.min(82, params.height * 0.14);
  const padBottom = Math.min(76, params.height * 0.13);
  const availW = Math.max(120, params.width - padLeft - padRight);
  const availH = Math.max(120, params.height - padTop - padBottom);
  const scalePxPerDegLat = Math.min(availW / spanX, availH / spanY);
  const zoom = Math.max(0.55, Math.min(1.6, scalePxPerDegLat / baseScale));

  return {
    cx: padLeft + availW * 0.5,
    cy: padTop + availH * 0.5,
    scalePxPerDegLat,
    cosLat,
    centerLon: midLon,
    centerLat: midLat,
    zoom,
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
