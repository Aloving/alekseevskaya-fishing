/**
 * Read-only & safe UI automation facade exposed on FishingHandle.ui.
 * Economy/catch cheat backdoors (grantMoney, simulateCatch, mutable state on window.__afApp)
 * are intentionally excluded to prevent browser console tampering.
 */
import type { GameController } from './gameController';
import type { MultiplayerWiringHandle } from './mountMultiplayerWiring';
import type { SessionManager, SessionStatusSnapshot } from '../session/sessionManager';
import type { ModalRouter } from '../ui/hud/modalRouter';
import type { ShopTab } from '../ui/shopModal';

export type ScreenName = 'menu' | 'base' | 'fishing';

export interface GameUiFacade {
  readonly openScreen: (mode: ScreenName) => void;
  readonly openModal: (
    name: 'map' | 'inventory' | 'provisions' | 'tackle' | 'keepnet' | 'camp' | 'shop' | 'sandbox' | 'settings' | 'player' | 'leaderboard' | 'updates',
    arg?: string,
  ) => void;
  readonly closeModal: () => void;
  readonly getSession: () => SessionStatusSnapshot;
  readonly selectSlot: (idx: 0 | 1 | 2) => void;
  readonly castAt: (nx: number, ny: number) => void;
  readonly setDepth: (meters: number) => void;
  readonly setDrag: (level: number) => void;
  readonly throwChumAt: (nx: number, ny: number) => unknown;
  readonly addPinAt: (nx: number, ny: number) => void;
  readonly toggleDepthOverlay: (force?: boolean) => boolean;
}

export function createGameUiFacade(params: {
  readonly ctrl: GameController;
  readonly session: SessionManager;
  readonly modals: ModalRouter;
  readonly mp: MultiplayerWiringHandle;
  readonly setScreen: (next: ScreenName) => void;
  readonly syncUi: () => void;
  readonly getDepthOverlay: () => boolean;
  readonly setDepthOverlay: (on: boolean) => void;
}): GameUiFacade {
  const { ctrl, session, modals, setScreen, syncUi, getDepthOverlay, setDepthOverlay } = params;

  return {
    openScreen: (mode) => setScreen(mode),
    openModal: (name, arg) => {
      switch (name) {
        case 'map': modals.openMap(); break;
        case 'inventory': modals.openInventory({ focusGroundbait: arg === 'groundbait' }); break;
        case 'provisions': modals.openProvisions(); break;
        case 'tackle': modals.openTackleTune(); break;
        case 'keepnet': modals.openKeepnet(); break;
        case 'camp': modals.openCamp(); break;
        case 'shop': modals.openShop(arg as ShopTab | undefined); break;
        case 'sandbox': modals.openSandbox(); break;
        case 'settings': modals.openSettings(); break;
        case 'player': modals.openPlayerMenu(arg); break;
        case 'leaderboard': modals.openLeaderboard(); break;
        case 'updates': modals.openUpdates(); break;
      }
    },
    closeModal: () => modals.close(),
    getSession: () => session.getSnapshot(ctrl.state),
    selectSlot: (idx) => { ctrl.selectSlot(idx); syncUi(); },
    castAt: (nx, ny) => { ctrl.castAt(nx, ny); syncUi(); },
    setDepth: (meters) => { ctrl.adjustDepth(meters - ctrl.state.rigSlots[ctrl.state.activeSlotIndex].floatDepthMeters); syncUi(); },
    setDrag: (level) => { ctrl.adjustDrag(level - ctrl.state.rigSlots[ctrl.state.activeSlotIndex].dragLevel); syncUi(); },
    throwChumAt: (nx, ny) => { const r = ctrl.throwChumAt(nx, ny); syncUi(); return r; },
    addPinAt: (nx, ny) => { ctrl.addPinAt(nx, ny); syncUi(); },
    toggleDepthOverlay: (force) => {
      const next = typeof force === 'boolean' ? force : !getDepthOverlay();
      setDepthOverlay(next);
      syncUi();
      return next;
    },
  };
}
