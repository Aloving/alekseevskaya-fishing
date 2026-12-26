/**
 * Shoreline rod placement, banksticks, lines, fighting splash bounds, and tackle markers.
 */
import { computeRigStrengths } from '../core/inventory';
import { clamp, lerp } from '../core/rng';
import {
  DEFAULT_PHOTO_DIMS,
  getWaterScreenBoundsAtX,
  type PhotoDimensions,
} from '../core/shoreline';
import type { GameCatalogs, GameState, RodRuntimeState, WaterbodyConfig } from '../core/types';
import { stepSlotVisualPose } from './castVisualState';
import { computeFloatPullOffsetX, computeFloatRenderOffsetY } from './floatMarkerPainter';
import { paintVerticalRR16Rod } from './rodBlankPainter';
import { WATER_TOP_RATIO, waterNormToScreen } from './sceneMath';
import {
  paintFeederBell,
  paintRodBankstick,
  paintTackleMarker,
  paintUserPins,
} from './tackleMarkerPainter';

export { paintUserPins };

const DEFAULT_ROD_ANCHORS = [
  { x: 0.27, bottomRatio: 1 },
  { x: 0.44, bottomRatio: 1 },
  { x: 0.61, bottomRatio: 1 },
] as const;

function drawSplashRings(ctx: CanvasRenderingContext2D, sx: number, sy: number, p: number): void {
  for (const offset of [0, 0.25]) {
    const k = clamp((p - offset) / (1 - offset), 0, 1);
    if (k <= 0 || k >= 1) continue;
    const r = 4 + k * 22;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(224, 242, 254, ${(1 - k) * 0.65})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

function drawFlyingTackle(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  x: number,
  y: number,
  isFeeder: boolean,
): void {
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.68)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.quadraticCurveTo((tipX + x) * 0.5, (tipY + y) * 0.5 + 4, x, y);
  ctx.stroke();

  if (isFeeder) {
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(x, y, 3.6, 5.2, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(x - 1, y - 3, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function computeRodTargetBendPx(
  rs: Pick<RodRuntimeState, 'phase' | 'rodLoadRatio'>,
  isFeeder: boolean,
  nowMs: number,
): number {
  if (rs.phase === 'fighting') return 18 + rs.rodLoadRatio * 74;
  if (rs.phase === 'strike') {
    return isFeeder
      ? 13.5 + Math.sin(nowMs * 0.009) * 2.0
      : 4.5 + Math.sin(nowMs * 0.006) * 1.0;
  }
  if (rs.phase === 'nibble') {
    return isFeeder
      ? 5.5 + Math.sin(nowMs * 0.0075) * 1.1
      : 0.6 + Math.sin(nowMs * 0.004) * 0.35;
  }
  return isFeeder && rs.phase === 'waiting' ? 4.5 : 0;
}

export function paintShorelineAndRods(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nowMs: number,
  state: GameState,
  catalogs: GameCatalogs,
  waterTopRatio = WATER_TOP_RATIO,
  waterbody?: WaterbodyConfig,
  photoDims: PhotoDimensions = DEFAULT_PHOTO_DIMS,
): void {
  const anchors = waterbody?.rodAnchors?.length ? waterbody.rodAnchors : DEFAULT_ROD_ANCHORS;
  const wbId = waterbody?.id ?? '';
  for (const idx of [0, 1, 2] as const) {
    const slot = state.rigSlots[idx];
    const rs = state.rodStates[idx];
    const isSelected = idx === state.activeSlotIndex;
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    if (!strengths) continue;

    const rodItem = state.inventory.find((i) => i.instanceId === slot.rodInstanceId);
    const isBamboo = Boolean(rodItem?.itemId.includes('bamboo'));
    const isFeeder = strengths.rigType === 'feeder';
    const anchor = anchors[idx] ?? DEFAULT_ROD_ANCHORS[idx]!;
    const baseX = w * anchor.x;
    const rodBaseY = h * clamp(anchor.bottomRatio ?? 1, 0.78, 1);
    const castPt = waterNormToScreen(rs.castX, rs.castY, w, h, waterTopRatio);
    const targetBend = computeRodTargetBendPx(rs, isFeeder, nowMs);
    const targetLeanX = rs.phase !== 'idle' ? Math.sign(castPt.sx - baseX) * 4 : -2;
    const pose = stepSlotVisualPose({
      slotIndex: idx,
      waterbodyId: wbId,
      rs,
      targetBendPx: targetBend,
      targetLeanX,
      nowMs,
    });

    if (rodBaseY < h - 2) paintRodBankstick(ctx, baseX, rodBaseY);
    const { tipX, tipY } = paintVerticalRR16Rod(
      ctx, baseX, rodBaseY, h, pose.bendPx, castPt, strengths.rigType, isBamboo, isSelected, rs.phase !== 'idle', rs.phase === 'strike', pose.leanX, strengths.rodAction,
    );
    if (isFeeder && strengths.biteAlarmDef && rs.phase !== 'idle' && rs.phase !== 'fighting') {
      paintFeederBell(ctx, tipX, tipY, rs, nowMs, strengths.biteAlarmDef);
    }

    if (pose.splashProgress !== null) {
      const sp = waterNormToScreen(pose.splashNorm.nx, pose.splashNorm.ny, w, h, waterTopRatio);
      drawSplashRings(ctx, sp.sx, sp.sy, pose.splashProgress);
    }

    if (pose.inRetrieveAnim) {
      const fromPt = waterNormToScreen(pose.retrieveOriginNorm.nx, pose.retrieveOriginNorm.ny, w, h, waterTopRatio);
      const eu = 1 - Math.pow(1 - pose.retrieveT, 2);
      const rx = lerp(fromPt.sx, tipX, eu);
      const ry = lerp(fromPt.sy, tipY, eu) - Math.sin(pose.retrieveT * Math.PI) * 18;
      drawFlyingTackle(ctx, tipX, tipY, rx, ry, isFeeder);
      continue;
    }

    if (rs.phase === 'idle') continue;

    if (pose.inCastFlight) {
      const t = pose.castFlightT;
      if (pose.hasRecastOrigin && t < 0.28) {
        const fromPt = waterNormToScreen(pose.recastOriginNorm.nx, pose.recastOriginNorm.ny, w, h, waterTopRatio);
        const u = t / 0.28;
        const eu = u * u;
        const fx = lerp(fromPt.sx, tipX, eu);
        const fy = lerp(fromPt.sy, tipY, eu) - Math.sin(u * Math.PI) * 20;
        drawFlyingTackle(ctx, tipX, tipY, fx, fy, isFeeder);
      } else {
        const launchStart = pose.hasRecastOrigin ? 0.28 : 0.16;
        const u = clamp((t - launchStart) / (1 - launchStart), 0, 1);
        const eu = 1 - Math.pow(1 - u, 3);
        const dist = Math.hypot(castPt.sx - tipX, castPt.sy - tipY);
        const arcLift = Math.sin(u * Math.PI) * clamp(dist * 0.24, 24, 72);
        const fx = lerp(tipX, castPt.sx, eu);
        const fy = lerp(tipY, castPt.sy, eu) - arcLift;
        drawFlyingTackle(ctx, tipX, tipY, fx, fy, isFeeder);
      }
      continue;
    }

    const fightDistNorm = rs.hooked
      ? clamp(rs.hooked.distanceMeters / Math.max(8, rs.hooked.initialDistanceMeters), 0.14, 1)
      : 1;
    const pullDx = isFeeder || strengths.rigType === 'spin' ? 0 : computeFloatPullOffsetX(rs);
    const bobX = rs.phase === 'fighting' ? lerp(baseX, castPt.sx, fightDistNorm) : castPt.sx + pullDx;
    let shoreEdgeY = h - 24;
    if (waterbody) {
      const bounds = getWaterScreenBoundsAtX(bobX, w, h, waterbody, photoDims, waterTopRatio);
      shoreEdgeY = Math.max(bounds.topY + 10, bounds.bottomY - 12);
    }
    const markerY = rs.phase === 'fighting' ? lerp(shoreEdgeY, castPt.sy, fightDistNorm) : castPt.sy;
    const lineEndY =
      rs.phase === 'fighting' || isFeeder || strengths.rigType === 'spin'
        ? markerY
        : Math.min(markerY + 1, markerY + computeFloatRenderOffsetY(rs, nowMs));

    const lineSag = rs.phase === 'fighting' ? 0 : isFeeder ? 5 : 18;
    ctx.strokeStyle =
      rs.phase === 'fighting' && rs.lineLoadRatio > 0.72
        ? 'rgba(248, 113, 113, 0.92)'
        : isFeeder
          ? 'rgba(241, 245, 249, 0.74)'
          : 'rgba(241, 245, 249, 0.62)';
    ctx.lineWidth = rs.phase === 'fighting' ? 1.5 : isFeeder ? 1.1 : 0.95;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.quadraticCurveTo((tipX + bobX) * 0.5, (tipY + lineEndY) * 0.5 + lineSag, bobX, lineEndY);
    ctx.stroke();

    const isOverDepth =
      strengths.rigType === 'float' &&
      rs.waterDepthAtCast > 0 &&
      slot.floatDepthMeters > rs.waterDepthAtCast + 0.1;

    paintTackleMarker(
      ctx,
      bobX,
      markerY,
      rs,
      strengths.rigType,
      isSelected,
      nowMs,
      strengths.floatDef,
      state.player.simHour,
      isOverDepth,
      pose.castLabelAlpha,
    );
  }
}
