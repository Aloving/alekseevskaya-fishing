/**
 * Snap Map × Storybook Watercolor 2.5D Canvas Renderer for Stanitsa Alexeyevskaya.
 * Caches the heavy static base layer (terrain, roads, 394 extruded 2.5D buildings, paper texture)
 * into an offscreen canvas so 60 FPS pulsing pins and hover transitions stay silky smooth.
 */
import type { WeatherCondition, WorldNode } from '../core/types';
import { drawRealTrafficSignal, drawWatercolorPierAndBoat } from './mapDecorations';
import { MapHoverAnimator } from './mapHoverAnim';
import {
  drawMapWeatherOverlay,
  drawNodeRoutesAndMarkers,
  type ProjectedWorldNode,
} from './mapOverlays';
import { computeMapProjector, type MapProjector, projectLonLat } from './mapProjection';
import { drawStaticMapBaseLayer } from './mapStaticBaseLayer';
import { IDENTITY_VIEW, type MapView, applyViewToProjector } from './mapView';
import { drawTopoMapBaseLayer, getTopoPaletteForGame, type MapStyle } from './topoMapLayer';
import { getWatercolorPaletteForGame, type WatercolorVillagePalette } from './watercolorPalette';

export type { ProjectedWorldNode } from './mapOverlays';
export type { MapStyle } from './topoMapLayer';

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
  readonly mapStyle?: MapStyle;
  readonly mobile?: boolean;
  readonly view?: MapView;
  readonly viewMoving?: boolean;
  readonly dpr?: number;
  readonly centerLat: number;
  readonly centerLon: number;
}

export class AlekseevskayaMapRenderer {
  private readonly hover = new MapHoverAnimator();
  private baseCanvas: HTMLCanvasElement | null = null;
  private baseKey = '';
  private baseStyleKey = '';
  private baseView: MapView = IDENTITY_VIEW;

  private renderCachedBase(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    state: MapRenderState,
    pal: WatercolorVillagePalette,
  ): void {
    const view = state.view ?? IDENTITY_VIEW;
    const mapStyle: MapStyle = state.mapStyle ?? 'watercolor';
    const drawBase = mapStyle === 'topo' ? drawTopoMapBaseLayer : drawStaticMapBaseLayer;
    const dpr = Math.max(1, state.dpr ?? 1);
    const pw = Math.max(1, Math.round(state.width * dpr));
    const ph = Math.max(1, Math.round(state.height * dpr));
    const isRainy = state.weatherCondition === 'rain' || state.weatherCondition === 'storm';
    const styleKey = `${mapStyle}|${pw}|${ph}|${dpr}|${pal.isDark ? 1 : 0}|${isRainy ? 1 : 0}|${state.centerLat}|${state.centerLon}|${state.nodes.length}`;
    const key = `${styleKey}|${view.zoom.toFixed(4)}|${view.panX.toFixed(2)}|${view.panY.toFixed(2)}`;

    if (typeof document === 'undefined') {
      drawBase(ctx, p, state.width, state.height, pal);
      return;
    }

    // Fast path during active pan/zoom/fly-to: affine-blit cached base layer at 60 FPS,
    // deferring full 394-building vector re-bake until camera settles.
    if (this.baseCanvas && this.baseStyleKey === styleKey && state.viewMoving) {
      const s = view.zoom / Math.max(0.01, this.baseView.zoom);
      if (s >= 0.4 && s <= 2.6) {
        const dx = state.width * 0.5 * (1 - s) + view.panX - s * this.baseView.panX;
        const dy = state.height * 0.5 * (1 - s) + view.panY - s * this.baseView.panY;
        ctx.fillStyle = pal.meadowStops[1];
        ctx.fillRect(0, 0, state.width, state.height);
        ctx.drawImage(this.baseCanvas, dx, dy, state.width * s, state.height * s);
        return;
      }
    }

    if (!this.baseCanvas) this.baseCanvas = document.createElement('canvas');
    if (this.baseKey !== key || this.baseCanvas.width !== pw || this.baseCanvas.height !== ph) {
      if (this.baseCanvas.width !== pw) this.baseCanvas.width = pw;
      if (this.baseCanvas.height !== ph) this.baseCanvas.height = ph;
      const bctx = this.baseCanvas.getContext('2d');
      if (!bctx) {
        drawBase(ctx, p, state.width, state.height, pal);
        return;
      }
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBase(bctx, p, state.width, state.height, pal);
      this.baseKey = key;
      this.baseStyleKey = styleKey;
      this.baseView = view;
    }
    ctx.drawImage(this.baseCanvas, 0, 0, state.width, state.height);
  }

  private drawAnimatedDetails(
    ctx: CanvasRenderingContext2D,
    p: MapProjector,
    pal: WatercolorVillagePalette,
    now: number,
  ): void {
    const tsPt = projectLonLat(p, 42.1932, 50.2872);
    drawWatercolorPierAndBoat(ctx, tsPt.x, tsPt.y, p.zoom, now, false);
    ctx.fillStyle = pal.waterGlint;
    for (let i = 0; i < 6; i++) {
      const sp = projectLonLat(p, 42.172 + i * 0.0022, 50.288 + Math.sin(now * 0.001 + i) * 0.0018);
      const len = 8 + Math.sin(now * 0.0025 + i * 1.4) * 3;
      ctx.fillRect(sp.x - len * 0.5, sp.y, len, 1.5);
    }
    const sigPt = projectLonLat(p, 42.18678, 50.29488);
    drawRealTrafficSignal(ctx, sigPt.x, sigPt.y, p.zoom, now, false);
  }

  render(ctx: CanvasRenderingContext2D, state: MapRenderState): ProjectedWorldNode[] {
    const mapStyle: MapStyle = state.mapStyle ?? 'watercolor';
    const pal =
      mapStyle === 'topo'
        ? getTopoPaletteForGame(state.simHour, state.weatherCondition)
        : getWatercolorPaletteForGame(state.simHour, state.weatherCondition);
    const proj = applyViewToProjector(computeMapProjector(state), state.view ?? IDENTITY_VIEW, state.width, state.height);

    this.renderCachedBase(ctx, proj, state, pal);
    if (mapStyle === 'watercolor') {
      this.drawAnimatedDetails(ctx, proj, pal, state.now);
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
      mapStyle,
      mobile: state.mobile ?? false,
      emphasis: this.hover.update(
        state.now,
        state.nodes.map((n) => n.id),
        new Set([state.selectedNodeId, state.hoveredNodeId].filter((id): id is string => id !== null)),
      ),
    });
  }
}
