/**
 * Smooth 0..1 emphasis amounts for map markers (hover / selection).
 * Purely visual: marker geometry used for layout never depends on these values.
 */
export class MapHoverAnimator {
  private readonly amounts = new Map<string, number>();
  private lastNow = 0;

  /** Eases every node towards 1 if active, else 0. `speed` ≈ 1 / seconds-to-settle. */
  update(now: number, ids: readonly string[], activeIds: ReadonlySet<string>, speed = 12): ReadonlyMap<string, number> {
    const dt = this.lastNow === 0 ? 0 : Math.min(0.1, Math.max(0, (now - this.lastNow) / 1000));
    this.lastNow = now;
    const k = 1 - Math.exp(-dt * speed);
    for (const id of ids) {
      const target = activeIds.has(id) ? 1 : 0;
      const cur = this.amounts.get(id) ?? 0;
      const next = cur + (target - cur) * k;
      this.amounts.set(id, Math.abs(target - next) < 0.003 ? target : next);
    }
    return this.amounts;
  }
}
