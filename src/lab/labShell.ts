/**
 * 3-column dev-only Lab shell:
 *   Left sidebar (modules / presets / chains) | Center (real game mounted offline) | Right (super-inventory + probe + JSON IO)
 * Uses a dedicated localStorage key so it never overwrites a real player save.
 */
import type { FishingHandle } from '../app/embedTypes';
import { createInitialGameState } from '../core/inventory';
import type { GameState } from '../core/types';
import { loadGameData } from '../data/catalogs';
import { mountAlekseevskayaFishing } from '../embed';
import { deserializeGameState, LocalStorageAdapter, serializeGameState } from '../storage';
import {
  buildPresetState,
  findLabPreset,
  LocalEconomyService,
  teleport,
} from '../testkit';
import { EventTriggerPanel } from './eventTriggerPanel';
import { findLabModule, type LabModuleDef } from './labModules';
import { LabSidebar } from './labSidebar';
import { createLabStateIo } from './labStateIo';
import { LabStatusProbe } from './labStatusProbe';
import { SuperInventoryPanel } from './superInventoryPanel';

const LAB_SAVE_KEY = 'alekseevskaya_fishing_lab_v1';

export class LabShell {
  readonly element: HTMLElement;
  private readonly host: HTMLElement;
  private readonly sidebar: LabSidebar;
  private readonly probe: LabStatusProbe;
  private readonly storage = new LocalStorageAdapter(LAB_SAVE_KEY);
  private readonly data = loadGameData();
  private readonly economy: LocalEconomyService;
  private handle: FishingHandle | null = null;
  private activeModule: LabModuleDef = findLabModule('menu');
  private pendingModalTimer: number | null = null;

  constructor() {
    this.economy = new LocalEconomyService({
      catalogs: this.data.catalogs,
      saveLocalState: (st) => this.storage.save(serializeGameState(st)),
    });

    this.element = document.createElement('div');
    this.element.className = 'lab-root';

    this.host = document.createElement('main');
    this.host.className = 'lab-host';

    this.sidebar = new LabSidebar(this.data.catalogs, {
      onSelectModule: (mod) => this.launchModule(mod),
      onApplyPreset: (presetId) => this.applyPreset(presetId),
      onSelectSpot: () => {
        if (this.activeModule.useSelectedSpot) this.launchModule(this.activeModule);
      },
      onLaunchChainStep: (moduleId, label, hint) => {
        const mod = findLabModule(moduleId);
        this.launchModule(mod, `${label} — ${hint}`);
        this.probe.pushNote(`Цепочка: ${label}`);
      },
    });

    const right = document.createElement('aside');
    right.className = 'lab-right';

    this.probe = new LabStatusProbe(this.data.catalogs, () => this.handle?.getState() ?? null);
    const triggerPanel = new EventTriggerPanel(this.data.catalogs, {
      mutate: (fn) => this.mutateAndRefresh(fn),
    });
    const superPanel = new SuperInventoryPanel(this.data.catalogs, {
      mutate: (fn) => this.mutateAndRefresh(fn),
    });
    const ioCard = createLabStateIo({
      getState: () => this.handle?.getState() ?? null,
      onImport: (st) => {
        this.storage.save(serializeGameState(st));
        this.launchModule(this.activeModule, undefined, st);
      },
      onNote: (msg) => this.probe.pushNote(msg),
    });
    right.append(this.probe.element, triggerPanel.element, superPanel.element, ioCard);

    this.element.append(this.sidebar.element, this.host, right);

    const existing = this.storage.load();
    const initial = existing
      ? deserializeGameState(existing)
      : createInitialGameState(this.data.catalogs, this.data.waterbodies, 20261223);
    this.launchModule(this.activeModule, undefined, initial ?? undefined);
    this.probe.start();
  }

  private clearPendingModal(): void {
    if (this.pendingModalTimer !== null) {
      window.clearTimeout(this.pendingModalTimer);
      this.pendingModalTimer = null;
    }
  }

  private launchModule(mod: LabModuleDef, overrideHint?: string, stateOverride?: GameState): void {
    this.clearPendingModal();
    this.activeModule = mod;

    let state: GameState | null = stateOverride ?? null;
    if (this.handle) {
      if (!state) state = this.handle.getState();
      this.handle.destroy();
      this.handle = null;
    }
    if (!state) {
      const saved = this.storage.load();
      state =
        (saved ? deserializeGameState(saved) : null) ??
        createInitialGameState(this.data.catalogs, this.data.waterbodies, 20261223);
    }

    const targetNodeId = mod.nodeId ?? (mod.useSelectedSpot ? this.sidebar.getSelectedSpotId() : undefined);
    if (targetNodeId) teleport(state, this.data.catalogs, targetNodeId);
    mod.prepare?.(state);

    this.storage.save(serializeGameState(state));
    this.host.innerHTML = '';

    const handle = mountAlekseevskayaFishing(this.host, {
      offline: true,
      economy: this.economy,
      storage: this.storage,
      startScreen: mod.screen,
      initialNodeId: targetNodeId,
    });
    this.handle = handle;
    this.sidebar.setActiveModule(mod, overrideHint);
    this.probe.resetBaseline();

    if (mod.modal) {
      const modalName = mod.modal;
      const modalArg = mod.modalArg;
      const delayMs = mod.screen === 'fishing' ? 900 : 0;
      if (delayMs > 0) {
        this.pendingModalTimer = window.setTimeout(() => {
          this.pendingModalTimer = null;
          if (this.handle === handle) handle.ui.openModal(modalName, modalArg);
        }, delayMs);
      } else {
        handle.ui.openModal(modalName, modalArg);
      }
    }
  }

  private applyPreset(presetId: string): void {
    const preset = findLabPreset(presetId);
    if (!preset) return;
    const state = buildPresetState(preset, this.data);
    this.probe.pushNote(`Пресет: ${preset.name}`);
    this.launchModule(this.activeModule, undefined, state);
  }

  private mutateAndRefresh(fn: (state: GameState) => string | void): void {
    const handle = this.handle;
    if (!handle) return;
    const st = handle.getState();
    const note = fn(st);
    this.storage.save(serializeGameState(st));
    if (this.activeModule.modal) {
      handle.ui.openModal(this.activeModule.modal, this.activeModule.modalArg);
    } else {
      handle.ui.closeModal();
    }
    this.probe.refresh();
    if (note) this.probe.pushNote(note);
  }

  destroy(): void {
    this.clearPendingModal();
    this.probe.destroy();
    this.handle?.destroy();
    this.handle = null;
  }
}
