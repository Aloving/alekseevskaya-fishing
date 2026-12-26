/**
 * Modal lifecycle router supporting Map, Backpack, Keepnet/Trophies, Camp/Cabin, Shop,
 * Settings, Sandbox, and the RR 1.6 Catch/Trophy Popup.
 * Heavy & rarely-used modals (OSM 2.5D map, admin sandbox, shop, backpack, cabin, etc.)
 * are lazy-loaded via dynamic import() to keep the initial JS bundle compact.
 */
import type { GameController } from '../../app/gameController';
import type { KeepnetFish, SunkenJunkCatch } from '../../core/types';
import { findWorldNode } from '../../core/worldMap';
import type { AuthApiResult } from '../../session/authClient';
import type { EconomyPort } from '../../session/economyPort';
import type { SessionStatusSnapshot } from '../../session/sessionManager';
import type { UpdatesClient } from '../../session/updatesClient';
import { openCatchPopupModal } from '../catchPopupModal';
import { openJunkPopupModal } from '../junkPopupModal';
import { openSavePromptModal } from '../savePromptModal';
import type { SettingsState } from '../settingsModal';
import type { ShopTab } from '../shopModal';

export interface ModalRouterHooks {
  readonly economy: EconomyPort;
  readonly updates?: UpdatesClient;
  readonly getAuthToken?: () => string | null;
  readonly onSync: () => void;
  readonly onNavigateScreen: (mode: 'menu' | 'base' | 'fishing') => void;
  readonly onTravelToSpot?: (nodeId: string) => void;
  readonly getSettings: () => SettingsState;
  readonly onToggleFullscreen: () => boolean;
  readonly onToggleDepthOverlay: () => boolean;
  readonly getSessionSnapshot?: () => SessionStatusSnapshot;
  readonly onRenamePlayer?: (name: string) => Promise<{ ok: boolean; name: string; synced: boolean }>;
  readonly onRegister?: (username: string, password: string) => Promise<AuthApiResult>;
  readonly onLogin?: (username: string, password: string) => Promise<AuthApiResult>;
  readonly onLogout?: () => Promise<void>;
  readonly onDeclineSavePrompt?: () => void;
  readonly onReleaseFish?: (fish: KeepnetFish) => void;
  readonly onForceSync?: () => Promise<boolean>;
  readonly apiBaseUrl?: string;
}

export class ModalRouter {
  private activeCleanup: (() => void) | null = null;
  private isCatchModal = false;
  private pendingOpen = false;
  private openSeq = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly controller: GameController,
    private readonly hooks: ModalRouterHooks,
  ) {}

  isOpen(): boolean { return this.activeCleanup !== null || this.pendingOpen; }
  confirmCatchPopup(): boolean {
    if (!this.isCatchModal || !this.activeCleanup) return false;
    this.close();
    return true;
  }
  close(): void {
    this.openSeq++;
    this.pendingOpen = false;
    this.activeCleanup?.();
    this.activeCleanup = null;
    this.isCatchModal = false;
    this.hooks.onSync();
  }

  private openLazy<M>(loader: () => Promise<M>, mount: (mod: M) => () => void): void {
    this.close();
    const seq = ++this.openSeq;
    this.pendingOpen = true;
    void loader()
      .then((mod) => {
        if (seq !== this.openSeq) return;
        this.pendingOpen = false;
        this.activeCleanup = mount(mod);
      })
      .catch((err) => {
        if (seq !== this.openSeq) return;
        this.pendingOpen = false;
        console.error('[modalRouter] failed to load modal chunk:', err);
      });
  }

  openMap(): void {
    this.openLazy(() => import('../worldMapView'), ({ openWorldMapModal }) => openWorldMapModal({
      root: this.root, state: this.controller.state, catalogs: this.controller.catalogs,
      onClose: () => { this.activeCleanup = null; },
      onBackToMenu: () => { this.activeCleanup = null; this.hooks.onNavigateScreen('menu'); },
      onTravel: (nodeId) => {
        const node = findWorldNode(this.controller.catalogs.region, nodeId);
        if (!node || node.locked) return;
        this.activeCleanup = null;
        if (node.type === 'cabin' || node.type === 'shop') {
          this.controller.travel(nodeId); this.hooks.onNavigateScreen('base');
          if (node.type === 'shop') this.openShop();
          this.hooks.onSync();
        } else if (this.hooks.onTravelToSpot) {
          this.hooks.onTravelToSpot(nodeId);
        } else {
          this.controller.travel(nodeId); this.hooks.onNavigateScreen('fishing'); this.hooks.onSync();
        }
      },
    }));
  }

  openInventory(opts?: { readonly focusGroundbait?: boolean }): void {
    this.openLazy(() => import('../inventoryView'), ({ openInventoryModal }) => openInventoryModal({
      root: this.root, state: this.controller.state, catalogs: this.controller.catalogs,
      focusGroundbait: opts?.focusGroundbait,
      onOpenTackleTune: () => this.openTackleTune(), onOpenShopFood: () => this.openShop('food'),
      onOpenShopGroundbait: () => this.openShop('groundbaits'),
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openProvisions(): void {
    this.openLazy(() => import('../provisionsModal'), ({ openProvisionsModal }) => openProvisionsModal({
      root: this.root, state: this.controller.state, catalogs: this.controller.catalogs,
      onOpenShopFood: () => this.openShop('food'), onOpenBackpack: () => this.openInventory(),
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openTackleTune(): void {
    this.openLazy(() => import('../tackleTuneModal'), ({ openTackleTuneModal }) => openTackleTuneModal({
      root: this.root, state: this.controller.state, catalogs: this.controller.catalogs,
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openKeepnet(): void {
    this.openLazy(() => import('../keepnetModal'), ({ openKeepnetModal }) => openKeepnetModal({
      root: this.root, state: this.controller.state, catalogs: this.controller.catalogs, economy: this.hooks.economy,
      onReleaseFish: this.hooks.onReleaseFish, onOpenLeaderboard: () => this.openLeaderboard(),
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openCamp(): void {
    this.openLazy(() => import('../campingCabinModal'), ({ openCampingCabinModal }) => openCampingCabinModal({
      root: this.root, state: this.controller.state, catalogs: this.controller.catalogs, economy: this.hooks.economy,
      updatesSnapshot: this.hooks.updates?.getSnapshot(),
      onOpenUpdates: this.hooks.updates ? () => this.openUpdates() : undefined,
      onOpenShopFood: () => this.openShop('food'),
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openUpdates(): void {
    if (!this.hooks.updates) return;
    const client = this.hooks.updates;
    this.openLazy(() => import('../updatesModal'), ({ openUpdatesBoardModal }) => openUpdatesBoardModal({
      root: this.root, client, isAdmin: Boolean(this.hooks.getSessionSnapshot?.().isAdmin),
      getAuthToken: this.hooks.getAuthToken,
      onClose: () => { this.activeCleanup = null; this.hooks.onSync(); },
    }));
  }

  openShop(initialTab?: ShopTab): void {
    this.openLazy(() => import('../shopModal'), ({ openShopModal }) => openShopModal({
      root: this.root, state: this.controller.state, catalogs: this.controller.catalogs,
      economy: this.hooks.economy, initialTab,
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openSandbox(): void {
    if (!this.hooks.getSessionSnapshot?.().isAdmin) return;
    this.openLazy(() => import('../../tools/sandbox/sandboxView'), ({ openSandboxModal }) => openSandboxModal({
      root: this.root, state: this.controller.state, catalogs: this.controller.catalogs,
      onApplyWaterbody: (cfg) => this.controller.invalidateWaterbody(cfg.id),
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openSettings(): void {
    this.openLazy(() => import('../settingsModal'), ({ openSettingsModal }) => openSettingsModal({
      root: this.root, state: this.controller.state, settings: this.hooks.getSettings(),
      onToggleFullscreen: this.hooks.onToggleFullscreen,
      onToggleMute: () => { this.controller.sound.unlock(); return this.controller.sound.toggleMute(); },
      onTestBell: () => {
        this.controller.sound.unlock(); this.controller.sound.playFeederBell('strike');
        return this.controller.sound.hasCustomBellAudio();
      },
      onToggleDepthOverlay: this.hooks.onToggleDepthOverlay,
      onOpenSandbox: this.hooks.getSessionSnapshot?.().isAdmin ? () => this.openSandbox() : undefined,
      onSaveNow: async () => { if (this.hooks.onForceSync) return this.hooks.onForceSync(); this.controller.persist(true); return false; },
      getSession: this.hooks.getSessionSnapshot, onRenamePlayer: this.hooks.onRenamePlayer,
      onBackToMenu: () => { this.activeCleanup = null; this.hooks.onNavigateScreen('menu'); },
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openPlayerMenu(reasonBanner?: string): void {
    if (!this.hooks.getSessionSnapshot || !this.hooks.onRegister || !this.hooks.onLogin || !this.hooks.onLogout) {
      this.openSettings(); return;
    }
    const { getSessionSnapshot, onRegister, onLogin, onLogout, onRenamePlayer, onForceSync } = this.hooks;
    this.openLazy(() => import('../playerMenuModal'), ({ openPlayerMenuModal }) => openPlayerMenuModal({
      root: this.root, state: this.controller.state, getSession: getSessionSnapshot, reasonBanner,
      onRenameGuest: onRenamePlayer ?? (async (n) => ({ ok: Boolean(n.trim()), name: n.trim(), synced: false })),
      onRegister, onLogin, onLogout, onForceSync: onForceSync ?? (async () => false),
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openSavePrompt(): void {
    this.close();
    this.activeCleanup = openSavePromptModal({
      root: this.root, playerName: this.controller.state.player.name || 'Рыбак',
      simDay: this.controller.state.player.simDay, totalCaught: this.controller.state.player.totalCaughtCount,
      onRegisterClick: () => this.openPlayerMenu('✨ Зарегистрируйтесь (ник + пароль), чтобы сохранить прогресс в облаке и открыть чат.'),
      onDeclineLocal: () => this.hooks.onDeclineSavePrompt?.(), onClose: () => { this.activeCleanup = null; },
    });
  }

  openLeaderboard(): void {
    this.openLazy(() => import('../leaderboardModal'), ({ openLeaderboardModal }) => openLeaderboardModal({
      root: this.root, catalogs: this.controller.catalogs, apiBaseUrl: this.hooks.apiBaseUrl,
      onClose: () => { this.activeCleanup = null; },
    }));
  }

  openCatchPopup(fish: KeepnetFish, recoveredGear: readonly string[]): void {
    this.close(); this.isCatchModal = true;
    this.activeCleanup = openCatchPopupModal({
      root: this.root, fish, recoveredGear, state: this.controller.state, catalogs: this.controller.catalogs, economy: this.hooks.economy,
      onChange: () => { this.controller.persist(); this.hooks.onSync(); },
      onClose: () => { this.activeCleanup = null; this.isCatchModal = false; this.hooks.onSync(); },
    });
  }

  openJunkPopup(junk: SunkenJunkCatch): void {
    this.close(); this.isCatchModal = true;
    this.activeCleanup = openJunkPopupModal({
      root: this.root, junk, totalCleaned: this.controller.state.player.junkCleanedCount ?? 1,
      onClose: () => { this.activeCleanup = null; this.isCatchModal = false; this.hooks.onSync(); },
    });
  }
}
