/**
 * Russian Fishing 1.6 keyboard shortcut binder.
 */

export interface KeyboardActions {
  readonly onUnlockAudio: () => void;
  readonly onCloseModal: () => void;
  readonly onSelectSlot: (idx: 0 | 1 | 2) => void;
  readonly onStrike: () => void;
  readonly onReelHold: (held: boolean) => void;
  readonly onPullHold: (held: boolean) => void;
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
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    actions.onUnlockAudio();
    const k = e.key.toLowerCase();
    if (k === 'escape') actions.onCloseModal();
    else if (k === '1') actions.onSelectSlot(0);
    else if (k === '2') actions.onSelectSlot(1);
    else if (k === '3') actions.onSelectSlot(2);
    else if (k === ' ') { e.preventDefault(); actions.onStrike(); }
    else if (k === 'g') actions.onReelHold(true);
    else if (k === 'h') actions.onPullHold(true);
    else if (k === 'x') actions.onRetrieve();
    else if (k === 'q') actions.onAdjustDrag(-1);
    else if (k === 'e') actions.onAdjustDrag(1);
    else if (k === 'r') actions.onAdjustDepth(0.2);
    else if (k === 'f') actions.onAdjustDepth(-0.2);
    else if (k === 'm') actions.onOpenMap();
    else if (k === 'i') actions.onOpenInventory();
    else if (k === 'c') actions.onOpenKeepnet();
    else if (k === 'b') actions.onThrowChum();
    else if (k === 't') actions.onOpenCamp();
    else if (k === 'o') actions.onToggleDepthMap();
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (k === 'g') actions.onReelHold(false);
    else if (k === 'h') actions.onPullHold(false);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
