/**
 * Optimistic, low-concurrency background image preloader for slow networks (Tailscale/mobile).
 * Warms up fish species of the active waterbody, backpack baits, shop tabs, and key UI backdrops
 * without blocking or saturating the main game connection.
 */
import type { GameCatalogs, GameState } from '../core/types';
import { preloadBackdrop } from './backdropLoader';

const MAX_CONCURRENT = 2;
const loadedAssets = new Set<string>();
const queuedAssets = new Set<string>();
const highQueue: string[] = [];
const normalQueue: string[] = [];
let activeCount = 0;
let scheduled = false;

export function isAssetPreloaded(src: string | undefined): boolean {
  if (!src) return false;
  return loadedAssets.has(src);
}

export function markAssetPreloaded(src: string | undefined): void {
  if (src) loadedAssets.add(src);
}

function schedulePump(): void {
  if (scheduled || typeof Image === 'undefined') return;
  scheduled = true;
  const run = () => {
    scheduled = false;
    pumpQueue();
  };
  const ric = (globalThis as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void })
    .requestIdleCallback;
  if (typeof ric === 'function') {
    ric(run, { timeout: 600 });
  } else {
    setTimeout(run, 120);
  }
}

function pumpQueue(): void {
  if (typeof Image === 'undefined') return;
  while (activeCount < MAX_CONCURRENT) {
    const next = highQueue.shift() ?? normalQueue.shift();
    if (!next) return;
    if (loadedAssets.has(next)) {
      queuedAssets.delete(next);
      continue;
    }
    activeCount++;
    const img = new Image();
    const done = (ok: boolean) => {
      if (ok) loadedAssets.add(next);
      queuedAssets.delete(next);
      activeCount = Math.max(0, activeCount - 1);
      pumpQueue();
    };
    img.onload = () => {
      const dec = typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve();
      void dec.then(() => done(true));
    };
    img.onerror = () => done(false);
    img.src = next;
  }
}

export function enqueueAssetPreload(
  urls: readonly (string | undefined)[],
  opts?: { readonly priority?: 'high' | 'normal' },
): void {
  if (typeof Image === 'undefined') return;
  const target = opts?.priority === 'high' ? highQueue : normalQueue;
  let added = false;
  for (const raw of urls) {
    const src = raw?.trim();
    if (!src || loadedAssets.has(src) || queuedAssets.has(src)) continue;
    queuedAssets.add(src);
    target.push(src);
    added = true;
  }
  if (added) schedulePump();
}

export function preloadWaterbodyContext(params: {
  readonly state: GameState;
  readonly catalogs: GameCatalogs;
  readonly waterbodyId: string;
}): void {
  const { state, catalogs, waterbodyId } = params;
  const eco = state.ecosystems[waterbodyId];
  const baitMap = new Map(catalogs.shop.baits.map((b) => [b.id, b.image]));

  // 1. Equipped baits first (visible immediately on HUD), then other backpack baits
  const equippedBaits = state.rigSlots.map((s) => (s.baitItemId ? baitMap.get(s.baitItemId) : undefined));
  const bagBaits = state.inventory
    .filter((i) => i.category === 'bait' && i.quantity > 0)
    .map((i) => baitMap.get(i.itemId));
  enqueueAssetPreload([...equippedBaits, ...bagBaits], { priority: 'high' });

  // 2. Fish species present in this waterbody (sorted by biomass so most likely catches load first)
  const speciesUrls: (string | undefined)[] = [];
  if (eco) {
    const biomassBySpecies = new Map<string, number>();
    for (const c of eco.cohorts) {
      if (c.count <= 0) continue;
      biomassBySpecies.set(c.speciesId, (biomassBySpecies.get(c.speciesId) ?? 0) + c.count * c.avgWeightKg);
    }
    for (const tf of eco.trackedFish) {
      if (tf.alive) biomassBySpecies.set(tf.speciesId, (biomassBySpecies.get(tf.speciesId) ?? 0) + tf.weightKg);
    }
    const sortedIds = Array.from(biomassBySpecies.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);
    for (const spId of sortedIds) {
      speciesUrls.push(catalogs.speciesMap[spId]?.image);
    }
  }
  enqueueAssetPreload(speciesUrls, { priority: 'normal' });
}

export function preloadMenuWarmup(params: {
  readonly state: GameState;
  readonly catalogs: GameCatalogs;
}): void {
  const { state, catalogs } = params;
  const curNode = catalogs.region.nodes.find((n) => n.id === state.player.currentNodeId);
  const startWbId = curNode?.waterbodyId ?? 'chiganak';
  const startImg = state.waterbodyConfigs[startWbId]?.backgroundImage;
  if (startImg) void preloadBackdrop(startImg);

  const baitMap = new Map(catalogs.shop.baits.map((b) => [b.id, b.image]));
  const equippedBaits = state.rigSlots.map((s) => (s.baitItemId ? baitMap.get(s.baitItemId) : undefined));
  enqueueAssetPreload(['./assets/ui/base_club_bg.jpg', ...equippedBaits], { priority: 'normal' });
}

export function resetAssetPreloaderForTests(): void {
  loadedAssets.clear();
  queuedAssets.clear();
  highQueue.length = 0;
  normalQueue.length = 0;
  activeCount = 0;
  scheduled = false;
}
