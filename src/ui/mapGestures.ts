/**
 * Pointer gestures for the world map canvas: drag to pan, pinch / wheel to zoom.
 * A short tap never counts as a drag, so node selection keeps working.
 */
import { type MapView, zoomAt } from '../map/mapView';

const DRAG_THRESHOLD_PX = 6;

export interface MapGestureHandle {
  /** True if the pointer sequence that just ended moved the map (suppresses the click). */
  wasDragged(): boolean;
  detach(): void;
}

export function attachMapGestures(
  el: HTMLElement,
  io: {
    getView: () => MapView;
    setView: (v: MapView) => void;
    size: () => { w: number; h: number };
  },
): MapGestureHandle {
  const pointers = new Map<number, { x: number; y: number }>();
  let dragged = false;
  let travel = 0;
  let pinchDist = 0;

  const local = (e: PointerEvent | WheelEvent): { x: number; y: number } => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: PointerEvent): void => {
    if (pointers.size === 0) {
      dragged = false;
      travel = 0;
    }
    pointers.set(e.pointerId, local(e));
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };

  const onMove = (e: PointerEvent): void => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = local(e);
    const { w, h } = io.size();
    const view = io.getView();
    if (pointers.size === 1) {
      travel += Math.hypot(cur.x - prev.x, cur.y - prev.y);
      if (travel > DRAG_THRESHOLD_PX) {
        dragged = true;
        if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
        io.setView(zoomAt({ ...view, panX: view.panX + cur.x - prev.x, panY: view.panY + cur.y - prev.y }, 1, w / 2, h / 2, w, h));
      }
    } else if (pointers.size === 2) {
      pointers.set(e.pointerId, cur);
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && dist > 0) {
        dragged = true;
        io.setView(zoomAt(view, dist / pinchDist, (a.x + b.x) / 2, (a.y + b.y) / 2, w, h));
      }
      pinchDist = dist;
      return;
    }
    pointers.set(e.pointerId, cur);
  };

  const onUp = (e: PointerEvent): void => {
    pointers.delete(e.pointerId);
    pinchDist = 0;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const p = local(e);
    const { w, h } = io.size();
    io.setView(zoomAt(io.getView(), Math.exp(-e.deltaY * 0.0015), p.x, p.y, w, h));
  };

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  return {
    wasDragged: () => dragged,
    detach: () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel);
    },
  };
}
