/**
 * Layout-independent (RU + EN) Russian Fishing 1.6 keyboard controller
 * + multi-source HoldInputState so mouse hover/clicks never cancel or stick G/H keys.
 */

export class HoldInputState {
  private readonly reelSources = new Set<string>();
  private readonly pullSources = new Set<string>();

  setReel(source: string, held: boolean): void {
    if (held) this.reelSources.add(source);
    else this.reelSources.delete(source);
  }

  setPull(source: string, held: boolean): void {
    if (held) this.pullSources.add(source);
    else this.pullSources.delete(source);
  }

  get reeling(): boolean {
    return this.reelSources.size > 0;
  }

  get pulling(): boolean {
    return this.pullSources.size > 0;
  }

  resetAll(): void {
    this.reelSources.clear();
    this.pullSources.clear();
  }
}

export interface KeyboardActions {
  readonly isModalOpen: () => boolean;
  readonly onUnlockAudio: () => void;
  readonly onCloseModal: () => void;
  readonly onConfirmCatchPopup: () => boolean;
  readonly onSelectSlot: (idx: 0 | 1 | 2) => void;
  readonly onStrike: () => void;
  readonly onReelHold: (held: boolean) => void;
  readonly onPullHold: (held: boolean) => void;
  readonly onResetHolds: () => void;
  readonly onRetrieve: () => void;
  readonly onAdjustDrag: (delta: number) => void;
  readonly onAdjustDepth: (delta: number) => void;
  readonly onOpenMap: () => void;
  readonly onOpenInventory: () => void;
  readonly onOpenKeepnet: () => void;
  readonly onThrowChum: () => void;
  readonly onOpenCamp: () => void;
  readonly onToggleDepthMap: () => void;
}

export function bindKeyboardShortcuts(actions: KeyboardActions): () => void {
  const onKeyDown = (e: KeyboardEvent): void => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    actions.onUnlockAudio();
    const code = e.code;

    if (code === 'Escape') {
      actions.onResetHolds();
      actions.onCloseModal();
      return;
    }

    // While a modal is open, only Space/Enter confirms Catch Popup; never fire fishing hotkeys underneath
    if (actions.isModalOpen()) {
      if ((code === 'Space' || code === 'Enter') && !e.repeat) {
        if (actions.onConfirmCatchPopup()) {
          e.preventDefault();
          actions.onResetHolds();
        }
      }
      return;
    }

    // Continuous hold keys (work identically in Russian & English layouts via e.code!)
    if (code === 'KeyG') {
      e.preventDefault();
      actions.onReelHold(true);
      return;
    }
    if (code === 'KeyH') {
      e.preventDefault();
      actions.onPullHold(true);
      return;
    }

    // Prevent key-repeat from double-triggering one-shot actions (e.g. Strike -> Cast)
    if (e.repeat) return;

    if (code === 'Space') {
      e.preventDefault();
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
      actions.onStrike();
    } else if (code === 'Digit1') actions.onSelectSlot(0);
    else if (code === 'Digit2') actions.onSelectSlot(1);
    else if (code === 'Digit3') actions.onSelectSlot(2);
    else if (code === 'KeyX') actions.onRetrieve();
    else if (code === 'KeyQ' || code === 'Minus') actions.onAdjustDrag(-1);
    else if (code === 'KeyE' || code === 'Equal') actions.onAdjustDrag(1);
    else if (code === 'KeyR' || code === 'BracketRight') actions.onAdjustDepth(0.2);
    else if (code === 'KeyF' || code === 'BracketLeft') actions.onAdjustDepth(-0.2);
    else if (code === 'KeyM') actions.onOpenMap();
    else if (code === 'KeyI') actions.onOpenInventory();
    else if (code === 'KeyC') actions.onOpenKeepnet();
    else if (code === 'KeyB') actions.onThrowChum();
    else if (code === 'KeyT') actions.onOpenCamp();
    else if (code === 'KeyO') actions.onToggleDepthMap();
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'KeyG') actions.onReelHold(false);
    else if (e.code === 'KeyH') actions.onPullHold(false);
  };

  const onBlur = (): void => {
    actions.onResetHolds();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
