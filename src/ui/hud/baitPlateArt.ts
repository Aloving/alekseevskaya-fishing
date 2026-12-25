/**
 * Data-driven bait & lure artwork renderer (HUD porcelain dish, Inventory callout/preview,
 * and Shop center showcase): prefers realistic watercolor illustrations configured via
 * `BaitDef.image` in data/shop/shop_and_camping.json, with vintage watercolor-and-ink SVG fallback.
 */
import type { BaitCategory, BaitDef } from '../../core/types';
import { isAssetPreloaded } from '../../renderer/assetPreloader';
import { renderWatercolorBaitSvg } from './baitSvgPlates';

export type BaitVisualVariant = 'dish' | 'callout' | 'preview' | 'shop';

export function renderBaitDishSvg(baitId: string | null, category?: BaitCategory): string {
  if (!baitId) {
    return `<svg viewBox="0 0 120 120" width="100%" height="100%"><text x="60" y="65" text-anchor="middle" font-size="14" fill="#64748b" font-weight="700">Пусто</text></svg>`;
  }
  return renderWatercolorBaitSvg(baitId, category);
}

export function renderBaitVisualByMeta(
  meta: {
    readonly id: string | null;
    readonly name?: string;
    readonly category?: BaitCategory;
    readonly image?: string;
  },
  variant: BaitVisualVariant = 'dish',
): string {
  if (!meta.id) {
    return `<div class="af-bait-svg af-bait-svg--${variant}">${renderBaitDishSvg(null)}</div>`;
  }
  if (meta.image) {
    const alt = (meta.name ?? meta.id).replace(/"/g, '&quot;');
    const loaded = isAssetPreloaded(meta.image);
    const loadedCls = loaded ? ' is-loaded' : '';
    const decoding = loaded ? 'sync' : 'async';
    const svg = renderBaitDishSvg(meta.id, meta.category);
    return `<div class="af-art-frame af-bait-svg af-bait-svg--${variant}${loadedCls}">` +
      `<div class="af-art-fallback" aria-hidden="true">${svg}</div>` +
      `<img src="${meta.image}" data-af-asset="${meta.image}" alt="${alt}" class="af-art-photo af-bait-img af-bait-img--${variant}" decoding="${decoding}" onload="this.parentElement&&this.parentElement.classList.add('is-loaded')" onerror="this.parentElement&&this.parentElement.classList.add('is-error')" />` +
      `</div>`;
  }
  return `<div class="af-bait-svg af-bait-svg--${variant}">${renderBaitDishSvg(meta.id, meta.category)}</div>`;
}

export function renderBaitVisual(
  bait: BaitDef | undefined | null,
  variant: BaitVisualVariant = 'dish',
): string {
  if (!bait) {
    return renderBaitVisualByMeta({ id: null }, variant);
  }
  return renderBaitVisualByMeta(
    {
      id: bait.id,
      name: bait.name,
      category: bait.category,
      image: bait.image,
    },
    variant,
  );
}
