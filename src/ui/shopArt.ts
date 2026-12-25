/**
 * Crisp Russian Fishing 1.6 studio product illustrations for the white center showcase
 * in the Shop modal (rods, reels, lines, leaders, hooks, echo sounders, baits, groundbait,
 * food/drinks, and camping gear).
 */
import type { ItemCategory } from '../core/types';
import { isAssetPreloaded } from '../renderer/assetPreloader';
import { renderBaitVisualByMeta } from './hud/baitPlateArt';
import { renderRigPartSvg } from './rigPartsArt';

export function renderPhotoArtFrame(params: {
  readonly src: string;
  readonly alt: string;
  readonly frameClass: string;
  readonly imgClass: string;
  readonly fallbackSvg: string;
}): string {
  const { src, alt, frameClass, imgClass, fallbackSvg } = params;
  const loaded = isAssetPreloaded(src);
  const safeAlt = alt.replace(/"/g, '&quot;');
  const loadedCls = loaded ? ' is-loaded' : '';
  const decoding = loaded ? 'sync' : 'async';
  return `<div class="af-art-frame ${frameClass}${loadedCls}">` +
    `<div class="af-art-fallback" aria-hidden="true">${fallbackSvg}</div>` +
    `<img class="af-art-photo ${imgClass}" src="${src}" data-af-asset="${src}" alt="${safeAlt}" decoding="${decoding}" onload="this.parentElement&&this.parentElement.classList.add('is-loaded')" onerror="this.parentElement&&this.parentElement.classList.add('is-error')" />` +
    `</div>`;
}

export function renderShopItemArt(
  category: ItemCategory,
  itemId: string,
  image?: string,
  name?: string,
): string {
  if (category === 'bait') {
    return renderBaitVisualByMeta({ id: itemId, name, image }, 'shop');
  }

  const fallbackSvg = renderShopItemSvg(category, itemId);
  if (image) {
    return renderPhotoArtFrame({
      src: image,
      alt: name ?? itemId,
      frameClass: 'af-art-frame--shop',
      imgClass: 'af-shop-art-img',
      fallbackSvg,
    });
  }

  return fallbackSvg;
}

function renderShopItemSvg(category: ItemCategory, itemId: string): string {
  const rigPart = renderRigPartSvg(category, itemId, false);
  if (rigPart) return rigPart;

  if (category === 'rod') {
    const color = itemId.includes('bamboo') ? '#b45309' : itemId.includes('spin') ? '#0369a1' : '#1e293b';
    return `<svg viewBox="0 0 220 130" width="210" height="124">
      <line x1="20" y1="108" x2="200" y2="20" stroke="${color}" stroke-width="6" stroke-linecap="round"/>
      <line x1="20" y1="108" x2="62" y2="87" stroke="#d97706" stroke-width="10" stroke-linecap="round"/>
      <line x1="168" y1="36" x2="200" y2="20" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/>
      <circle cx="92" cy="70" r="5" fill="none" stroke="#475569" stroke-width="2"/>
      <circle cx="132" cy="50" r="4" fill="none" stroke="#475569" stroke-width="2"/>
      <circle cx="168" cy="33" r="3" fill="none" stroke="#475569" stroke-width="1.8"/>
    </svg>`;
  }

  if (category === 'reel') {
    return `<svg viewBox="0 0 180 130" width="168" height="122">
      <rect x="78" y="18" width="24" height="10" rx="3" fill="#334155"/>
      <path d="M90 28 L90 52 L114 66" fill="none" stroke="#475569" stroke-width="7" stroke-linecap="round"/>
      <circle cx="114" cy="76" r="26" fill="#64748b" stroke="#1e293b" stroke-width="3"/>
      <circle cx="114" cy="76" r="14" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>
      <rect x="46" y="48" width="38" height="48" rx="7" fill="#d97706" stroke="#78350f" stroke-width="2.5"/>
      <path d="M46 58 H84 M46 68 H84 M46 78 H84" stroke="#fef3c7" stroke-width="2"/>
      <line x1="114" y1="76" x2="148" y2="54" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
      <circle cx="150" cy="52" r="6" fill="#0f172a"/>
    </svg>`;
  }

  if (category === 'line' || category === 'leader') {
    const tint = category === 'leader' && itemId.includes('steel') ? '#475569' : '#0284c7';
    return `<svg viewBox="0 0 180 130" width="168" height="122">
      <ellipse cx="90" cy="68" rx="48" ry="44" fill="#1e293b" stroke="#0f172a" stroke-width="3"/>
      <ellipse cx="90" cy="68" rx="38" ry="34" fill="${tint}" stroke="#e0f2fe" stroke-width="2"/>
      <ellipse cx="90" cy="68" rx="18" ry="16" fill="#f8fafc" stroke="#334155" stroke-width="2"/>
      <text x="90" y="72" text-anchor="middle" font-size="11" font-weight="800" fill="#0f172a">${category === 'leader' ? 'ПОВ' : '0.18'}</text>
    </svg>`;
  }

  if (category === 'hook') {
    return `<svg viewBox="0 0 180 130" width="168" height="122">
      <circle cx="72" cy="24" r="6" fill="none" stroke="#b45309" stroke-width="3.5"/>
      <path d="M72 30 L72 86 C72 110 118 110 118 82 L118 62 L106 72" fill="none" stroke="#b45309" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="106" cy="28" r="5" fill="none" stroke="#64748b" stroke-width="3"/>
      <path d="M106 33 L106 78 C106 96 136 96 136 74 L136 60" fill="none" stroke="#64748b" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`;
  }

  if (category === 'tool') {
    return `<svg viewBox="0 0 180 130" width="168" height="122">
      <rect x="46" y="18" width="88" height="96" rx="10" fill="#1e293b" stroke="#0f172a" stroke-width="3"/>
      <rect x="56" y="28" width="68" height="54" rx="4" fill="#0284c7"/>
      <path d="M56 64 Q80 54 96 70 T124 62 L124 82 L56 82 Z" fill="#1e3a5f"/>
      <circle cx="96" cy="52" r="4" fill="#fde047"/>
      <circle cx="74" cy="98" r="6" fill="#ef4444"/>
      <circle cx="106" cy="98" r="6" fill="#22c55e"/>
    </svg>`;
  }

  if (category === 'groundbait') {
    return `<svg viewBox="0 0 180 130" width="168" height="122">
      <path d="M52 24 H128 L136 110 H44 Z" fill="#b45309" stroke="#451a03" stroke-width="3"/>
      <rect x="56" y="42" width="68" height="44" rx="4" fill="#fef3c7"/>
      <text x="90" y="61" text-anchor="middle" font-size="11" font-weight="900" fill="#78350f">ПРИКОРМ</text>
      <text x="90" y="77" text-anchor="middle" font-size="10" font-weight="700" fill="#15803d">1 КГ</text>
    </svg>`;
  }

  if (category === 'food') {
    if (itemId.includes('water')) {
      return `<svg viewBox="0 0 180 130" width="168" height="122">
        <rect x="78" y="14" width="24" height="12" rx="3" fill="#0369a1"/>
        <path d="M74 26 L64 46 V112 Q64 118 72 118 H108 Q116 118 116 112 V46 L106 26 Z" fill="#bae6fd" stroke="#0284c7" stroke-width="3"/>
        <rect x="65" y="62" width="50" height="24" fill="#0284c7" opacity="0.85"/>
        <text x="90" y="78" text-anchor="middle" font-size="11" font-weight="800" fill="#ffffff">ВОДА</text>
      </svg>`;
    }
    if (itemId.includes('kvas')) {
      return `<svg viewBox="0 0 180 130" width="168" height="122">
        <rect x="78" y="14" width="24" height="12" rx="3" fill="#78350f"/>
        <path d="M74 26 L62 46 V112 Q62 118 72 118 H108 Q118 118 118 112 V46 L106 26 Z" fill="#7c2d12" stroke="#431407" stroke-width="3"/>
        <rect x="64" y="60" width="52" height="26" fill="#fef3c7"/>
        <text x="90" y="77" text-anchor="middle" font-size="11" font-weight="900" fill="#7c2d12">КВАС</text>
      </svg>`;
    }
    if (itemId.includes('tushonka')) {
      return `<svg viewBox="0 0 180 130" width="168" height="122">
        <rect x="46" y="34" width="88" height="72" rx="8" fill="#cbd5e1" stroke="#475569" stroke-width="3"/>
        <rect x="48" y="48" width="84" height="44" fill="#b91c1c"/>
        <text x="90" y="74" text-anchor="middle" font-size="11" font-weight="900" fill="#fef08a">ТУШЁНКА</text>
      </svg>`;
    }
    return `<svg viewBox="0 0 180 130" width="168" height="122">
      <ellipse cx="74" cy="84" rx="44" ry="24" fill="#d97706" stroke="#78350f" stroke-width="3"/>
      <ellipse cx="74" cy="76" rx="36" ry="14" fill="#fef3c7"/>
      <rect x="114" y="28" width="32" height="76" rx="8" fill="#15803d" stroke="#14532d" stroke-width="3"/>
      <rect x="118" y="18" width="24" height="12" rx="3" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
    </svg>`;
  }

  // Camp gear (tent / kettle)
  return `<svg viewBox="0 0 180 130" width="168" height="122">
    <polygon points="90,22 28,108 152,108" fill="#65a30d" stroke="#365314" stroke-width="3"/>
    <polygon points="90,22 72,108 108,108" fill="#1e293b"/>
    <line x1="90" y1="22" x2="90" y2="108" stroke="#fef08a" stroke-width="2"/>
  </svg>`;
}
