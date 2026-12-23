/**
 * Application Facade / Controller (Single Responsibility + Dependency Inversion).
 * Manages GameState, SoundManager, StorageAdapter, baked bathymetry cache, and gameplay commands.
 * Zero DOM dependencies!
 */
import { SoundManager } from '../audio/soundManager';
import { bakeBathymetry, sampleBathymetry } from '../core/bathymetry';
import { createInitialGameState, setSlotDepth, setSlotDrag } from '../core/inventory';
import { createRng, type RngFn } from '../core/rng';
import {
  attemptSnagAction,
  castRig,
  dragRetrieveStep,
  getActiveWaterbodyId,
  retrieveToIdle,
  stepFishingTick,
  strikeRig,
  throwGroundbait,
} from '../core/simulation';
import type {
  BakedBathymetry,
  GameCatalogs,
  GameEvent,
  GameState,
  StorageAdapter,
  WaterbodyConfig,
  WeatherCondition,
} from '../core/types';
import { findWorldNode, travelToNode } from '../core/worldMap';
import { deserializeGameState, LocalStorageAdapter, serializeGameState } from '../storage';

export interface ExternalWeatherSync {
  readonly condition: WeatherCondition;
  readonly pressureMmHg: number;
  readonly windSpeedMps: number;
  readonly airTempC: number;
}

export class GameController {
  readonly state: GameState;
  readonly sound = new SoundManager();
  private readonly storage: StorageAdapter;
  private readonly rng: RngFn;
  private readonly bakedCache = new Map<string, BakedBathymetry>();
  private readonly hasExternalWeather: boolean;

  constructor(
    readonly catalogs: GameCatalogs,
    waterbodies: readonly WaterbodyConfig[],
    opts?: {
      initialNodeId?: string;
      storage?: StorageAdapter;
      externalWeather?: ExternalWeatherSync;
    },
  ) {
    this.storage = opts?.storage ?? new LocalStorageAdapter();
    this.hasExternalWeather = Boolean(opts?.externalWeather);

    const savedRaw = this.storage.load();
    const loaded = savedRaw ? deserializeGameState(savedRaw) : null;
    this.state =
      loaded ??
      createInitialGameState(
        catalogs,
        waterbodies,
        20261223,
        opts?.initialNodeId ?? 'spot_buzuluk_bridge',
      );

    if (opts?.initialNodeId && findWorldNode(catalogs.region, opts.initialNodeId)) {
      this.state.player.currentNodeId = opts.initialNodeId;
    }

    if (opts?.externalWeather) {
      this.state.weather.condition = opts.externalWeather.condition;
      this.state.weather.pressureMmHg = opts.externalWeather.pressureMmHg;
      this.state.weather.windSpeedMps = opts.externalWeather.windSpeedMps;
      this.state.weather.airTempC = opts.externalWeather.airTempC;
    }

    this.rng = createRng(
      this.state.seed ^ (this.state.player.simDay * 7919) ^ (this.state.player.totalCaughtCount * 17),
    );
  }

  getBaked(wbId: string): BakedBathymetry | null {
    const cached = this.bakedCache.get(wbId);
    if (cached) return cached;
    const cfg = this.state.waterbodyConfigs[wbId];
    if (!cfg) return null;
    const baked = bakeBathymetry(cfg);
    this.bakedCache.set(wbId, baked);
    return baked;
  }

  invalidateWaterbody(wbId: string): void {
    this.bakedCache.delete(wbId);
    this.persist();
  }

  getActiveWaterbodyId(): string | null {
    return getActiveWaterbodyId(this.state, this.catalogs);
  }

  persist(): void {
    this.storage.save(serializeGameState(this.state));
  }

  private playEventsAudio(events: readonly GameEvent[]): void {
    for (const ev of events) {
      if (ev.kind === 'plop') this.sound.playPlop();
      else if (ev.kind === 'bite_strike') this.sound.playBell();
      else if (ev.kind === 'caught') this.sound.playCatch(false);
      else if (ev.kind === 'trophy') this.sound.playCatch(true);
      else if (ev.kind === 'line_break' || ev.kind === 'rod_break' || ev.kind === 'bite_off') {
        this.sound.playSnap();
      }
    }
  }

  selectSlot(idx: 0 | 1 | 2): void {
    this.state.activeSlotIndex = idx;
  }

  adjustDepth(deltaMeters: number): void {
    const idx = this.state.activeSlotIndex;
    setSlotDepth(this.state, idx, this.state.rigSlots[idx].floatDepthMeters + deltaMeters);
  }

  adjustDrag(deltaLevel: number): void {
    const idx = this.state.activeSlotIndex;
    setSlotDrag(this.state, idx, this.state.rigSlots[idx].dragLevel + deltaLevel);
  }

  castAt(nx: number, ny: number): void {
    this.sound.unlock();
    const wbId = this.getActiveWaterbodyId();
    const baked = wbId ? this.getBaked(wbId) : null;
    if (!baked) return;
    this.playEventsAudio(castRig(this.state, this.state.activeSlotIndex, nx, ny, baked, this.catalogs, this.rng));
    this.persist();
  }

  strike(): void {
    this.sound.unlock();
    const wbId = this.getActiveWaterbodyId();
    const baked = wbId ? this.getBaked(wbId) : null;
    if (!baked) return;
    this.playEventsAudio(strikeRig(this.state, this.state.activeSlotIndex, baked, this.catalogs, this.rng));
    this.persist();
  }

  dragStep(): void {
    this.sound.unlock();
    const wbId = this.getActiveWaterbodyId();
    const baked = wbId ? this.getBaked(wbId) : null;
    if (!baked) return;
    this.playEventsAudio(dragRetrieveStep(this.state, this.state.activeSlotIndex, baked, this.catalogs, this.rng));
    this.persist();
  }

  snagAction(action: 'retriever' | 'break'): void {
    this.sound.unlock();
    const wbId = this.getActiveWaterbodyId();
    const baked = wbId ? this.getBaked(wbId) : null;
    if (!baked) return;
    this.playEventsAudio(
      attemptSnagAction(this.state, this.state.activeSlotIndex, action, baked, this.catalogs, this.rng),
    );
    this.persist();
  }

  retrieveActive(): void {
    retrieveToIdle(this.state, this.state.activeSlotIndex);
  }

  throwChum(): void {
    this.sound.unlock();
    const wbId = this.getActiveWaterbodyId();
    if (!wbId) {
      this.state.eventFeed.unshift('Прикормку можно бросать только на водоёме.');
      return;
    }
    const gb = this.state.inventory.find(
      (i) => i.category === 'groundbait' && i.storedIn === 'backpack' && i.quantity > 0,
    );
    if (!gb) {
      this.state.eventFeed.unshift('Нет прикормки! Купите в магазине «У Михалыча».');
      return;
    }
    const rs = this.state.rodStates[this.state.activeSlotIndex];
    throwGroundbait(
      this.state,
      gb.itemId,
      rs.phase !== 'idle' ? rs.castX : 0.5,
      rs.phase !== 'idle' ? rs.castY : 0.52,
      wbId,
      this.catalogs,
    );
    this.sound.playPlop();
    this.persist();
  }

  addPinAt(nx: number, ny: number): void {
    const wbId = this.getActiveWaterbodyId();
    const baked = wbId ? this.getBaked(wbId) : null;
    if (!wbId || !baked) return;
    const sample = sampleBathymetry(baked, nx, ny);
    this.state.userPins.push({
      id: this.state.player.nextPinSeq++,
      waterbodyId: wbId,
      x: nx,
      y: ny,
      label: `${sample.depthMeters.toFixed(1)} м (${sample.substrate})`,
      note: sample.tactileLog,
    });
    this.persist();
  }

  travel(nodeId: string): void {
    if (nodeId === this.state.player.currentNodeId) return;
    travelToNode(this.state, nodeId, this.catalogs, this.rng);
    this.persist();
  }

  stepFrame(controls: { reeling: boolean; pulling: boolean }, dtSec: number, nowMs: number): void {
    const wbId = this.getActiveWaterbodyId();
    const baked = wbId ? this.getBaked(wbId) : null;
    const evs = stepFishingTick(this.state, controls, dtSec, baked, this.catalogs, this.rng, {
      externalWeather: this.hasExternalWeather,
    });
    this.playEventsAudio(evs);

    const activeRs = this.state.rodStates[this.state.activeSlotIndex];
    if (activeRs.phase === 'fighting' && activeRs.lineLoadRatio > 0.25) {
      this.sound.playDragClick(activeRs.lineLoadRatio, nowMs);
    }
  }
}
