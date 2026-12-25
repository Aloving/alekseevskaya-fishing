/**
 * Platform-independent vector icon set for the Main Menu:
 * - Clean, simplified 2-3 color SVG pictograms with thin outlines rendered over a dark-oak backing.
 * - Minimal inline SVGs for the brand emblem and top-right pills (zero OS-dependent emoji).
 */

export type MenuTileIconKey =
  | 'waterbodies'
  | 'trophies'
  | 'base'
  | 'backpack'
  | 'ecosystem'
  | 'player'
  | 'save'
  | 'fishing'
  | 'exit';

const S = '#3b1d0a';

function tileSvg(body: string): string {
  return `<svg class="af-wood-tile-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">${body}</svg>`;
}

export const MENU_TILE_ICONS: Record<MenuTileIconKey, string> = {
  waterbodies: tileSvg(
    `<circle cx="32" cy="11.5" r="4" fill="#eab308" stroke="${S}" stroke-width="1.8"/>` +
      `<circle cx="32" cy="33" r="18" fill="#eab308" stroke="${S}" stroke-width="2"/>` +
      `<circle cx="32" cy="33" r="13.5" fill="#fef3c7" stroke="#854d0e" stroke-width="1.3"/>` +
      `<path d="M32 21.8v2.2M32 42v2.2M20.8 33H23M41 33h2.2" stroke="#92400e" stroke-width="1.5" stroke-linecap="round"/>` +
      `<polygon points="40.5,24.5 34.4,35.4 29.6,30.6" fill="#dc2626" stroke="${S}" stroke-width="1.3" stroke-linejoin="round"/>` +
      `<polygon points="23.5,41.5 29.6,30.6 34.4,35.4" fill="#ffffff" stroke="${S}" stroke-width="1.3" stroke-linejoin="round"/>` +
      `<circle cx="32" cy="33" r="2.2" fill="#facc15" stroke="${S}" stroke-width="1.2"/>` +
      `<path d="M16 55.5c4-2.6 8-2.6 12 0s8 2.6 12 0 5.5-2 8 0" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>`,
  ),

  trophies: tileSvg(
    `<circle cx="32" cy="11.5" r="4" stroke="#facc15" stroke-width="2.2"/>` +
      `<path d="M30 15.5L23 23M34 15.5L41 25" stroke="#e2c799" stroke-width="1.8" stroke-linecap="round"/>` +
      `<path d="M22.5 21c5.5 4 7.5 11.5 6 19.5-.5 2.6-1.6 4.8-3 6.5l3.8 5.2-6.8-2.2-5.4 3.4 2.4-6c-3-4-4.6-10.2-3.4-16.5 1-5 3.4-8.2 6.4-9.9Z" fill="#cbd5e1" stroke="${S}" stroke-width="1.7" stroke-linejoin="round"/>` +
      `<path d="M21 25c-2.2 4.5-2.6 11-.6 16.5" stroke="#f8fafc" stroke-width="1.8" stroke-linecap="round" opacity="0.7"/>` +
      `<circle cx="21.5" cy="26.5" r="1.4" fill="#fef3c7" stroke="${S}" stroke-width="1"/>` +
      `<circle cx="21.5" cy="26.5" r="0.6" fill="${S}"/>` +
      `<path d="M41.5 23c5 3.5 7 10.5 5.5 18.2-.5 2.5-1.5 4.6-2.8 6.2l3.8 5.2-6.6-2.2-5.4 3.2 2.2-5.8c-2.8-3.8-4.4-9.6-3.2-15.6 1-4.8 3.4-7.8 6.5-9.2Z" fill="#f59e0b" stroke="${S}" stroke-width="1.7" stroke-linejoin="round"/>` +
      `<path d="M43 27.5c1.8 4.4 2 10.2.2 15.2" stroke="#fef08a" stroke-width="1.8" stroke-linecap="round" opacity="0.7"/>` +
      `<circle cx="40.8" cy="28.5" r="1.4" fill="#fef3c7" stroke="${S}" stroke-width="1"/>` +
      `<circle cx="40.8" cy="28.5" r="0.6" fill="${S}"/>`,
  ),

  base: tileSvg(
    `<rect x="41" y="15" width="6.5" height="12" rx="1" fill="#9a5b32" stroke="${S}" stroke-width="1.6"/>` +
      `<rect x="16" y="29" width="32" height="23" rx="2" fill="#c28149" stroke="${S}" stroke-width="1.9"/>` +
      `<path d="M16 36h32M16 43h32" stroke="#854d1e" stroke-width="1.2" opacity="0.6"/>` +
      `<polygon points="10,31 32,13 54,31" fill="#5e7f3a" stroke="${S}" stroke-width="1.9" stroke-linejoin="round"/>` +
      `<rect x="21" y="35" width="9.5" height="9.5" rx="1.2" fill="#fde047" stroke="${S}" stroke-width="1.5"/>` +
      `<path d="M25.75 35v9.5M21 39.75h9.5" stroke="${S}" stroke-width="1.2"/>` +
      `<rect x="35" y="36" width="9" height="16" rx="1.2" fill="#7c3f1c" stroke="${S}" stroke-width="1.5"/>` +
      `<circle cx="41.5" cy="44" r="1.1" fill="#fde047"/>` +
      `<path d="M12 52h40" stroke="#4d7c3f" stroke-width="2.6" stroke-linecap="round"/>`,
  ),

  backpack: tileSvg(
    `<path d="M26 16v-2.5c0-2.5 2.5-4 6-4s6 1.5 6 4V16" stroke="#b97a45" stroke-width="2.4" stroke-linecap="round"/>` +
      `<rect x="17" y="16" width="30" height="37" rx="8" fill="#6b8245" stroke="${S}" stroke-width="1.9"/>` +
      `<path d="M17 24c0-4.4 3.6-8 8-8h14c4.4 0 8 3.6 8 8v5.5c0 2-1.6 3.5-3.5 3.5h-23c-1.9 0-3.5-1.5-3.5-3.5V24Z" fill="#849e58" stroke="${S}" stroke-width="1.7"/>` +
      `<rect x="22" y="37" width="20" height="11" rx="2.5" fill="#5a7039" stroke="${S}" stroke-width="1.5"/>` +
      `<rect x="23.5" y="25" width="4" height="13" rx="1.2" fill="#a85d2d" stroke="${S}" stroke-width="1.3"/>` +
      `<rect x="36.5" y="25" width="4" height="13" rx="1.2" fill="#a85d2d" stroke="${S}" stroke-width="1.3"/>` +
      `<rect x="23" y="32" width="5" height="3.2" rx="0.8" fill="#facc15" stroke="${S}" stroke-width="1.1"/>` +
      `<rect x="36" y="32" width="5" height="3.2" rx="0.8" fill="#facc15" stroke="${S}" stroke-width="1.1"/>` +
      `<circle cx="50" cy="37" r="4.2" fill="#dc2626" stroke="${S}" stroke-width="1.5"/>` +
      `<path d="M46 37.5a4.2 4.2 0 0 0 8 0Z" fill="#fef3c7"/>` +
      `<path d="M50 32.8v-3.5" stroke="#fef3c7" stroke-width="1.8" stroke-linecap="round"/>`,
  ),

  ecosystem: tileSvg(
    `<rect x="26.5" y="10" width="11" height="6.5" rx="1.6" fill="#c28149" stroke="${S}" stroke-width="1.6"/>` +
      `<path d="M25.5 16.5h13v6.5l7.5 10.5a15.5 15.5 0 1 1-28 0L25.5 23v-6.5Z" fill="#bae6fd" fill-opacity="0.28" stroke="#e0f2fe" stroke-width="1.9" stroke-linejoin="round"/>` +
      `<path d="M18.2 38.5c4.5-2.2 9.5 1.8 14 0s9-2.2 13.6 0a14.2 14.2 0 1 1-27.6 0Z" fill="#38bdf8" fill-opacity="0.85"/>` +
      `<path d="M25 49c-1.5-4.5-.8-8.5 1.2-11.5M26.5 49c1.2-3.5 2.8-6.2 4.5-8" stroke="#4ade80" stroke-width="2" stroke-linecap="round"/>` +
      `<path d="M33 43.5c2.8-2.2 6.5-2.2 9.2 0l2.8-1.6v3.2l-2.8-1.6c-2.7 2.2-6.4 2.2-9.2 0Z" fill="#fef3c7" stroke="${S}" stroke-width="1.2" stroke-linejoin="round"/>` +
      `<path d="M23.5 16.5h17" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round"/>`,
  ),

  player: tileSvg(
    `<path d="M15 54c1.2-9.5 7.8-14.5 17-14.5S47.8 44.5 49 54" fill="#6b8245" stroke="${S}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="M26 40l6 7 6-7" fill="#fef3c7" stroke="${S}" stroke-width="1.4" stroke-linejoin="round"/>` +
      `<circle cx="32" cy="29.5" r="9.5" fill="#f3c69f" stroke="${S}" stroke-width="1.8"/>` +
      `<path d="M15 24.5c4.5-2.8 29.5-2.8 34 0 1.4.8.6 2.8-1.5 2.5-10-1.6-21-1.6-31 0-2.1.3-2.9-1.7-1.5-2.5Z" fill="#d6b478" stroke="${S}" stroke-width="1.7"/>` +
      `<path d="M21.5 23.2l2.4-9.5c.6-2 2.4-3.2 4.6-3.2h7c2.2 0 4 1.2 4.6 3.2l2.4 9.5Z" fill="#d6b478" stroke="${S}" stroke-width="1.7" stroke-linejoin="round"/>` +
      `<path d="M22.4 19.8h19.2" stroke="#4d7c3f" stroke-width="2.8" stroke-linecap="round"/>` +
      `<circle cx="37.5" cy="18.2" r="2" fill="#dc2626" stroke="${S}" stroke-width="1"/>`,
  ),

  save: tileSvg(
    `<path d="M14 14h29.5L50 20.5V50a2.5 2.5 0 0 1-2.5 2.5h-31A2.5 2.5 0 0 1 14 50V14Z" fill="#2b6b8f" stroke="${S}" stroke-width="1.9" stroke-linejoin="round"/>` +
      `<rect x="21" y="14" width="19" height="14" rx="1.2" fill="#eab308" stroke="${S}" stroke-width="1.6"/>` +
      `<rect x="33" y="16.5" width="4" height="8.5" rx="0.8" fill="#2b6b8f" stroke="${S}" stroke-width="1.1"/>` +
      `<rect x="19" y="33.5" width="26" height="15" rx="1.8" fill="#fef3c7" stroke="${S}" stroke-width="1.5"/>` +
      `<path d="M23 39h18M23 43.5h13" stroke="#92400e" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/>`,
  ),

  fishing: tileSvg(
    `<path d="M11 31C18 19 29 13 42 12" stroke="#d97706" stroke-width="2.6" stroke-linecap="round"/>` +
      `<path d="M42 12c2.5 4.2 1.5 9.2-2.2 12.2" stroke="#e2e8f0" stroke-width="1.4" stroke-linecap="round"/>` +
      `<path d="M39.8 24.2v4.6c0 2.5-3.4 2.5-3.4.1" stroke="#facc15" stroke-width="1.8" stroke-linecap="round"/>` +
      `<ellipse cx="31" cy="48.5" rx="17.5" ry="5.5" fill="#38bdf8" fill-opacity="0.32" stroke="#7dd3fc" stroke-width="1.7"/>` +
      `<ellipse cx="31" cy="48.5" rx="9.5" ry="2.8" stroke="#e0f2fe" stroke-width="1.3"/>` +
      `<g transform="rotate(18 31 39)">` +
      `<path d="M31 20.5v29.5" stroke="#fef3c7" stroke-width="2.4" stroke-linecap="round"/>` +
      `<path d="M31 20.5v5.5" stroke="#dc2626" stroke-width="2.6" stroke-linecap="round"/>` +
      `<ellipse cx="31" cy="36.5" rx="5.8" ry="8.5" fill="#dc2626" stroke="${S}" stroke-width="1.7"/>` +
      `<path d="M25.4 37.5h11.2c-.6 4.4-2.8 7.5-5.6 7.5s-5-3.1-5.6-7.5Z" fill="#fef3c7" stroke="${S}" stroke-width="1.5" stroke-linejoin="round"/>` +
      `</g>`,
  ),

  exit: tileSvg(
    `<rect x="13" y="13" width="26" height="39" rx="2.2" fill="#b97a45" stroke="${S}" stroke-width="1.9"/>` +
      `<rect x="17" y="17" width="18" height="35" rx="1" fill="#bae6fd" stroke="${S}" stroke-width="1.4"/>` +
      `<path d="M17 17l10 3.5V49l-10 3V17Z" fill="#8c5024" stroke="${S}" stroke-width="1.5" stroke-linejoin="round"/>` +
      `<circle cx="24.3" cy="35" r="1.2" fill="#fde047"/>` +
      `<path d="M31 33h17m0 0-5.5-5.5M48 33l-5.5 5.5" stroke="#fde047" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
};

export const MENU_HOOK_SVG =
  '<svg viewBox="0 0 64 78" width="54" height="64" fill="none" aria-hidden="true">' +
  '<path d="M40 10 C40 36, 40 52, 26 56 C14 59, 10 46, 17 38 L22 43" stroke="#facc15" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<circle cx="40" cy="8" r="4.5" stroke="#facc15" stroke-width="3.5"/>' +
  '<path d="M30 22 C44 26, 48 42, 34 52 C24 60, 14 54, 16 42" stroke="#eab308" stroke-width="2.2" opacity="0.65"/>' +
  '</svg>';

export const MENU_ICON_UPDATES_SVG =
  '<svg class="af-pill-ico" viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true">' +
  '<rect x="4" y="3.5" width="12" height="14" rx="2" stroke="#fde047" stroke-width="1.7"/>' +
  '<path d="M7.5 3.5V2.5h5v1M7 8h6M7 11.2h6M7 14.2h4" stroke="#fde047" stroke-width="1.6" stroke-linecap="round"/>' +
  '</svg>';

export const MENU_ICON_PROFILE_SVG =
  '<svg class="af-pill-ico" viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true">' +
  '<circle cx="10" cy="6.6" r="3.2" stroke="#e2e8f0" stroke-width="1.7"/>' +
  '<path d="M4 16.5c.7-3 3-4.6 6-4.6s5.3 1.6 6 4.6" stroke="#e2e8f0" stroke-width="1.7" stroke-linecap="round"/>' +
  '</svg>';

export const MENU_ICON_WALLET_SVG =
  '<svg class="af-pill-ico" viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">' +
  '<rect x="2.8" y="5" width="14.4" height="10.8" rx="2.2" stroke="#fde047" stroke-width="1.6"/>' +
  '<path d="M12.6 10.4h4.6v2.8h-4.6a1.4 1.4 0 0 1 0-2.8Z" fill="#fde047" opacity="0.9"/>' +
  '<path d="M5 5V3.9A1.4 1.4 0 0 1 6.4 2.5h7.2" stroke="#fde047" stroke-width="1.5" stroke-linecap="round"/>' +
  '</svg>';

export const MENU_ICON_ADMIN_SVG =
  '<svg class="af-pill-ico" viewBox="0 0 20 20" width="13" height="13" fill="none" aria-hidden="true">' +
  '<path d="M3 14.5 4.4 6.8l4.1 3.5L10 5l1.5 5.3 4.1-3.5L17 14.5H3Z" fill="#facc15" stroke="#ca8a04" stroke-width="1.2" stroke-linejoin="round"/>' +
  '</svg>';
