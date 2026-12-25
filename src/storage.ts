/**
 * LocalStorage persistence adapter with base64 fog_of_depth_mask serialization.
 */
import { decodeFogMaskBase64, encodeFogMaskBase64 } from './core/bathymetry';
import type { GameState, StorageAdapter, WaterbodyEcosystem } from './core/types';

const DEFAULT_SAVE_KEY = 'alekseevskaya_fishing_save_v1';

interface SerializedEcosystem extends Omit<WaterbodyEcosystem, 'fogMask'> {
  fogMaskBase64: string;
}

interface SerializedGameState extends Omit<GameState, 'ecosystems'> {
  ecosystems: Record<string, SerializedEcosystem>;
}

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly key = DEFAULT_SAVE_KEY) {}

  load(): string | null {
    try {
      return window.localStorage.getItem(this.key);
    } catch {
      return null;
    }
  }

  save(serialized: string): void {
    try {
      window.localStorage.setItem(this.key, serialized);
    } catch {
      // Ignore quota errors gracefully
    }
  }

  clear(): void {
    try {
      window.localStorage.removeItem(this.key);
    } catch {
      // Ignore storage errors gracefully
    }
  }
}

export function serializeGameState(state: GameState): string {
  const ecosystems: Record<string, SerializedEcosystem> = {};
  for (const [id, eco] of Object.entries(state.ecosystems)) {
    const { fogMask, ...rest } = eco;
    ecosystems[id] = {
      ...rest,
      fogMaskBase64: encodeFogMaskBase64(fogMask),
    };
  }
  const payload: SerializedGameState = {
    ...state,
    ecosystems,
  };
  return JSON.stringify(payload);
}

export function deserializeGameState(raw: string): GameState | null {
  try {
    const parsed = JSON.parse(raw) as SerializedGameState;
    if (!parsed || parsed.version !== 1 || !parsed.player || !parsed.ecosystems) {
      return null;
    }
    const ecosystems: Record<string, WaterbodyEcosystem> = {};
    for (const [id, sEco] of Object.entries(parsed.ecosystems)) {
      const { fogMaskBase64, ...rest } = sEco;
      ecosystems[id] = {
        ...rest,
        fogMask: decodeFogMaskBase64(fogMaskBase64 ?? ''),
      };
    }
    const inventory = Array.isArray(parsed.inventory) ? parsed.inventory : [];
    let nextItemSeq = typeof parsed.player.nextItemSeq === 'number' ? parsed.player.nextItemSeq : 100;
    let migratedFloatId: string | null = null;
    if (!inventory.some((i) => i.category === 'float' && i.quantity > 0)) {
      migratedFloatId = `float_${nextItemSeq++}`;
      inventory.push({
        instanceId: migratedFloatId,
        itemId: 'float_quill',
        category: 'float',
        quantity: 1,
        durability: 1,
        storedIn: 'backpack',
      });
    }
    const rigSlots = parsed.rigSlots;
    if (migratedFloatId && rigSlots?.[0] && !rigSlots[0].floatInstanceId) {
      rigSlots[0].floatInstanceId = migratedFloatId;
    }
    return {
      ...parsed,
      inventory,
      player: {
        ...parsed.player,
        nextItemSeq,
        thirst: typeof parsed.player.thirst === 'number' ? parsed.player.thirst : 90,
      },
      preparedGroundbaits: Array.isArray(parsed.preparedGroundbaits) ? parsed.preparedGroundbaits : [],
      selectedGroundbaitId: typeof parsed.selectedGroundbaitId === 'string' ? parsed.selectedGroundbaitId : null,
      bountyProgress: parsed.bountyProgress && typeof parsed.bountyProgress === 'object' ? parsed.bountyProgress : {},
      ecosystems,
    };
  } catch {
    return null;
  }
}
