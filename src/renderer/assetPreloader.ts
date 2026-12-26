/**
 * Optimistic, low-concurrency background image preloader for slow networks (Tailscale/mobile).
 * Warms up fish species of the active waterbody, backpack baits, shop tabs, and key UI backdrops
 * without blocking or saturating the main game connection.
 */
import type { GameCatalogs, GameState } from '../core/types';
import { preloadBackdrop } from './backdropLoader';

const MAX_CONCURRENT = 2;
const loadedAssets = new Set<string>();
const decodedCache = new Map<string, HTMLImageElement>();
const queuedAssets = new Set<string>();
const highQueue: string[] = [];
const normalQueue: string[] = [];
let activeCount = 0;
let scheduled = false;
let loadTrackerInstalled = false;

export function isAssetPreloaded(src: string | undefined): boolean {
  if (!src) return false;
  return loadedAssets.has(src);
}

export function markAssetPreloaded(src: string | undefined, img?: HTMLImageElement): void {
  const clean = src?.trim();
  if (!clean) return;
  loadedAssets.add(clean);
  if (img && !decodedCache.has(clean)) {
    decodedCache.set(clean, img);
  }
}

export function installAssetLoadTracker(): void {
  if (loadTrackerInstalled) return;
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  loadTrackerInstalled = true;

  document.addEventListener(
    'load',
    (ev) => {
      const target = ev.target;
      if (!target || typeof target !== 'object' || !('getAttribute' in target)) return;
      const img = target as HTMLImageElement;
      const asset = img.getAttribute('data-af-asset');
      if (!asset) return;
      markAssetPreloaded(asset, img);
      img.parentElement?.classList?.add('is-loaded');
    },
    true,
  );

  document.addEventListener(
    'error',
    (ev) => {
      const target = ev.target;
      if (!target || typeof target !== 'object' || !('getAttribute' in target)) return;
      const img = target as HTMLImageElement;
      const asset = img.getAttribute('data-af-asset');
      if (!asset) return;
      img.parentElement?.classList?.add('is-error');
    },
    true,
  );
}

export function hydrateArtFrames(root: ParentNode | null | undefined): void {
  installAssetLoadTracker();
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const imgs = root.querySelectorAll<HTMLImageElement>('img[data-af-asset]');
  for (const img of imgs) {
    const asset = img.getAttribute('data-af-asset');
    if (!asset) continue;
    if (isAssetPreloaded(asset) || (img.complete && img.naturalWidth > 0)) {
      markAssetPreloaded(asset, img);
      img.parentElement?.classList?.add('is-loaded');
    } else if (img.complete && img.naturalWidth === 0) {
      img.parentElement?.classList?.add('is-error');
    }
  }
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
    ric(run, { timeout: highQueue.length > 0 ? 80 : 400 });
  } else {
    setTimeout(run, highQueue.length > 0 ? 20 : 120);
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
      if (ok) markAssetPreloaded(next, img);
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

function buildShopImageMap(catalogs: GameCatalogs): Map<string, string | undefined> {
  const map = new Map<string, string | undefined>();
  const lists: ReadonlyArray<ReadonlyArray<{ readonly id: string; readonly image?: string }>> = [
    catalogs.shop.rods,
    catalogs.shop.reels,
    catalogs.shop.lines,
    catalogs.shop.leaders,
    catalogs.shop.hooksAndTools,
    catalogs.shop.floats ?? [],
    catalogs.shop.feederWeights ?? [],
    catalogs.shop.biteAlarms ?? [],
    catalogs.shop.feederGums ?? [],
    catalogs.shop.baits,
    catalogs.shop.groundbaits,
    catalogs.shop.campingAndFood,
  ];
  for (const list of lists) {
    for (const def of list) {
      if (def.image) map.set(def.id, def.image);
    }
  }
  return map;
}

function collectOwnedTackleImages(state: GameState, catalogs: GameCatalogs): (string | undefined)[] {
  const imgById = buildShopImageMap(catalogs);
  const instById = new Map(state.inventory.map((i) => [i.instanceId, i.itemId]));
  const urls: (string | undefined)[] = [];

  for (const slot of state.rigSlots) {
    if (slot.baitItemId) urls.push(imgById.get(slot.baitItemId));
    for (const instId of [
      slot.rodInstanceId,
      slot.reelInstanceId,
      slot.lineInstanceId,
      slot.leaderInstanceId,
      slot.hookInstanceId,
      slot.floatInstanceId,
      slot.feederWeightInstanceId,
      slot.biteAlarmInstanceId,
      slot.feederGumInstanceId,
    ]) {
      if (!instId) continue;
      const itemId = instById.get(instId);
      if (itemId) urls.push(imgById.get(itemId));
    }
  }
  for (const item of state.inventory) {
    if (item.quantity > 0) urls.push(imgById.get(item.itemId));
  }
  return urls;
}

export function preloadTackleAssets(
  state: GameState,
  catalogs: GameCatalogs,
  priority: 'high' | 'normal' = 'high',
): void {
  enqueueAssetPreload(collectOwnedTackleImages(state, catalogs), { priority });
}

export function preloadWaterbodyContext(params: {
  readonly state: GameState;
  readonly catalogs: GameCatalogs;
  readonly waterbodyId: string;
}): void {
  const { state, catalogs, waterbodyId } = params;
  const eco = state.ecosystems[waterbodyId];

  // 1. Equipped & backpack baits and tackle first (zero delay when switching rods/tackle/baits)
  preloadTackleAssets(state, catalogs, 'high');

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

  enqueueAssetPreload(['./assets/ui/base_club_bg.jpg', ...collectOwnedTackleImages(state, catalogs)], {
    priority: 'normal',
  });
}

export function resetAssetPreloaderForTests(): void {
  loadedAssets.clear();
  decodedCache.clear();
  queuedAssets.clear();
  highQueue.length = 0;
  normalQueue.length = 0;
  activeCount = 0;
  scheduled = false;
  loadTrackerInstalled = false;
}
