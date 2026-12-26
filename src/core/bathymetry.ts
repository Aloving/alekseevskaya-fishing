/**
 * Vector-to-Grid bathymetry baker, 3D snag volume test, tactile sampler, and JSON roundtrip.
 */
import { GRID_H, GRID_W } from './fogOfDepth';
import { clamp } from './rng';
import { getCanonicalNearShoreNormY } from './shoreline';
import type {
  BakedBathymetry,
  BathymetrySample,
  Snag3D,
  SpeciesZone,
  SubstrateType,
  WaterbodyConfig,
} from './types';

export {
  FOG_BYTE_LENGTH,
  GRID_H,
  GRID_W,
  createFogMask,
  decodeFogMaskBase64,
  encodeFogMaskBase64,
  getFogRevealPercent,
  isFogRevealed,
  revealFogCircle,
  revealFogLine,
} from './fogOfDepth';

const SUBSTRATE_TO_CODE: Readonly<Record<SubstrateType, number>> = {
  sand: 0,
  silt: 1,
  shell: 2,
  pebble: 3,
};

const CODE_TO_SUBSTRATE: readonly SubstrateType[] = ['sand', 'silt', 'shell', 'pebble'];

function substrateCodeToName(code: number): SubstrateType {
  return CODE_TO_SUBSTRATE[code] ?? 'sand';
}

export function bakeBathymetry(config: WaterbodyConfig): BakedBathymetry {
  const size = GRID_W * GRID_H;
  const depthGrid = new Float32Array(size);
  const substrateGrid = new Uint8Array(size);
  const dropOffGrid = new Float32Array(size);
  const coverGrid = new Float32Array(size);
  const shoreDistGrid = new Float32Array(size);
  const defaultCode = SUBSTRATE_TO_CODE[config.defaultSubstrate];
  const shorePower = config.shoreDropPower ?? 0.88;

  const invGridW = 1 / (GRID_W - 1);
  const invGridH = 1 / (GRID_H - 1);
  const nearNyByCol = new Float32Array(GRID_W);
  for (let gx = 0; gx < GRID_W; gx++) {
    nearNyByCol[gx] = getCanonicalNearShoreNormY(gx * invGridW, config);
  }

  const featureCount = config.features.length;
  const featInvRx = new Float32Array(featureCount);
  const featInvRy = new Float32Array(featureCount);
  const featSubCode = new Uint8Array(featureCount);
  for (let i = 0; i < featureCount; i++) {
    const feat = config.features[i]!;
    featInvRx[i] = 1 / Math.max(0.01, feat.rx);
    featInvRy[i] = 1 / Math.max(0.01, feat.ry);
    featSubCode[i] = SUBSTRATE_TO_CODE[feat.substrate];
  }

  for (let gy = 0; gy < GRID_H; gy++) {
    const ny = gy * invGridH;
    const rowOffset = gy * GRID_W;
    for (let gx = 0; gx < GRID_W; gx++) {
      const nx = gx * invGridW;
      const idx = rowOffset + gx;

      const nearNy = nearNyByCol[gx]!;
      const shoreDist = clamp((nearNy - ny) / Math.max(0.15, nearNy), 0, 1);
      let depth = 0.55 + Math.pow(shoreDist, shorePower) * config.baseShoreSlopeMeters;
      let substrate = defaultCode;
      let cover = 0;

      for (let i = 0; i < featureCount; i++) {
        const feat = config.features[i]!;
        const dx = (nx - feat.x) * featInvRx[i]!;
        const dy = (ny - feat.y) * featInvRy[i]!;
        const dist2 = dx * dx + dy * dy;
        if (dist2 >= 1) continue;

        const t = 1 - Math.sqrt(dist2);
        const power = feat.edgeSharpness ?? 2.0;
        const smooth = power <= 2
          ? t * t * (3 - 2 * t)
          : Math.pow(clamp(t * 1.15, 0, 1), 1 / Math.max(1.2, power * 0.55));
        depth += feat.depthOffset * smooth;

        if (t > 0.28) substrate = featSubCode[i]!;
        if (feat.coverBonus > 0) {
          cover = Math.max(cover, feat.coverBonus * clamp(t * 1.4, 0, 1));
        }
      }

      depthGrid[idx] = Math.max(0.3, Math.round(depth * 100) / 100);
      substrateGrid[idx] = substrate;
      coverGrid[idx] = clamp(cover, 0, 1);
      shoreDistGrid[idx] = shoreDist;
    }
  }

  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const idx = gy * GRID_W + gx;
      const dLeft = depthGrid[gy * GRID_W + Math.max(0, gx - 1)] ?? 0;
      const dRight = depthGrid[gy * GRID_W + Math.min(GRID_W - 1, gx + 1)] ?? 0;
      const dUp = depthGrid[Math.max(0, gy - 1) * GRID_W + gx] ?? 0;
      const dDown = depthGrid[Math.min(GRID_H - 1, gy + 1) * GRID_W + gx] ?? 0;
      dropOffGrid[idx] = Math.hypot((dRight - dLeft) * 0.5, (dDown - dUp) * 0.5);
    }
  }

  return {
    waterbodyId: config.id,
    width: GRID_W,
    height: GRID_H,
    waterSpanMeters: config.waterSpanMeters ?? 34,
    depthGrid,
    substrateGrid,
    dropOffGrid,
    coverGrid,
    shoreDistGrid,
    features: config.features,
    snags: config.snags,
    speciesZones: config.speciesZones ?? [],
    nicheKeys: config.nicheKeys ?? [],
    distanceSizeProfile: config.distanceSizeProfile,
    currentStrength: config.currentStrength,
  };
}

function computeSpeciesZoneMultipliers(
  zones: readonly SpeciesZone[],
  nx: number,
  ny: number,
): Readonly<Record<string, number>> | undefined {
  if (zones.length === 0) return undefined;
  const out: Record<string, number> = {};
  for (const z of zones) {
    const dx = (nx - z.x) / Math.max(0.01, z.rx);
    const dy = (ny - z.y) / Math.max(0.01, z.ry);
    const dist = Math.hypot(dx, dy);
    const plateau = dist < 1 ? clamp((1 - dist) * (1 - dist) * (3 - 2 * (1 - dist)) * 1.45, 0, 1) : 0;
    for (const [spId, rawBoost] of Object.entries(z.speciesBoosts)) {
      if (out[spId] === undefined) out[spId] = 0.48;
      if (plateau > 0) {
        const mult = 1 + (rawBoost - 1) * plateau;
        out[spId] = Math.max(out[spId], mult);
      }
    }
  }
  return out;
}

export function isHookInsideSnag(
  hookDepthMeters: number,
  waterDepthMeters: number,
  snag: Snag3D,
): boolean {
  return hookDepthMeters >= waterDepthMeters - snag.heightAboveBottomMeters;
}

function buildTactileLog(
  substrate: SubstrateType,
  dropOff: number,
  nearSnag: Snag3D | null,
  inSnagRadius: boolean,
): string {
  if (nearSnag && inSnagRadius) return 'Чиркнуло по ветке коряги!';
  if (dropOff > 0.2) return 'Чувствуется резкая бровка.';
  switch (substrate) {
    case 'shell': return 'Груз звонко стучит по ракушечнику.';
    case 'pebble': return 'Груз катится по мелкой гальке и перекату.';
    case 'silt': return 'Груз мягко увяз в илу.';
    case 'sand': return 'Ровное песчаное дно.';
  }
}

export function sampleBathymetry(
  baked: BakedBathymetry,
  nx: number,
  ny: number,
): BathymetrySample {
  const cx = clamp(nx, 0, 1);
  const cy = clamp(ny, 0, 1);
  const fx = cx * (baked.width - 1);
  const fy = cy * (baked.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(baked.width - 1, x0 + 1);
  const y1 = Math.min(baked.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const d00 = baked.depthGrid[y0 * baked.width + x0] ?? 1.5;
  const d10 = baked.depthGrid[y0 * baked.width + x1] ?? d00;
  const d01 = baked.depthGrid[y1 * baked.width + x0] ?? d00;
  const d11 = baked.depthGrid[y1 * baked.width + x1] ?? d00;
  const depthMeters = Math.max(
    0.3,
    d00 + (d10 - d00) * tx + (d01 + (d11 - d01) * tx - (d00 + (d10 - d00) * tx)) * ty,
  );

  const nearIdx = Math.round(fy) * baked.width + Math.round(fx);
  const substrate = substrateCodeToName(baked.substrateGrid[nearIdx] ?? 0);
  const dropOff = baked.dropOffGrid[nearIdx] ?? 0;
  const coverBonus = baked.coverGrid[nearIdx] ?? 0;
  const shoreDistanceNorm = clamp(baked.shoreDistGrid[nearIdx] ?? (1 - cy), 0, 1);

  let nearSnag: Snag3D | null = null;
  let minDist = Number.POSITIVE_INFINITY;
  let inShelter = false;
  let shelterBonus = 0;

  for (const snag of baked.snags) {
    const dist = Math.hypot(cx - snag.x, cy - snag.y);
    if (dist < minDist) {
      minDist = dist;
      nearSnag = snag;
    }
    if (dist <= snag.shelterRadiusNorm) {
      inShelter = true;
      const prox = 1 - dist / Math.max(0.001, snag.shelterRadiusNorm);
      shelterBonus = Math.max(shelterBonus, 0.45 + 0.45 * prox);
    }
  }

  const zoneSpeciesMultipliers = computeSpeciesZoneMultipliers(baked.speciesZones, cx, cy);
  const activeNicheKeys = baked.nicheKeys?.filter((k) => {
    const dx = (cx - k.x) / Math.max(0.01, k.rx);
    const dy = (cy - k.y) / Math.max(0.01, k.ry);
    return Math.hypot(dx, dy) < 1;
  });

  return {
    x: cx,
    y: cy,
    depthMeters,
    shoreDistanceNorm,
    substrate,
    dropOff,
    coverBonus: clamp(Math.max(coverBonus, shelterBonus * 0.75), 0, 1),
    nearSnag,
    snagDistanceNorm: Number.isFinite(minDist) ? minDist : 99,
    inShelter,
    shelterBonus,
    zoneSpeciesMultipliers,
    activeNicheKeys: activeNicheKeys && activeNicheKeys.length > 0 ? activeNicheKeys : undefined,
    tactileLog: buildTactileLog(substrate, dropOff, nearSnag, nearSnag !== null && minDist <= nearSnag.radiusNorm),
  };
}

export function exportWaterbodyJson(config: WaterbodyConfig): string {
  return JSON.stringify(config, null, 2);
}

export function importWaterbodyJson(json: string): WaterbodyConfig {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Invalid waterbody JSON: expected object');
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj['id'] !== 'string' || typeof obj['name'] !== 'string') {
    throw new Error('Invalid waterbody JSON: missing id or name');
  }
  if (!Array.isArray(obj['features']) || !Array.isArray(obj['snags'])) {
    throw new Error('Invalid waterbody JSON: missing features or snags array');
  }
  return parsed as WaterbodyConfig;
}
