import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialGameState } from '../src/core/inventory';
import { loadGameData } from '../src/data/catalogs';
import {
  hydrateArtFrames,
  isAssetPreloaded,
  preloadTackleAssets,
  preloadWaterbodyContext,
  resetAssetPreloaderForTests,
} from '../src/renderer/assetPreloader';
import {
  getLoadedBackdrop,
  isBackdropLoaded,
  preloadBackdrop,
  resetBackdropCacheForTests,
} from '../src/renderer/backdropLoader';
import { renderFishVisual } from '../src/ui/fishArt';
import { renderBaitVisual } from '../src/ui/hud/baitPlateArt';
import { LocationLoaderOverlay } from '../src/ui/hud/locationLoaderOverlay';
import { renderShopItemArt } from '../src/ui/shopArt';

interface FakeImgInstance {
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  decode: () => Promise<void>;
}

function createMockElement(tag: string) {
  const classes = new Set<string>();
  const attrs = new Map<string, string>();
  const children: unknown[] = [];
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    children,
    classList: {
      toggle: (cls: string, force?: boolean) => {
        if (force === undefined) {
          if (classes.has(cls)) classes.delete(cls);
          else classes.add(cls);
        } else if (force) {
          classes.add(cls);
        } else {
          classes.delete(cls);
        }
        return classes.has(cls);
      },
      contains: (cls: string) => classes.has(cls),
    },
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    append: (...nodes: unknown[]) => children.push(...nodes),
    appendChild: (node: unknown) => {
      children.push(node);
      return node;
    },
    remove: () => undefined,
  };
  return el;
}

describe('Waterbody Backdrop Preloader & Transition Spinner', () => {
  const createdImages: FakeImgInstance[] = [];
  const origImage = globalThis.Image;
  const origDocument = globalThis.document;
  const origRaf = globalThis.requestAnimationFrame;

  beforeEach(() => {
    createdImages.length = 0;
    resetBackdropCacheForTests();
    resetAssetPreloaderForTests();

    class MockImage implements FakeImgInstance {
      src = '';
      naturalWidth = 1280;
      naturalHeight = 720;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      decode = () => Promise.resolve();
      constructor() {
        createdImages.push(this);
      }
    }

    (globalThis as unknown as { Image: unknown }).Image = MockImage;
    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) => createMockElement(tag),
    };
    (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame = (cb: () => void) => {
      cb();
      return 1;
    };
  });

  afterEach(() => {
    resetBackdropCacheForTests();
    resetAssetPreloaderForTests();
    (globalThis as unknown as { Image: unknown }).Image = origImage;
    (globalThis as unknown as { document: unknown }).document = origDocument;
    (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame = origRaf;
  });

  it('deduplicates concurrent preloads and retries cleanly after an error', async () => {
    const p1 = preloadBackdrop('./assets/spots/chiganak.jpg');
    const p2 = preloadBackdrop('./assets/spots/chiganak.jpg');
    expect(createdImages.length).toBe(1);
    expect(isBackdropLoaded('./assets/spots/chiganak.jpg')).toBe(false);

    createdImages[0]!.onerror?.();
    expect(await p1).toBe(false);
    expect(await p2).toBe(false);
    expect(getLoadedBackdrop('./assets/spots/chiganak.jpg')).toBeNull();

    // Retry should start a fresh Image load and resolve true once loaded
    const p3 = preloadBackdrop('./assets/spots/chiganak.jpg');
    expect(createdImages.length).toBe(2);
    createdImages[1]!.onload?.();
    expect(await p3).toBe(true);
    expect(isBackdropLoaded('./assets/spots/chiganak.jpg')).toBe(true);
    expect(getLoadedBackdrop('./assets/spots/chiganak.jpg')).not.toBeNull();
  });

  it('shows spinner BEFORE committing uncached location and commits immediately when cached', async () => {
    const loader = new LocationLoaderOverlay();
    let committed = false;

    const pending = loader.transitionTo({
      label: 'Остролучка 1',
      backdropSrc: './assets/spots/ostroluchka_1.jpg',
      onCommit: () => {
        committed = true;
      },
    });

    // While image is still downloading: spinner is visible & old location hasn't been swapped yet
    expect(loader.isBusy()).toBe(true);
    expect(loader.element.classList.contains('visible')).toBe(true);
    expect(committed).toBe(false);

    // Finish download
    createdImages[0]!.onload?.();
    await pending;

    expect(committed).toBe(true);
    expect(loader.isBusy()).toBe(false);
    expect(loader.element.classList.contains('visible')).toBe(false);

    // Second transition to the same already-cached spot commits synchronously with no spinner
    let committedAgain = false;
    const instant = loader.transitionTo({
      label: 'Остролучка 1',
      backdropSrc: './assets/spots/ostroluchka_1.jpg',
      onCommit: () => {
        committedAgain = true;
      },
    });
    expect(committedAgain).toBe(true);
    expect(loader.isBusy()).toBe(false);
    expect(loader.element.classList.contains('visible')).toBe(false);
    await instant;
  });

  it('cancels stale transition if user switches destination mid-load', async () => {
    const loader = new LocationLoaderOverlay();
    const committedSpots: string[] = [];

    const first = loader.transitionTo({
      label: 'Чиганак',
      backdropSrc: './assets/spots/chiganak.jpg',
      onCommit: () => committedSpots.push('chiganak'),
    });
    const second = loader.transitionTo({
      label: 'Остролучка 2',
      backdropSrc: './assets/spots/ostroluchka_2.jpg',
      onCommit: () => committedSpots.push('ostroluchka_2'),
    });

    // Resolve the second image, then the stale first image
    createdImages[1]!.onload?.();
    await second;
    createdImages[0]!.onload?.();
    await first;

    expect(committedSpots).toEqual(['ostroluchka_2']);
    expect(loader.isBusy()).toBe(false);
  });

  it('optimistically preloads waterbody fish and backpack baits with bounded concurrency and SVG placeholders', async () => {
    const { catalogs, waterbodies } = loadGameData();
    const state = createInitialGameState(catalogs, waterbodies, 123, 'spot_chiganak');

    // Before preloading, fish visual renders SVG placeholder layer beneath photo
    const crucian = catalogs.speciesMap['crucian']!;
    const beforeHtml = renderFishVisual(crucian, 'crucian');
    expect(beforeHtml).toContain('af-art-placeholder');
    expect(beforeHtml).toContain('<svg');
    expect(beforeHtml).toContain(crucian.image!);
    expect(beforeHtml).toContain('class="af-art-frame af-art-frame--fish"');

    preloadWaterbodyContext({ state, catalogs, waterbodyId: 'chiganak' });
    await new Promise((r) => setTimeout(r, 150));

    // Bounded concurrency: at most 2 images in flight at once
    expect(createdImages.length).toBeGreaterThan(0);
    expect(createdImages.length).toBeLessThanOrEqual(2);

    // Drain all queued images
    let cursor = 0;
    while (cursor < createdImages.length) {
      createdImages[cursor]!.onload?.();
      cursor++;
      await new Promise((r) => setTimeout(r, 5));
    }

    // Fish inhabiting Chiganak (crucian, roach, tench, carp) are now preloaded, while non-local zander is not
    expect(isAssetPreloaded(crucian.image)).toBe(true);
    expect(isAssetPreloaded(catalogs.speciesMap['tench']!.image)).toBe(true);
    expect(isAssetPreloaded(catalogs.speciesMap['zander']!.image)).toBe(false);

    // Once preloaded, renderFishVisual marks the frame as already loaded (zero flicker)
    expect(renderFishVisual(crucian, 'crucian')).toContain('class="af-art-frame af-art-frame--fish is-loaded"');
  });

  it('preloads owned tackle without showing an SVG loading placeholder and hydrates cached DOM images synchronously', async () => {
    const { catalogs, waterbodies } = loadGameData();
    const state = createInitialGameState(catalogs, waterbodies, 123, 'spot_chiganak');
    const rod = catalogs.shop.rods[0]!;
    const bait = catalogs.shop.baits[0]!;

    // Before preloading: tackle & bait frames render error-only fallback (no visible SVG loading placeholder)
    const rodBefore = renderShopItemArt('rod', rod.id, rod.image, rod.name);
    expect(rodBefore).not.toContain('af-art-placeholder');
    expect(rodBefore).toContain('af-art-fallback');
    expect(rodBefore).toContain(`data-af-asset="${rod.image!}"`);
    expect(rodBefore).toContain('decoding="async"');

    const baitBefore = renderBaitVisual(bait, 'dish');
    expect(baitBefore).not.toContain('af-art-placeholder');
    expect(baitBefore).toContain('af-art-fallback');
    expect(baitBefore).toContain(`data-af-asset="${bait.image!}"`);

    // Preload owned tackle assets and drain queue
    preloadTackleAssets(state, catalogs, 'high');
    await new Promise((r) => setTimeout(r, 40));
    let cursor = 0;
    while (cursor < createdImages.length) {
      createdImages[cursor]!.onload?.();
      cursor++;
      await new Promise((r) => setTimeout(r, 5));
    }

    const equippedRodInst = state.inventory.find((i) => i.instanceId === state.rigSlots[0].rodInstanceId);
    const equippedRodDef = catalogs.shop.rods.find((r) => r.id === equippedRodInst?.itemId);
    expect(equippedRodDef?.image).toBeTruthy();
    expect(isAssetPreloaded(equippedRodDef!.image)).toBe(true);

    // Once preloaded: frame starts loaded with synchronous decode (zero flicker / zero swap)
    const rodAfter = renderShopItemArt('rod', equippedRodDef!.id, equippedRodDef!.image, equippedRodDef!.name);
    expect(rodAfter).toContain('class="af-art-frame af-art-frame--shop is-loaded"');
    expect(rodAfter).toContain('decoding="sync"');

    // Synchronous DOM hydration marks already-complete cached images without waiting for async onload
    const frameClasses = new Set<string>();
    const fakeImg = {
      complete: true,
      naturalWidth: 256,
      getAttribute: (k: string) => (k === 'data-af-asset' ? './assets/shop/reel_cobra_240.jpg' : null),
      parentElement: { classList: { add: (c: string) => frameClasses.add(c) } },
    };
    const fakeRoot = {
      querySelectorAll: () => [fakeImg],
    } as unknown as ParentNode;
    expect(isAssetPreloaded('./assets/shop/reel_cobra_240.jpg')).toBe(false);
    hydrateArtFrames(fakeRoot);
    expect(frameClasses.has('is-loaded')).toBe(true);
    expect(isAssetPreloaded('./assets/shop/reel_cobra_240.jpg')).toBe(true);
  });
});
