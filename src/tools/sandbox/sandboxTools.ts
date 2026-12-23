/**
 * Open-Closed Strategy map for Sandbox editor brush tools (pit, sandbar, reed, snag, spawn).
 */
import { createTrackedFish } from '../../core/ecosystem';
import type { RngFn } from '../../core/rng';
import type { GameCatalogs, WaterbodyConfig, WaterbodyEcosystem } from '../../core/types';

export type EditorTool = 'pit' | 'sandbar' | 'reed' | 'snag' | 'spawn' | 'inspect';

export const SANDBOX_TOOL_DEFS: readonly { id: EditorTool; label: string }[] = [
  { id: 'pit', label: 'Яма' },
  { id: 'sandbar', label: 'Коса' },
  { id: 'reed', label: 'Камыш' },
  { id: 'snag', label: 'Коряга' },
  { id: 'spawn', label: 'Рыба' },
  { id: 'inspect', label: 'Эхолот' },
];

export function applySandboxTool(params: {
  tool: EditorTool;
  nx: number;
  ny: number;
  config: WaterbodyConfig;
  eco: WaterbodyEcosystem;
  catalogs: GameCatalogs;
  speciesId: string;
  weightKg: number;
  nickname: string;
  rng: RngFn;
}): WaterbodyConfig {
  const { tool, nx, ny, config, eco, catalogs, speciesId, weightKg, nickname, rng } = params;
  const uid = eco.nextEntitySeq++;

  if (tool === 'pit') {
    return {
      ...config,
      features: [
        ...config.features,
        { id: `pit_${uid}`, type: 'pit', x: nx, y: ny, rx: 0.12, ry: 0.1, depthOffset: 2.2, edgeSharpness: 2.4, substrate: 'shell', coverBonus: 0.15 },
      ],
    };
  }
  if (tool === 'sandbar') {
    return {
      ...config,
      features: [
        ...config.features,
        { id: `sb_${uid}`, type: 'sandbar', x: nx, y: ny, rx: 0.14, ry: 0.1, depthOffset: -0.5, substrate: 'sand', coverBonus: 0 },
      ],
    };
  }
  if (tool === 'reed') {
    return {
      ...config,
      features: [
        ...config.features,
        { id: `rd_${uid}`, type: 'reed_belt', x: nx, y: ny, rx: 0.12, ry: 0.12, depthOffset: -0.5, substrate: 'silt', coverBonus: 0.85 },
      ],
    };
  }
  if (tool === 'snag') {
    return {
      ...config,
      snags: [
        ...config.snags,
        { id: `sn_${uid}`, x: nx, y: ny, radiusNorm: 0.055, heightAboveBottomMeters: 0.9, density: 0.78, shelterRadiusNorm: 0.095, trophyWeightBonus: 0.22 },
      ],
    };
  }
  if (tool === 'spawn') {
    const sp = catalogs.speciesMap[speciesId];
    if (sp) {
      eco.trackedFish.push(
        createTrackedFish({
          id: `tf_sb_${uid}`,
          waterbodyId: config.id,
          species: sp,
          weightKg: weightKg || 2.0,
          x: nx,
          y: ny,
          nickname: nickname || `${sp.name} (ручной)`,
          rng,
        }),
      );
    }
  }
  return config;
}
