/**
 * Modal lifecycle router supporting Map, Backpack, Keepnet/Trophies, Camp/Cabin, Shop,
 * Settings, Sandbox, and the RR 1.6 Catch/Trophy Popup.
 */
import type { GameController } from '../../app/gameController';
import type { KeepnetFish } from '../../core/types';
import { findWorldNode } from '../../core/worldMap';
import type { SessionStatusSnapshot } from '../../session/sessionManager';
import { openSandboxModal } from '../../tools/sandbox/sandboxView';
import { openCampingCabinModal } from '../campingCabinModal';
import { openCatchPopupModal } from '../catchPopupModal';
import { openInventoryModal } from '../inventoryView';
import { openKeepnetModal } from '../keepnetModal';
import { openProvisionsModal } from '../provisionsModal';
import { openSettingsModal, type SettingsState } from '../settingsModal';
import { openShopModal, type ShopTab } from '../shopModal';
import { openTackleTuneModal } from '../tackleTuneModal';
import { openWorldMapModal } from '../worldMapView';

export interface ModalRouterHooks {
  readonly onSync: () => void;
  readonly onNavigateScreen: (mode: 'menu' | 'base' | 'fishing') => void;
  readonly getSettings: () => SettingsState;
  readonly onToggleFullscreen: () => boolean;
  readonly onToggleDepthOverlay: () => boolean;
  readonly getSessionSnapshot?: () => SessionStatusSnapshot;
  readonly onRenamePlayer?: (name: string) => Promise<{ ok: boolean; name: string; synced: boolean }>;
  readonly onForceSync?: () => Promise<boolean>;
}

export class ModalRouter {
  private activeCleanup: (() => void) | null = null;
  private isCatchModal = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly controller: GameController,
    private readonly hooks: ModalRouterHooks,
  ) {}

  isOpen(): boolean {
    return this.activeCleanup !== null;
  }

  confirmCatchPopup(): boolean {
    if (!this.isCatchModal || !this.activeCleanup) return false;
    this.close();
    return true;
  }

  close(): void {
    this.activeCleanup?.();
    this.activeCleanup = null;
    this.isCatchModal = false;
    this.hooks.onSync();
  }

  openMap(): void {
    this.close();
    this.activeCleanup = openWorldMapModal({
      root: this.root,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      onClose: () => { this.activeCleanup = null; },
      onTravel: (nodeId) => {
        this.activeCleanup = null;
        this.controller.travel(nodeId);
        const node = findWorldNode(this.controller.catalogs.region, nodeId);
        if (node?.type === 'cabin') {
          this.hooks.onNavigateScreen('base');
        } else if (node?.type === 'shop') {
          this.hooks.onNavigateScreen('base');
          this.openShop();
        } else {
          this.hooks.onNavigateScreen('fishing');
        }
        this.hooks.onSync();
      },
    });
  }

  openInventory(opts?: { readonly focusGroundbait?: boolean }): void {
    this.close();
    this.activeCleanup = openInventoryModal({
      root: this.root,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      focusGroundbait: opts?.focusGroundbait,
      onOpenTackleTune: () => this.openTackleTune(),
      onOpenShopFood: () => this.openShop('food'),
      onOpenShopGroundbait: () => this.openShop('groundbaits'),
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    });
  }

  openProvisions(): void {
    this.close();
    this.activeCleanup = openProvisionsModal({
      root: this.root,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      onOpenShopFood: () => this.openShop('food'),
      onOpenBackpack: () => this.openInventory(),
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    });
  }

  openTackleTune(): void {
    this.close();
    this.activeCleanup = openTackleTuneModal({
      root: this.root,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    });
  }

  openKeepnet(): void {
    this.close();
    this.activeCleanup = openKeepnetModal({
      root: this.root,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    });
  }

  openCamp(): void {
    this.close();
    this.activeCleanup = openCampingCabinModal({
      root: this.root,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      onOpenShopFood: () => this.openShop('food'),
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    });
  }

  openShop(initialTab?: ShopTab): void {
    this.close();
    this.activeCleanup = openShopModal({
      root: this.root,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      initialTab,
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    });
  }

  openSandbox(): void {
    this.close();
    this.activeCleanup = openSandboxModal({
      root: this.root,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      onApplyWaterbody: (cfg) => this.controller.invalidateWaterbody(cfg.id),
      onClose: () => { this.activeCleanup = null; },
    });
  }

  openSettings(): void {
    this.close();
    this.activeCleanup = openSettingsModal({
      root: this.root,
      state: this.controller.state,
      settings: this.hooks.getSettings(),
      onToggleFullscreen: this.hooks.onToggleFullscreen,
      onToggleMute: () => { this.controller.sound.unlock(); return this.controller.sound.toggleMute(); },
      onTestBell: () => {
        this.controller.sound.unlock();
        this.controller.sound.playFeederBell('strike');
        return this.controller.sound.hasCustomBellAudio();
      },
      onToggleDepthOverlay: this.hooks.onToggleDepthOverlay,
      onOpenSandbox: () => this.openSandbox(),
      onSaveNow: async () => {
        if (this.hooks.onForceSync) return this.hooks.onForceSync();
        this.controller.persist(true);
        return false;
      },
      getSession: this.hooks.getSessionSnapshot,
      onRenamePlayer: this.hooks.onRenamePlayer,
      onBackToMenu: () => { this.activeCleanup = null; this.hooks.onNavigateScreen('menu'); },
      onClose: () => { this.activeCleanup = null; },
    });
  }

  openCatchPopup(fish: KeepnetFish, recoveredGear: readonly string[]): void {
    this.close();
    this.isCatchModal = true;
    this.activeCleanup = openCatchPopupModal({
      root: this.root,
      fish,
      recoveredGear,
      state: this.controller.state,
      catalogs: this.controller.catalogs,
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; this.isCatchModal = false; this.hooks.onSync(); },
    });
  }
}
