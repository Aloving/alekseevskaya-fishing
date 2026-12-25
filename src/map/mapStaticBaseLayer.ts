/**
 * Static watercolor base layer for Stanitsa Alexeyevskaya:
 * terrain, forests, river/lakes, roads, 394 extruded 2.5D OSM buildings, trees, and paper grain.
 * Drawn into an offscreen canvas cache so 60 FPS pin/pulse animations blit in a single drawImage.
 */
import {
  ALEX_BUZULUK_RIVER,
  ALEX_CEMETERY_POLY,
  ALEX_FOREST_POLYS,
  ALEX_PARK_POLY,
  ALEX_PITCH_POLYS,
  ALEX_REAL_BUILDINGS,
  ALEX_REAL_ROADS,
  ALEX_TSAPLINO_POLY,
  ALEX_VILLAGE_OUTLINE,
  ALEX_WATER_POLYS,
  type VillageLonLat,
} from './alexeyevskayaGeometry';
import { drawWatercolorTree } from './mapDecorations';
import { type MapProjector, projectLonLat, traceLine, traceRing } from './mapProjection';
import { drawExtrudedBuilding25D, type ScreenPt } from './villageBuildings';
import { getWatercolorPaperPattern, type WatercolorVillagePalette } from './watercolorPalette';

const SORTED_REAL_BUILDINGS = [...ALEX_REAL_BUILDINGS].sort((a, b) => b.cy - a.cy);

const ACCENT_TREES: readonly { lon: number; lat: number; pine: boolean; s: number }[] = [
  { lon: 42.1778, lat: 50.289, pine: false, s: 1.0 },
  { lon: 42.1795, lat: 50.2852, pine: true, s: 1.1 },
  { lon: 42.1822, lat: 50.2825, pine: true, s: 1.2 },
  { lon: 42.1861, lat: 50.2912, pine: false, s: 0.95 },
  { lon: 42.1922, lat: 50.2845, pine: false, s: 1.05 },
  { lon: 42.1972, lat: 50.291, pine: true, s: 1.1 },
  { lon: 42.2145, lat: 50.2735, pine: true, s: 1.2 },
  { lon: 42.1645, lat: 50.305, pine: false, s: 1.05 },
];

function drawTerrainAndWater(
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

  const wash = ctx.createRadialGradient(w * 0.78, h * 0.65, 20, w * 0.78, h * 0.65, Math.max(w, h) * 0.6);
  wash.addColorStop(0, pal.steppeWash);
  wash.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  for (const f of ALEX_FOREST_POLYS) {
    traceRing(ctx, p, f.ring);
    ctx.fillStyle = f.pine ? pal.forestPineBase : pal.forestLeafBase;
    ctx.globalAlpha = pal.isDark ? 0.65 : 0.72;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.forestGlow;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  traceRing(ctx, p, ALEX_VILLAGE_OUTLINE);
  ctx.fillStyle = pal.villageLand;
  ctx.fill();
  ctx.strokeStyle = pal.villageBorder;
  ctx.lineWidth = Math.max(1.2, 1.8 * Math.min(1.5, p.zoom));
  ctx.stroke();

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
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const baseW = Math.max(6, 13 * p.zoom);
  for (const seg of ALEX_BUZULUK_RIVER) {
    traceLine(ctx, p, seg);
    ctx.strokeStyle = pal.waterSandRim;
    ctx.lineWidth = baseW + 5;
    ctx.stroke();
    traceLine(ctx, p, seg);
    ctx.strokeStyle = pal.waterShallow;
    ctx.lineWidth = baseW;
    ctx.stroke();
    traceLine(ctx, p, seg);
    ctx.strokeStyle = pal.waterDeep;
    ctx.lineWidth = baseW * 0.56;
    ctx.stroke();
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
    ctx.lineWidth = Math.max(1.5, 2.8 * Math.min(1.4, p.zoom));
    ctx.stroke();
  }
}

function drawRoadsAndStructures(
  ctx: CanvasRenderingContext2D,
  p: MapProjector,
  w: number,
  h: number,
  pal: WatercolorVillagePalette,
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const r of ALEX_REAL_ROADS) {
    traceLine(ctx, p, r.pts);
    const rw = (r.tier === 3 ? 4.4 : r.tier === 2 ? 2.8 : 1.5) * Math.min(1.8, Math.max(0.75, p.zoom));
    if (r.tier >= 2) {
      ctx.strokeStyle = r.tier === 3 ? pal.roadPrimaryCasing : pal.roadSecondaryCasing;
      ctx.lineWidth = rw + 1.8;
      ctx.stroke();
    }
    ctx.strokeStyle = r.tier === 3 ? pal.roadPrimary : r.tier === 2 ? pal.roadSecondary : pal.roadService;
    ctx.lineWidth = rw;
    ctx.stroke();
  }

  const extCtx = { isDark: pal.isDark, snowy: false, zoom: p.zoom, now: 0 };
  for (let bi = 0; bi < SORTED_REAL_BUILDINGS.length; bi++) {
    const b = SORTED_REAL_BUILDINGS[bi];
    if (!b || (p.zoom < 0.72 && b.role === 'residential')) continue;
    const basePts: ScreenPt[] = b.ring.map((ll) => projectLonLat(p, ll[0], ll[1]));
    if (basePts.length < 3) continue;
    let cx = 0;
    let cy = 0;
    for (const pt of basePts) {
      cx += pt.x;
      cy += pt.y;
    }
    cx /= basePts.length;
    cy /= basePts.length;
    if (cx < -60 || cy < -60 || cx > w + 60 || cy > h + 60) continue;
    drawExtrudedBuilding25D(ctx, basePts, b, extCtx, { active: false, hovered: false, colorSeed: bi });
  }

  for (const tr of ACCENT_TREES) {
    const pt = projectLonLat(p, tr.lon, tr.lat);
    drawWatercolorTree(ctx, pt.x, pt.y, tr.s * Math.max(6, Math.min(13, p.zoom * 9)), tr.pine, false, pal.isDark);
  }
}

export function drawStaticMapBaseLayer(
  ctx: CanvasRenderingContext2D,
  p: MapProjector,
  w: number,
  h: number,
  pal: WatercolorVillagePalette,
): void {
  drawTerrainAndWater(ctx, p, w, h, pal);
  drawRoadsAndStructures(ctx, p, w, h, pal);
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
