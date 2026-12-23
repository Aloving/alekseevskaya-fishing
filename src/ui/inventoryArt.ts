/**
 * Russian Fishing 1.6 Inventory Studio Artwork (inspired by classic RR 1.6 Inventory):
 * Diagonal rods, crisp callout box icons (hook, reel), tackle box icon, and 3 groundbait cups.
 */
import type { BaitCategory, ItemCategory } from '../core/types';
import { renderBaitVisualByMeta } from './hud/baitPlateArt';
import { renderShopItemArt } from './shopArt';

export function renderVerticalRodSvg(rodId: string): string {
  const isBamboo = rodId.includes('bamboo');
  const isSpin = rodId.includes('spin');
  const isFeeder = rodId.includes('feeder') || rodId.includes('carp');
  const isMatch = rodId.includes('match');

  const shaft = isBamboo
    ? '#b45309'
    : isSpin
      ? '#0284c7'
      : isFeeder
        ? '#334155'
        : isMatch
          ? '#1d4ed8'
          : '#0e8a8a';
  const hi = isBamboo ? '#f59e0b' : isFeeder ? '#94a3b8' : '#5eead4';
  const grip = isBamboo ? '#78350f' : isSpin ? '#d97706' : '#1e293b';
  const tip = isFeeder ? '#f97316' : isMatch ? '#ef4444' : '#0f172a';

  return `<svg viewBox="0 0 150 210" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id="rodGrad-${rodId}" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0%" stop-color="${shaft}"/>
        <stop offset="55%" stop-color="${hi}"/>
        <stop offset="100%" stop-color="${shaft}"/>
      </linearGradient>
    </defs>
    <!-- Soft studio drop shadow -->
    <line x1="40" y1="195" x2="122" y2="20" stroke="#cbd5e1" stroke-width="8" stroke-linecap="round" opacity="0.45"/>
    <!-- Main tapered blank -->
    <polygon points="34,194 42,197 118,22 115,20" fill="url(#rodGrad-${rodId})"/>
    <!-- Butt handle & cork/EVA grip -->
    <line x1="37" y1="195" x2="62" y2="141" stroke="${grip}" stroke-width="9" stroke-linecap="round"/>
    <line x1="48" y1="171" x2="55" y2="156" stroke="#94a3b8" stroke-width="10" stroke-linecap="butt"/>
    <!-- Telescopic / section ferrules -->
    <circle cx="74" cy="115" r="3.4" fill="#0f172a"/>
    <circle cx="91" cy="79" r="2.8" fill="#0f172a"/>
    <circle cx="105" cy="48" r="2.2" fill="#0f172a"/>
    <!-- Tip section -->
    <line x1="106" y1="46" x2="118" y2="18" stroke="${tip}" stroke-width="2.4" stroke-linecap="round"/>
    <!-- Line guides -->
    <g fill="none" stroke="#1e293b" stroke-width="1.6">
      <path d="M76 112 L83 108"/><circle cx="84" cy="107" r="2.5"/>
      <path d="M93 76 L99 73"/><circle cx="100" cy="72" r="2.1"/>
      <path d="M106 46 L111 44"/><circle cx="112" cy="43" r="1.7"/>
      <circle cx="119" cy="17" r="1.8" stroke="${tip}"/>
    </g>
  </svg>`;
}

export function renderSmallHookSvg(hookId: string): string {
  const isOffset = hookId.includes('offset');
  const isCarp = hookId.includes('carp');
  const col = isCarp ? '#78350f' : '#27272a';
  if (isOffset) {
    return `<svg viewBox="0 0 80 54" width="64" height="44">
      <circle cx="66" cy="18" r="3" fill="none" stroke="${col}" stroke-width="2.2"/>
      <path d="M63 18 L55 18 L51 25 C43 44, 15 44, 15 24 C15 14, 24 11, 34 15 L29 19" fill="none" stroke="${col}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 80 54" width="64" height="44">
    <circle cx="65" cy="15" r="2.8" fill="none" stroke="${col}" stroke-width="2.2"/>
    <path d="M62 15 L36 15 C16 15, 13 41, 32 42 C44 43, 52 35, 50 28 L44 33" fill="none" stroke="${col}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

export function renderSmallReelSvg(reelId: string): string {
  const isInertial = reelId.includes('nevskaya');
  if (isInertial) {
    return `<svg viewBox="0 0 80 58" width="64" height="46">
      <rect x="29" y="5" width="22" height="5" rx="2" fill="#334155"/>
      <line x1="40" y1="10" x2="40" y2="20" stroke="#475569" stroke-width="4"/>
      <circle cx="40" cy="35" r="19" fill="#94a3b8" stroke="#1e293b" stroke-width="2.5"/>
      <circle cx="40" cy="35" r="12" fill="#e2e8f0" stroke="#475569" stroke-width="1.5"/>
      <circle cx="40" cy="35" r="4" fill="#1e293b"/>
      <circle cx="31" cy="27" r="2.4" fill="#1e293b"/><circle cx="49" cy="43" r="2.4" fill="#1e293b"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 80 58" width="66" height="48">
    <rect x="26" y="4" width="28" height="5" rx="2" fill="#1e293b"/>
    <path d="M40 9 L40 23 L51 31" fill="none" stroke="#334155" stroke-width="4.5" stroke-linecap="round"/>
    <rect x="14" y="22" width="22" height="26" rx="4" fill="#b45309" stroke="#1e293b" stroke-width="2"/>
    <path d="M15 28 H35 M15 34 H35 M15 40 H35" stroke="#fef3c7" stroke-width="1.5"/>
    <circle cx="51" cy="36" r="14" fill="#475569" stroke="#0f172a" stroke-width="2.2"/>
    <circle cx="51" cy="36" r="7" fill="#cbd5e1" stroke="#334155" stroke-width="1.4"/>
    <line x1="51" y1="36" x2="68" y2="25" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="70" cy="24" r="3.5" fill="#0f172a"/>
  </svg>`;
}

export function renderTackleBoxIconSvg(): string {
  return `<svg viewBox="0 0 56 44" width="52" height="40">
    <rect x="4" y="8" width="48" height="32" rx="3" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
    <rect x="7" y="4" width="42" height="5" rx="2" fill="#cbd5e1" stroke="#64748b" stroke-width="1.4"/>
    <g stroke="#94a3b8" stroke-width="1.2">
      <line x1="16" y1="9" x2="16" y2="39"/><line x1="28" y1="9" x2="28" y2="39"/><line x1="40" y1="9" x2="40" y2="39"/>
      <line x1="5" y1="24" x2="51" y2="24"/>
    </g>
    <rect x="7" y="11" width="7" height="11" rx="1" fill="#f97316"/>
    <circle cx="22" cy="16" r="4" fill="#38bdf8"/>
    <rect x="31" y="12" width="7" height="9" rx="1" fill="#ef4444"/>
    <circle cx="45" cy="16" r="3.5" fill="#facc15"/>
    <circle cx="10" cy="32" r="3.5" fill="#84cc16"/>
    <rect x="19" y="27" width="7" height="10" rx="1" fill="#eab308"/>
    <circle cx="34" cy="31" r="4" fill="#1e293b"/>
    <rect x="42" y="27" width="7" height="10" rx="1" fill="#14b8a6"/>
  </svg>`;
}

export function renderGroundbaitCupsIconSvg(): string {
  return `<svg viewBox="0 0 74 52" width="66" height="46">
    <!-- Top-left golden cup -->
    <ellipse cx="26" cy="16" rx="13" ry="9" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/>
    <ellipse cx="26" cy="15" rx="10" ry="6.5" fill="#c28e42"/>
    <path d="M13 16 L16 28 Q26 33 36 28 L39 16" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.2" opacity="0.9"/>
    <!-- Top-right brown pellet cup -->
    <ellipse cx="52" cy="21" rx="13" ry="9" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/>
    <ellipse cx="52" cy="20" rx="10" ry="6.5" fill="#7c5634"/>
    <circle cx="49" cy="19" r="2" fill="#451a03"/><circle cx="55" cy="20" r="2" fill="#451a03"/><circle cx="52" cy="22" r="1.8" fill="#451a03"/>
    <path d="M39 21 L42 34 Q52 39 62 34 L65 21" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.2" opacity="0.9"/>
    <!-- Front-center red cup -->
    <ellipse cx="32" cy="34" rx="14" ry="9.5" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/>
    <ellipse cx="32" cy="33" rx="11" ry="7" fill="#dc4c46"/>
    <path d="M18 34 L21 45 Q32 50 43 45 L46 34" fill="#f1f5f9" stroke="#94a3b8" stroke-width="1.2"/>
  </svg>`;
}

export function renderInventoryPreviewSvg(
  category: ItemCategory,
  itemId: string,
  baitCategory?: BaitCategory,
  image?: string,
  name?: string,
): string {
  if (category === 'bait') {
    return renderBaitVisualByMeta({ id: itemId, name, category: baitCategory, image }, 'preview');
  }
  if (category === 'rod') return image ? renderShopItemArt(category, itemId, image, name) : renderVerticalRodSvg(itemId);
  return renderShopItemArt(category, itemId, image, name);
}
