/**
 * Standalone Snap Map × Storybook Watercolor 2.5D Canvas Renderer
 * for Stanitsa Alexeyevskaya (Волгоградская обл., р. Бузулук).
 * Uses real OpenStreetMap geometry ported from lemon-boards.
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
  drawExtrudedBuilding25D,
  drawRealTrafficSignal,
  drawWatercolorPierAndBoat,
  drawWatercolorTree,
  type ScreenPt,
} from './villageBuildings';
import {
  getWatercolorPaletteForGame,
  getWatercolorPaperPattern,
  type WatercolorVillagePalette,
} from './watercolorPalette';

export interface MapProjector {
  readonly cx: number;
  readonly cy: number;
  readonly scalePxPerDegLat: number;
  readonly cosLat: number;
  readonly centerLon: number;
  readonly centerLat: number;
  readonly zoom: number;
}

export interface ProjectedWorldNode {
  readonly node: WorldNode;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface MapRenderState {
  readonly width: number;
  readonly height: number;
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
  readonly now: number;
  readonly simHour: number;
  readonly weatherCondition: WeatherCondition;
  readonly nodes: readonly WorldNode[];
  readonly roads: readonly (readonly [string, string])[];
  readonly currentNodeId: string;
  readonly selectedNodeId: string | null;
  readonly hoveredNodeId: string | null;
  readonly centerLat: number;
  readonly centerLon: number;
}

export function computeMapProjector(state: MapRenderState): MapProjector {
  const baseScale = Math.min(state.width, state.height) * 21.5;
  const scalePxPerDegLat = baseScale * state.zoom;
  const cosLat = Math.cos((state.centerLat * Math.PI) / 180);
  return {
    cx: state.width * 0.5 + state.panX,
    cy: state.height * 0.5 + state.panY,
    scalePxPerDegLat,
    cosLat,
    centerLon: state.centerLon,
    centerLat: state.centerLat,
    zoom: state.zoom,
  };
}

export function projectLonLat(p: MapProjector, lon: number, lat: number): ScreenPt {
  return {
    x: p.cx + (lon - p.centerLon) * p.cosLat * p.scalePxPerDegLat,
    y: p.cy - (lat - p.centerLat) * p.scalePxPerDegLat,
  };
}

function traceRing(ctx: CanvasRenderingContext2D, p: MapProjector, ring: readonly VillageLonLat[]): void {
  if (ring.length === 0) return;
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

function traceLine(ctx: CanvasRenderingContext2D, p: MapProjector, line: readonly VillageLonLat[]): void {
  if (line.length < 2) return;
  const first = line[0];
  if (!first) return;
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

function getNodeEmoji(node: WorldNode): string {
  if (node.type === 'cabin') return '🏡';
  if (node.type === 'shop') return '🛒';
  if (node.waterbodyId === 'tsaplino_lake') return '🦆';
  if (node.waterbodyId === 'buzuluk_bridge') return '🌉';
  if (node.waterbodyId === 'mokhovets_deep') return '🐚';
  return '🌿';
}

function getNodeAccent(node: WorldNode): string {
  if (node.type === 'cabin') return '#d97706';
  if (node.type === 'shop') return '#e11d48';
  return '#0284c7';
}

export class AlekseevskayaMapRenderer {
  private drawBackdrop(
    ctx: CanvasRenderingContext2D,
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
  }

  private drawVillageLand(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    pal: WatercolorVillagePalette,
  ): void {
    traceRing(ctx, p, ALEX_VILLAGE_OUTLINE);
    ctx.fillStyle = pal.villageLand;
    ctx.fill();
    ctx.strokeStyle = pal.villageBorder;
    ctx.lineWidth = Math.max(1.5, 2.2 * Math.min(1.5, p.zoom));
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawForests(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    pal: WatercolorVillagePalette,
  ): void {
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
  }

  private drawSpecialGrounds(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    pal: WatercolorVillagePalette,
  ): void {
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
  }

  private drawWater(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    pal: WatercolorVillagePalette,
    now: number,
  ): void {
    // River Buzuluk (layered watercolor sand rim + shallow + deep)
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

    // Floodplain lakes & Tsaplino
    const waterList: readonly { name?: string; ring: readonly VillageLonLat[] }[] = [
      { name: 'оз. Цаплино', ring: ALEX_TSAPLINO_POLY },
      ...ALEX_WATER_POLYS,
    ];
    for (const w of waterList) {
      traceRing(ctx, p, w.ring);
      ctx.fillStyle = pal.waterShallow;
      ctx.fill();
      ctx.strokeStyle = pal.waterSandRim;
      ctx.lineWidth = Math.max(1.5, 2.8 * Math.min(1.4, p.zoom));
      ctx.stroke();

      traceRing(ctx, p, w.ring);
      ctx.strokeStyle = pal.waterDeep;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Subtle animated pier & boat on Lake Tsaplino
    const tsPt = projectLonLat(p, 42.1932, 50.2872);
    drawWatercolorPierAndBoat(ctx, tsPt.x, tsPt.y, p.zoom, now, false);

    // Subtle river glint ripples
    ctx.fillStyle = pal.waterGlint;
    for (let i = 0; i < 6; i++) {
      const rx = 42.172 + i * 0.0022;
      const ry = 50.288 + Math.sin(now * 0.001 + i) * 0.0018;
      const sp = projectLonLat(p, rx, ry);
      const len = 8 + Math.sin(now * 0.0025 + i * 1.4) * 3;
      ctx.fillRect(sp.x - len * 0.5, sp.y, len, 1.5);
    }
  }

  private drawRoads(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    pal: WatercolorVillagePalette,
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
      ctx.strokeStyle =
        r.tier === 3 ? pal.roadPrimary : r.tier === 2 ? pal.roadSecondary : pal.roadService;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }

  private drawBuildingsAndTrees(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    pal: WatercolorVillagePalette,
    now: number,
  ): void {
    const extCtx = {
      isDark: pal.isDark,
      snowy: false,
      zoom: p.zoom,
      now,
    };

    // Sort buildings north->south for accurate 2.5D painter's occlusion
    const sorted = [...ALEX_REAL_BUILDINGS].sort((a, b) => b.cy - a.cy);
    for (let bi = 0; bi < sorted.length; bi++) {
      const b = sorted[bi];
      if (!b) continue;
      // Skip tiny residential houses when zoomed far out for silky 60fps
      if (p.zoom < 0.72 && b.role === 'residential') continue;
      const basePts: ScreenPt[] = [];
      let sumX = 0;
      let sumY = 0;
      for (const ll of b.ring) {
        const sp = projectLonLat(p, ll[0], ll[1]);
        basePts.push(sp);
        sumX += sp.x;
        sumY += sp.y;
      }
      if (basePts.length < 3) continue;
      const cx = sumX / basePts.length;
      const cy = sumY / basePts.length;
      if (cx < -60 || cy < -60 || cx > p.cx * 2 + 120 || cy > p.cy * 2 + 120) continue;
      drawExtrudedBuilding25D(ctx, basePts, b, extCtx, {
        active: false,
        hovered: false,
        colorSeed: bi,
      });
    }

    // Iconic single traffic signal of Stanitsa Alexeyevskaya
    const sigPt = projectLonLat(p, 42.18678, 50.29488);
    drawRealTrafficSignal(ctx, sigPt.x, sigPt.y, p.zoom, now, false);

    // Decorative watercolor pine/leaf accent trees along river & park
    const trees: readonly { lon: number; lat: number; pine: boolean; s: number }[] = [
      { lon: 42.1778, lat: 50.289, pine: false, s: 1.0 },
      { lon: 42.1795, lat: 50.2852, pine: true, s: 1.1 },
      { lon: 42.1822, lat: 50.2825, pine: true, s: 1.2 },
      { lon: 42.1861, lat: 50.2912, pine: false, s: 0.95 },
      { lon: 42.1922, lat: 50.2845, pine: false, s: 1.05 },
      { lon: 42.1972, lat: 50.291, pine: true, s: 1.1 },
      { lon: 42.2145, lat: 50.2735, pine: true, s: 1.2 },
      { lon: 42.1645, lat: 50.305, pine: false, s: 1.05 },
    ];
    for (let i = 0; i < trees.length; i++) {
      const tr = trees[i];
      if (!tr) continue;
      const pt = projectLonLat(p, tr.lon, tr.lat);
      drawWatercolorTree(
        ctx,
        pt.x,
        pt.y,
        tr.s * Math.max(6, Math.min(13, p.zoom * 9)),
        tr.pine,
        false,
        pal.isDark,
      );
    }
  }

  private drawNodeRoutes(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    state: MapRenderState,
    pal: WatercolorVillagePalette,
  ): void {
    const nodeMap = new Map<string, WorldNode>();
    for (const n of state.nodes) nodeMap.set(n.id, n);

    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -(state.now * 0.015) % 13;
    for (const [aId, bId] of state.roads) {
      const a = nodeMap.get(aId);
      const b = nodeMap.get(bId);
      if (!a || !b) continue;
      const pa = projectLonLat(p, a.lon, a.lat);
      const pb = projectLonLat(p, b.lon, b.lat);
      const isActiveEdge =
        aId === state.currentNodeId ||
        bId === state.currentNodeId ||
        aId === state.selectedNodeId ||
        bId === state.selectedNodeId;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      const mx = (pa.x + pb.x) * 0.5;
      const my = (pa.y + pb.y) * 0.5 - 14;
      ctx.quadraticCurveTo(mx, my, pb.x, pb.y);
      ctx.strokeStyle = isActiveEdge
        ? '#f59e0b'
        : pal.isDark
          ? 'rgba(148, 163, 184, 0.55)'
          : 'rgba(56, 48, 38, 0.42)';
      ctx.lineWidth = isActiveEdge ? 3.2 : 2.1;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    pal: WatercolorVillagePalette,
    accent: string,
  ): void {
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    const padX = 9;
    const textW = ctx.measureText(text).width;
    const w = textW + padX * 2;
    const h = 23;
    const rx = x - w * 0.5;
    const ry = y - h * 0.5;

    ctx.fillStyle = pal.pillBg;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(rx, ry, w, h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.pillInk;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
  }

  render(ctx: CanvasRenderingContext2D, state: MapRenderState): ProjectedWorldNode[] {
    const pal = getWatercolorPaletteForGame(state.simHour, state.weatherCondition);
    const proj = computeMapProjector(state);

    this.drawBackdrop(ctx, state.width, state.height, pal);
    this.drawForests(ctx, proj, pal);
    this.drawVillageLand(ctx, proj, pal);
    this.drawSpecialGrounds(ctx, proj, pal);
    this.drawWater(ctx, proj, pal, state.now);
    this.drawRoads(ctx, proj, pal);
    this.drawBuildingsAndTrees(ctx, proj, pal, state.now);

    // Cold-press paper grain wash
    const pattern = getWatercolorPaperPattern(ctx);
    if (pattern) {
      ctx.save();
      ctx.globalAlpha = pal.paperAlpha;
      ctx.globalCompositeOperation = pal.isDark ? 'screen' : 'multiply';
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, state.width, state.height);
      ctx.restore();
    }

    // Rain overlay on map when raining/stormy
    if (state.weatherCondition === 'rain' || state.weatherCondition === 'storm') {
      ctx.save();
      ctx.strokeStyle = state.weatherCondition === 'storm' ? 'rgba(186,230,253,0.45)' : 'rgba(186,230,253,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 65; i++) {
        const px = ((i * 97 + state.now * 0.35) % (state.width + 80)) - 40;
        const py = ((i * 61 + state.now * 0.72) % (state.height + 60)) - 30;
        ctx.moveTo(px, py);
        ctx.lineTo(px - 6, py + 15);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Travel routes
    this.drawNodeRoutes(ctx, proj, state, pal);

    // Interactive game nodes
    const projectedNodes: ProjectedWorldNode[] = [];
    for (const node of state.nodes) {
      const pt = projectLonLat(proj, node.lon, node.lat);
      const isCurrent = node.id === state.currentNodeId;
      const isSelected = node.id === state.selectedNodeId;
      const isHovered = node.id === state.hoveredNodeId;
      const baseR = isSelected || isHovered ? 22 : isCurrent ? 21 : 18;
      const accent = getNodeAccent(node);

      if (isCurrent) {
        const pulse = 1 + Math.sin(state.now * 0.005) * 0.2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseR * 1.38 * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Drop shadow
      ctx.beginPath();
      ctx.arc(pt.x, pt.y + 3, baseR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.fill();

      // Badge circle
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, baseR, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#fef3c7' : pal.isDark ? '#0f172a' : '#fffdf7';
      ctx.fill();
      ctx.strokeStyle = isCurrent ? '#f59e0b' : accent;
      ctx.lineWidth = isSelected || isHovered || isCurrent ? 3.4 : 2.5;
      ctx.stroke();

      ctx.font = `${baseR >= 21 ? 19 : 16}px system-ui, "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getNodeEmoji(node), pt.x, pt.y + 1);

      const labelShort = node.name.split(' (')[0] ?? node.name;
      this.drawPill(ctx, pt.x, pt.y + baseR + 14, labelShort, pal, isCurrent ? '#f59e0b' : accent);

      projectedNodes.push({ node, x: pt.x, y: pt.y, radius: baseR + 6 });
    }

    // Subtle compass / map badge
    this.drawPill(
      ctx,
      138,
      26,
      'ст. Алексеевская · OSM 2.5D',
      pal,
      pal.isDark ? '#38bdf8' : '#16a34a',
    );

    return projectedNodes;
  }
}
