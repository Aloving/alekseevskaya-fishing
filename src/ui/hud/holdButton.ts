/**
 * Press-and-hold behaviour for a button (pointer capture, multi-touch safe).
 * Calls onHold(true) on press and onHold(false) on release / cancel / lost capture.
 */
export function bindHoldButton(btn: HTMLButtonElement, onHold: (held: boolean) => void): void {
  btn.classList.add('af-hold-btn');
  let activePointerId: number | null = null;
  const release = (e?: PointerEvent): void => {
    if (activePointerId === null) return;
    if (e && e.pointerId !== activePointerId) return;
    const pid = activePointerId;
    activePointerId = null;
    if (btn.hasPointerCapture?.(pid)) {
      try { btn.releasePointerCapture(pid); } catch { /* ignore */ }
    }
    onHold(false);
  };
  btn.oncontextmenu = (e) => e.preventDefault();
  btn.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    activePointerId = e.pointerId;
    try { btn.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    btn.blur();
    onHold(true);
  };
  btn.onpointerup = release;
  btn.onpointercancel = release;
  btn.onlostpointercapture = release;
}
