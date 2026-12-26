/**
 * Headless execution context for modular and chained flow tests.
 * Uses MemoryStorageAdapter + LocalEconomyService + real GameController (zero DOM / network).
 */
import { GameController } from '../../app/gameController';
import { createInitialGameState } from '../../core/inventory';
import type { GameEvent, GameState, KeepnetFish } from '../../core/types';
import { loadGameData, type LoadedGameData } from '../../data/catalogs';
import { deserializeGameState, serializeGameState } from '../../storage';
import type { EconomyPort } from '../../session/economyPort';
import { buildPresetState, findLabPreset } from '../labPresets';
import { LocalEconomyService } from '../localEconomyService';
import { MemoryStorageAdapter } from '../memoryStorage';

export interface FlowContext {
  readonly ctrl: GameController;
  readonly economy: EconomyPort;
  readonly data: LoadedGameData;
  readonly storage: MemoryStorageAdapter;
  readonly events: GameEvent[];
  readonly catches: KeepnetFish[];
  simMs: number;
}

export interface CreateFlowContextOptions {
  readonly state?: GameState;
  readonly presetId?: string;
  readonly seed?: number;
  readonly data?: LoadedGameData;
}

export function createFlowContext(opts: CreateFlowContextOptions = {}): FlowContext {
  const data = opts.data ?? loadGameData();
  const seed = opts.seed ?? 20261223;
  let initialState: GameState;
  if (opts.state) {
    initialState = opts.state;
  } else if (opts.presetId) {
    const preset = findLabPreset(opts.presetId);
    if (!preset) throw new Error(`createFlowContext: unknown presetId "${opts.presetId}"`);
    initialState = buildPresetState(preset, data, opts.seed);
  } else {
    initialState = createInitialGameState(data.catalogs, data.waterbodies, seed);
  }

  const storage = new MemoryStorageAdapter(serializeGameState(initialState));
  const events: GameEvent[] = [];
  const catches: KeepnetFish[] = [];

  const economy = new LocalEconomyService({
    catalogs: data.catalogs,
    seed,
    saveLocalState: (st) => storage.save(serializeGameState(st)),
  });

  const ctrl = new GameController(data.catalogs, data.waterbodies, {
    storage,
    onEvents: (evs) => {
      for (const e of evs) events.push(e);
    },
    onCatch: (fish) => {
      catches.push(fish);
    },
  });

  return { ctrl, economy, data, storage, events, catches, simMs: 0 };
}

/** Convenience helper to verify full serialize/deserialize roundtrip without losing data. */
export function roundtripState(state: GameState): GameState {
  const restored = deserializeGameState(serializeGameState(state));
  if (!restored) throw new Error('deserializeGameState returned null');
  return restored;
}
