/**
 * Modal lifecycle router (Single Responsibility for opening/closing game modals).
 */
import type { GameController } from '../../app/gameController';
import { findWorldNode } from '../../core/worldMap';
import { openSandboxModal } from '../../tools/sandbox/sandboxView';
import { openCampingCabinModal } from '../campingCabinModal';
import { openInventoryModal } from '../inventoryView';
import { openKeepnetModal } from '../keepnetModal';
import { openShopModal } from '../shopModal';
import { openWorldMapModal } from '../worldMapView';

export class ModalRouter {
  private activeCleanup: (() => void) | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly controller: GameController,
    private readonly onSync: () => void,
  ) {}

  isOpen(): boolean {
    return this.activeCleanup !== null;
  }

  close(): void {
    this.activeCleanup?.();
    this.activeCleanup = null;
    this.onSync();
  }

  private openWith(cleanup: () => void): void {
    this.activeCleanup = cleanup;
  }

  openMap(): void {
    this.close();
    this.openWith(
      openWorldMapModal({
        root: this.root,
        state: this.controller.state,
        catalogs: this.controller.catalogs,
        onClose: () => { this.activeCleanup = null; },
        onTravel: (nodeId) => {
          this.activeCleanup = null;
          this.controller.travel(nodeId);
          this.onSync();
          const node = findWorldNode(this.controller.catalogs.region, nodeId);
          if (node?.type === 'shop') this.openShop();
          else if (node?.type === 'cabin') this.openCamp();
        },
      }),
    );
  }

  openInventory(): void {
    this.close();
    this.openWith(
      openInventoryModal({
        root: this.root,
        state: this.controller.state,
        catalogs: this.controller.catalogs,
        onChange: () => { this.controller.persist(); this.onSync(); },
        onClose: () => { this.activeCleanup = null; },
      }),
    );
  }

  openKeepnet(): void {
    this.close();
    this.openWith(
      openKeepnetModal({
        root: this.root,
        state: this.controller.state,
        catalogs: this.controller.catalogs,
        onChange: () => { this.controller.persist(); this.onSync(); },
        onClose: () => { this.activeCleanup = null; },
      }),
    );
  }

  openCamp(): void {
    this.close();
    this.openWith(
      openCampingCabinModal({
        root: this.root,
        state: this.controller.state,
        catalogs: this.controller.catalogs,
        onChange: () => { this.controller.persist(); this.onSync(); },
        onClose: () => { this.activeCleanup = null; },
      }),
    );
  }

  openShop(): void {
    this.close();
    this.openWith(
      openShopModal({
        root: this.root,
        state: this.controller.state,
        catalogs: this.controller.catalogs,
        onChange: () => { this.controller.persist(); this.onSync(); },
        onClose: () => { this.activeCleanup = null; },
      }),
    );
  }

  openSandbox(): void {
    this.close();
    this.openWith(
      openSandboxModal({
        root: this.root,
        state: this.controller.state,
        catalogs: this.controller.catalogs,
        onApplyWaterbody: (cfg) => this.controller.invalidateWaterbody(cfg.id),
        onClose: () => { this.activeCleanup = null; },
      }),
    );
  }
}
