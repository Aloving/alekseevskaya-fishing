/**
 * Soviet Genshtab / Fishing Atlas topographic 1:25 000 map base layer for Stanitsa Alexeyevskaya:
 * warm topo paper, elevation valley contours, dashed forest perimeters with tree glyphs,
 * blue-ink hydrology, Soviet ochre/white/dashed roads, and crisp 2D building footprints.
 */
import {
  ALEX_BUZULUK_RIVER,
  ALEX_CEMETERY_POLY,
  ALEX_FOREST_POLYS,
  ALEX_PARK_POLY,
  ALEX_PITCH_POLYS,
  ALEX_REAL_ROADS,
  ALEX_TSAPLINO_POLY,
  ALEX_VILLAGE_OUTLINE,
  ALEX_WATER_POLYS,
  type VillageLonLat,
} from './alexeyevskayaGeometry';
import { type MapProjector, projectLonLat, traceLine, traceRing } from './mapProjection';
import { drawTopoCoordGridAndScale } from './topoGridAndScale';
import { getWatercolorPaperPattern, type WatercolorVillagePalette } from './watercolorPalette';

export { getTopoPaletteForGame, type MapStyle } from './topoPalette';

const CONTOUR_OFFSETS: readonly number[] = [18, 34, 52];

function drawTopoForestSymbols(ctx: CanvasRenderingContext2D, p: MapProjector, pal: WatercolorVillagePalette): void {
  ctx.save();
  ctx.strokeStyle = pal.isDark ? 'rgba(130, 184, 130, 0.55)' : 'rgba(68, 108, 58, 0.65)';
  ctx.lineWidth = 1;
  for (const f of ALEX_FOREST_POLYS) {
    let sx = 0;
    let sy = 0;
    for (const ll of f.ring) {
      const pt = projectLonLat(p, ll[0], ll[1]);
      sx += pt.x;
      sy += pt.y;
    }
    if (f.ring.length < 3) continue;
    const cx = sx / f.ring.length;
    const cy = sy / f.ring.length;
    const r = Math.max(2.6, Math.min(4.5, 3.2 * p.zoom));
    ctx.beginPath();
    if (f.pine) {
      ctx.moveTo(cx, cy - r * 1.4);
      ctx.lineTo(cx, cy + r * 0.9);
      ctx.moveTo(cx - r, cy - r * 0.1);
      ctx.lineTo(cx, cy - r * 1.1);
      ctx.lineTo(cx + r, cy - r * 0.1);
    } else {
      ctx.arc(cx, cy - r * 0.4, r * 0.75, 0, Math.PI * 2);
      ctx.moveTo(cx, cy + r * 0.35);
      ctx.lineTo(cx, cy + r * 1.15);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawHydrologyAndContours(ctx: CanvasRenderingContext2D, p: MapProjector, pal: WatercolorVillagePalette): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const baseW = Math.max(5.5, 11.5 * p.zoom);

  for (const off of CONTOUR_OFFSETS) {
    ctx.lineWidth = baseW + off * Math.min(1.5, Math.max(0.7, p.zoom));
    ctx.strokeStyle = pal.isDark ? 'rgba(196, 138, 88, 0.05)' : 'rgba(168, 112, 62, 0.065)';
    for (const seg of ALEX_BUZULUK_RIVER) {
      traceLine(ctx, p, seg);
      ctx.stroke();
    }
  }

  for (const seg of ALEX_BUZULUK_RIVER) {
    traceLine(ctx, p, seg);
    ctx.strokeStyle = pal.waterSandRim;
    ctx.lineWidth = baseW + 2.4;
    ctx.stroke();
    traceLine(ctx, p, seg);
    ctx.strokeStyle = pal.waterShallow;
    ctx.lineWidth = baseW;
    ctx.stroke();
    traceLine(ctx, p, seg);
    ctx.strokeStyle = pal.waterDeep;
    ctx.lineWidth = Math.max(1.2, baseW * 0.24);
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const lakes: readonly { ring: readonly VillageLonLat[] }[] = [
    { ring: ALEX_TSAPLINO_POLY },
    ...ALEX_WATER_POLYS,
  ];
  for (const lake of lakes) {
    traceRing(ctx, p, lake.ring);
    ctx.fillStyle = pal.waterShallow;
    ctx.fill();
    ctx.strokeStyle = pal.waterSandRim;
    ctx.lineWidth = Math.max(1.2, 1.8 * Math.min(1.4, p.zoom));
    ctx.stroke();
  }
  ctx.restore();
}

function drawTopoRoads(
  ctx: CanvasRenderingContext2D,
  p: MapProjector,
  pal: WatercolorVillagePalette,
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const r of ALEX_REAL_ROADS) {
    traceLine(ctx, p, r.pts);
    const rw = (r.tier === 3 ? 4.2 : r.tier === 2 ? 2.6 : 1.3) * Math.min(1.7, Math.max(0.75, p.zoom));
    if (r.tier >= 2) {
      ctx.setLineDash([]);
      ctx.strokeStyle = r.tier === 3 ? pal.roadPrimaryCasing : pal.roadSecondaryCasing;
      ctx.lineWidth = rw + 2;
      ctx.stroke();
      ctx.strokeStyle = r.tier === 3 ? pal.roadPrimary : pal.roadSecondary;
      ctx.lineWidth = rw;
      ctx.stroke();
    } else {
      ctx.setLineDash([4.5, 3.2]);
      ctx.strokeStyle = pal.roadService;
      ctx.lineWidth = rw;
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  ctx.restore();
}

export function drawTopoMapBaseLayer(
  ctx: CanvasRenderingContext2D,
  p: MapProjector,
  w: number,
  h: number,
  pal: WatercolorVillagePalette,
): void {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, pal.meadowStops[0]);
  g.addColorStop(0.55, pal.meadowStops[1]);
  g.addColorStop(1, pal.meadowStops[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  for (const f of ALEX_FOREST_POLYS) {
    traceRing(ctx, p, f.ring);
    ctx.fillStyle = f.pine ? pal.forestPineBase : pal.forestLeafBase;
    ctx.fill();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = pal.forestGlow;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
  drawTopoForestSymbols(ctx, p, pal);

  traceRing(ctx, p, ALEX_VILLAGE_OUTLINE);
  ctx.fillStyle = pal.villageLand;
  ctx.fill();
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = pal.villageBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  traceRing(ctx, p, ALEX_PARK_POLY);
  ctx.fillStyle = pal.parkFill;
  ctx.fill();
  traceRing(ctx, p, ALEX_CEMETERY_POLY);
  ctx.fillStyle = pal.cemeteryFill;
  ctx.fill();
  for (const pitch of ALEX_PITCH_POLYS) {
    traceRing(ctx, p, pitch);
    ctx.fillStyle = pal.pitchGrass;
    ctx.fill();
    ctx.strokeStyle = pal.pitchTrack;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  drawHydrologyAndContours(ctx, p, pal);
  drawTopoRoads(ctx, p, pal);
  drawTopoCoordGridAndScale(ctx, p, w, h, pal);

  const pattern = getWatercolorPaperPattern(ctx);
  if (pattern) {
    ctx.save();
    ctx.globalAlpha = pal.paperAlpha;
    ctx.globalCompositeOperation = pal.isDark ? 'screen' : 'multiply';
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
