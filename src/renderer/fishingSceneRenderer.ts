/**
 * Thin panoramic scene compositor delegating to single-responsibility painters.
 */
import type {
  BakedBathymetry,
  GameCatalogs,
  GameState,
  WaterbodyConfig,
  WaterbodyEcosystem,
} from '../core/types';
import { renderDepthOverlay } from './depthVisualizer';
import { waterNormToScreen } from './sceneMath';
import { paintSkyAndFarBank } from './skyAndBankPainter';
import { paintShorelineAndRods, paintUserPins } from './tacklePainter';
import { paintWaterSurface } from './waterPainter';

export {
  WATER_BOTTOM_RATIO,
  WATER_TOP_RATIO,
  screenToWaterNorm,
  waterNormToScreen,
} from './sceneMath';

export interface SceneHoverState {
  readonly waterX: number;
  readonly waterY: number;
  readonly inWater: boolean;
}

export interface FishingSceneRenderParams {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly nowMs: number;
  readonly state: GameState;
  readonly waterbody: WaterbodyConfig;
  readonly baked: BakedBathymetry;
  readonly eco: WaterbodyEcosystem;
  readonly catalogs: GameCatalogs;
  readonly showDepthOverlay: boolean;
  readonly showsSnags: boolean;
  readonly hover: SceneHoverState;
}

export function renderFishingScene(params: FishingSceneRenderParams): void {
  const { ctx, width, height, nowMs, state, waterbody, baked, eco, catalogs, hover } = params;
  const isRainy = state.weather.condition === 'rain' || state.weather.condition === 'storm';
  const isStorm = state.weather.condition === 'storm';

  paintSkyAndFarBank(ctx, width, height, state.player.simHour, waterbody, isRainy, isStorm, nowMs);
  paintWaterSurface(ctx, width, height, nowMs, state, waterbody, eco);

  if (params.showDepthOverlay) {
    renderDepthOverlay({ ctx, width, height, baked, eco, showsSnags: params.showsSnags });
  }

  paintUserPins(ctx, width, height, state.userPins, waterbody.id);
  paintShorelineAndRods(ctx, width, height, nowMs, state, catalogs);

  if (hover.inWater) {
    const { sx, sy } = waterNormToScreen(hover.waterX, hover.waterY, width, height);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 14, 6, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (isRainy) {
    ctx.strokeStyle = isStorm ? 'rgba(203, 235, 255, 0.52)' : 'rgba(186, 230, 253, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const count = isStorm ? 120 : 75;
    for (let i = 0; i < count; i++) {
      const rx = ((i * 97 + nowMs * 0.25) % (width + 60)) - 30;
      const ry = ((i * 59 + nowMs * 0.92) % (height + 40)) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - (isStorm ? 10 : 5), ry + (isStorm ? 22 : 14));
    }
    ctx.stroke();
  }
}
