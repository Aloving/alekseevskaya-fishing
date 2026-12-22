/**
 * Deterministic PRNG (Mulberry32). Pure — never touches Math.random or Date.now.
 */
export type RngFn = () => number;

export function createRng(seed: number): RngFn {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function rngRange(rng: RngFn, min: number, max: number): number {
  return min + rng() * (max - min);
}

export function rngWeightedPick<T>(
  rng: RngFn,
  items: readonly { item: T; weight: number }[],
): T | null {
  let total = 0;
  for (const entry of items) {
    if (entry.weight > 0) total += entry.weight;
  }
  if (total <= 0) return null;
  let roll = rng() * total;
  for (const entry of items) {
    if (entry.weight <= 0) continue;
    roll -= entry.weight;
    if (roll <= 0) return entry.item;
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const entry = items[i];
    if (entry && entry.weight > 0) return entry.item;
  }
  return null;
}

export function makeId(prefix: string, seq: number): string {
  return `${prefix}_${seq}`;
}
