/**
 * Snap Map × Storybook Watercolor 2.5D Canvas Renderer for Stanitsa Alexeyevskaya.
 * Delegates projection, decorations, and game overlays to focused single-responsibility modules.
 */
import type { WeatherCondition, WorldNode } from '../core/types';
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
import {
  drawRealTrafficSignal,
  drawWatercolorPierAndBoat,
  drawWatercolorTree,
} from './mapDecorations';
import {
  drawMapWeatherOverlay,
  drawNodeRoutesAndMarkers,
  type ProjectedWorldNode,
} from './mapOverlays';
import {
  computeMapProjector,
  type MapProjector,
  projectLonLat,
  traceLine,
  traceRing,
} from './mapProjection';
import { MapHoverAnimator } from './mapHoverAnim';
import { IDENTITY_VIEW, type MapView, applyViewToProjector } from './mapView';
import { drawExtrudedBuilding25D, type ScreenPt } from './villageBuildings';
import {
  getWatercolorPaletteForGame,
  getWatercolorPaperPattern,
  type WatercolorVillagePalette,
} from './watercolorPalette';

export type { ProjectedWorldNode } from './mapOverlays';

export interface MapRenderState {
  readonly width: number;
  readonly height: number;
  readonly now: number;
  readonly simHour: number;
  readonly weatherCondition: WeatherCondition;
  readonly nodes: readonly WorldNode[];
  readonly roads: readonly (readonly [string, string])[];
  readonly currentNodeId: string;
  readonly selectedNodeId: string | null;
  readonly hoveredNodeId: string | null;
  readonly mobile?: boolean;
  readonly view?: MapView;
  readonly centerLat: number;
  readonly centerLon: number;
}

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

export class AlekseevskayaMapRenderer {
  private readonly hover = new MapHoverAnimator();

  private drawTerrainAndWater(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    w: number,
    h: number,
    pal: WatercolorVillagePalette,
    now: number,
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

    const tsPt = projectLonLat(p, 42.1932, 50.2872);
    drawWatercolorPierAndBoat(ctx, tsPt.x, tsPt.y, p.zoom, now, false);

    ctx.fillStyle = pal.waterGlint;
    for (let i = 0; i < 6; i++) {
      const sp = projectLonLat(p, 42.172 + i * 0.0022, 50.288 + Math.sin(now * 0.001 + i) * 0.0018);
      const len = 8 + Math.sin(now * 0.0025 + i * 1.4) * 3;
      ctx.fillRect(sp.x - len * 0.5, sp.y, len, 1.5);
    }
  }

  private drawRoadsAndStructures(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    pal: WatercolorVillagePalette,
    now: number,
  ): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const r of ALEX_REAL_ROADS) {
      traceLine(ctx, p, r.pts);
      const w = (r.tier === 3 ? 4.4 : r.tier === 2 ? 2.8 : 1.5) * Math.min(1.8, Math.max(0.75, p.zoom));
      if (r.tier >= 2) {
        ctx.strokeStyle = r.tier === 3 ? pal.roadPrimaryCasing : pal.roadSecondaryCasing;
        ctx.lineWidth = w + 1.8;
        ctx.stroke();
      }
      ctx.strokeStyle = r.tier === 3 ? pal.roadPrimary : r.tier === 2 ? pal.roadSecondary : pal.roadService;
      ctx.lineWidth = w;
      ctx.stroke();
    }

    const extCtx = { isDark: pal.isDark, snowy: false, zoom: p.zoom, now };
    const sorted = [...ALEX_REAL_BUILDINGS].sort((a, b) => b.cy - a.cy);
    for (let bi = 0; bi < sorted.length; bi++) {
      const b = sorted[bi];
      if (!b || (p.zoom < 0.72 && b.role === 'residential')) continue;
      const basePts: ScreenPt[] = b.ring.map((ll) => projectLonLat(p, ll[0], ll[1]));
      if (basePts.length < 3) continue;
      const cx = basePts.reduce((acc, pt) => acc + pt.x, 0) / basePts.length;
      const cy = basePts.reduce((acc, pt) => acc + pt.y, 0) / basePts.length;
      if (cx < -60 || cy < -60 || cx > p.cx * 2 + 120 || cy > p.cy * 2 + 120) continue;
      drawExtrudedBuilding25D(ctx, basePts, b, extCtx, { active: false, hovered: false, colorSeed: bi });
    }

    const sigPt = projectLonLat(p, 42.18678, 50.29488);
    drawRealTrafficSignal(ctx, sigPt.x, sigPt.y, p.zoom, now, false);

    for (const tr of ACCENT_TREES) {
      const pt = projectLonLat(p, tr.lon, tr.lat);
      drawWatercolorTree(ctx, pt.x, pt.y, tr.s * Math.max(6, Math.min(13, p.zoom * 9)), tr.pine, false, pal.isDark);
    }
  }

  render(ctx: CanvasRenderingContext2D, state: MapRenderState): ProjectedWorldNode[] {
    const pal = getWatercolorPaletteForGame(state.simHour, state.weatherCondition);
    const proj = applyViewToProjector(computeMapProjector(state), state.view ?? IDENTITY_VIEW, state.width, state.height);

    this.drawTerrainAndWater(ctx, proj, state.width, state.height, pal, state.now);
    this.drawRoadsAndStructures(ctx, proj, pal, state.now);

    const pattern = getWatercolorPaperPattern(ctx);
    if (pattern) {
      ctx.save();
      ctx.globalAlpha = pal.paperAlpha;
      ctx.globalCompositeOperation = pal.isDark ? 'screen' : 'multiply';
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, state.width, state.height);
      ctx.restore();
    }

    drawMapWeatherOverlay(ctx, state.width, state.height, state.now, state.weatherCondition);
    return drawNodeRoutesAndMarkers({
      ctx,
      proj,
      pal,
      width: state.width,
      height: state.height,
      now: state.now,
      nodes: state.nodes,
      roads: state.roads,
      currentNodeId: state.currentNodeId,
      selectedNodeId: state.selectedNodeId,
      mobile: state.mobile ?? false,
      emphasis: this.hover.update(
        state.now,
        state.nodes.map((n) => n.id),
        new Set([state.selectedNodeId, state.hoveredNodeId].filter((id): id is string => id !== null)),
      ),
    });
  }
}
