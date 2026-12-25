/**
 * Application Facade / Controller (Single Responsibility + Dependency Inversion).
 * Manages GameState, SoundManager, StorageAdapter, baked bathymetry cache, and gameplay commands.
 * Zero DOM dependencies!
 */
import { SoundManager } from '../audio/soundManager';
import { bakeBathymetry, sampleBathymetry } from '../core/bathymetry';
import { syncWaterbodyCatalogConfigs } from '../core/ecosystemSync';
import {
  computeRigStrengths,
  createInitialGameState,
  getSelectedGroundbait,
  pruneExpiredInventory,
  setSlotDepth,
  setSlotDrag,
} from '../core/inventory';
import { createRng, type RngFn } from '../core/rng';
import {
  attemptSnagAction,
  castRig,
  dragRetrieveStep,
  getActiveWaterbodyId,
  retrieveToIdle,
  stepFishingTick,
  strikeRig,
  throwSelectedGroundbait,
  type ThrowSelectedChumResult,
} from '../core/simulation';
import type {
  BakedBathymetry,
  GameCatalogs,
  GameEvent,
  GameState,
  KeepnetFish,
  PreparedGroundbait,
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
  private readonly waterbodies: readonly WaterbodyConfig[];
  private readonly hasExternalWeather: boolean;
  private readonly onCatchCallback?: (fish: KeepnetFish, recoveredGear: readonly string[]) => void;
  private readonly onPersistCallback?: (state: GameState, immediate?: boolean) => void;
  private readonly onEventsCallback?: (events: readonly GameEvent[], waterbodyId: string | null) => void;

  constructor(
    readonly catalogs: GameCatalogs,
    waterbodies: readonly WaterbodyConfig[],
    opts?: {
      initialNodeId?: string;
      storage?: StorageAdapter;
      externalWeather?: ExternalWeatherSync;
      onCatch?: (fish: KeepnetFish, recoveredGear: readonly string[]) => void;
      onPersist?: (state: GameState, immediate?: boolean) => void;
      onEvents?: (events: readonly GameEvent[], waterbodyId: string | null) => void;
    },
  ) {
    this.storage = opts?.storage ?? new LocalStorageAdapter();
    this.waterbodies = waterbodies;
    this.hasExternalWeather = Boolean(opts?.externalWeather);
    this.onCatchCallback = opts?.onCatch;
    this.onPersistCallback = opts?.onPersist;
    this.onEventsCallback = opts?.onEvents;

    const savedRaw = this.storage.load();
    const loaded = savedRaw ? deserializeGameState(savedRaw) : null;
    this.state =
      loaded ??
      createInitialGameState(catalogs, waterbodies, 20261223, opts?.initialNodeId ?? 'spot_chiganak');

    this.applyWaterbodyMetadata();

    const requestedNode = opts?.initialNodeId ? findWorldNode(catalogs.region, opts.initialNodeId) : null;
    if (requestedNode && !requestedNode.locked) {
      this.state.player.currentNodeId = requestedNode.id;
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

  private applyWaterbodyMetadata(): void {
    syncWaterbodyCatalogConfigs(this.state, this.waterbodies, this.catalogs);
  }

  hydrateState(restored: GameState): void {
    Object.assign(this.state, restored);
    this.applyWaterbodyMetadata();
    this.bakedCache.clear();
  }

  getActiveWaterbodyId(): string | null { return getActiveWaterbodyId(this.state, this.catalogs); }
  persist(immediate = false): void { this.storage.save(serializeGameState(this.state)); this.onPersistCallback?.(this.state, immediate); }

  private playEventsAudio(events: readonly GameEvent[]): void {
    let caughtFish: KeepnetFish | null = null;
    let recovered: readonly string[] = [];
    for (const ev of events) {
      if (ev.kind === 'plop') this.sound.playPlop();
      else if (ev.kind === 'nibble' && ev.rigType === 'feeder' && ev.alarmStyle) {
        if (ev.alarmStyle === 'electronic') this.sound.playElectronicAlarm('nibble');
        else this.sound.playFeederBell('nibble');
      } else if (ev.kind === 'bell_ring') {
        if (ev.alarmStyle === 'electronic') this.sound.playElectronicAlarm('followUp');
        else this.sound.playFeederBell('followUp');
      } else if (ev.kind === 'bite_strike') {
        if (ev.rigType === 'feeder') {
          if (ev.alarmStyle === 'electronic') this.sound.playElectronicAlarm('strike');
          else if (ev.alarmStyle) this.sound.playFeederBell('strike');
        } else this.sound.playFloatBite();
      } else if (ev.kind === 'caught' || ev.kind === 'trophy') {
        this.sound.playCatch(ev.kind === 'trophy');
        if (ev.fish) caughtFish = ev.fish;
      } else if (ev.kind === 'junk_caught') {
        this.sound.playPlop();
      } else if (ev.kind === 'gear_recovered' && ev.recoveredGear) recovered = ev.recoveredGear;
      else if (ev.kind === 'line_break' || ev.kind === 'rod_break' || ev.kind === 'bite_off') this.sound.playSnap();
    }
    if (caughtFish) this.onCatchCallback?.(caughtFish, recovered);
    if (events.length > 0) this.onEventsCallback?.(events, this.getActiveWaterbodyId());
  }

  cycleActiveBait(): void {
    pruneExpiredInventory(this.state, this.catalogs.shop);
    const slot = this.state.rigSlots[this.state.activeSlotIndex];
    const uniqueBaits = Array.from(
      new Set(
        this.state.inventory
          .filter((i) => i.category === 'bait' && i.storedIn === 'backpack' && i.quantity > 0)
          .map((i) => i.itemId),
      ),
    );
    if (uniqueBaits.length === 0) return;
    const curIdx = slot.baitItemId ? uniqueBaits.indexOf(slot.baitItemId) : -1;
    slot.baitItemId = uniqueBaits[(curIdx + 1) % uniqueBaits.length] ?? null;
    this.persist();
  }

  selectSlot(idx: 0 | 1 | 2): void { this.state.activeSlotIndex = idx; }
  adjustDepth(deltaMeters: number): void { setSlotDepth(this.state, this.state.activeSlotIndex, this.state.rigSlots[this.state.activeSlotIndex].floatDepthMeters + deltaMeters); }
  adjustDrag(deltaLevel: number): void { setSlotDrag(this.state, this.state.activeSlotIndex, this.state.rigSlots[this.state.activeSlotIndex].dragLevel + deltaLevel); }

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
    const idx = this.state.activeSlotIndex;
    const rs = this.state.rodStates[idx];
    if (rs.phase === 'fighting' && rs.hooked?.isJunk) {
      if (rs.lineLoadRatio >= 0.55) { this.state.eventFeed.unshift(`[Слот ${idx + 1}] Ослабьте тягу, чтобы отцепить донный мусор!`); return; }
      retrieveToIdle(this.state, idx);
      this.state.eventFeed.unshift(`[Слот ${idx + 1}] Вы отпустили донный мусор и сохранили снасть.`);
      this.persist();
      return;
    }
    retrieveToIdle(this.state, idx);
  }
  getSelectedGroundbait(): PreparedGroundbait | null { return getSelectedGroundbait(this.state); }

  throwChumAt(nx: number, ny: number): ThrowSelectedChumResult {
    this.sound.unlock();
    const wbId = this.getActiveWaterbodyId();
    if (!wbId) {
      const message = 'Прикормку можно бросать только на водоёме.';
      this.state.eventFeed.unshift(message);
      return { ok: false, reason: 'NO_WATERBODY', message };
    }
    const res = throwSelectedGroundbait(this.state, nx, ny, wbId);
    if (res.ok) {
      this.sound.playPlop();
      this.persist();
    }
    return res;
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
    this.playEventsAudio(stepFishingTick(this.state, controls, dtSec, baked, this.catalogs, this.rng, { externalWeather: this.hasExternalWeather }));
    const activeRs = this.state.rodStates[this.state.activeSlotIndex];
    if (activeRs.phase === 'fighting' && activeRs.lineLoadRatio > 0.25) {
      const st = computeRigStrengths(this.state.rigSlots[this.state.activeSlotIndex], this.state.inventory, this.catalogs.shop);
      this.sound.playDragClick(activeRs.lineLoadRatio, nowMs, st?.dragSmoothness ?? 0.78);
    }
  }
}
