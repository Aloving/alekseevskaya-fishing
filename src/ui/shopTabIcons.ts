/**
 * Inline SVG icons for shop category tiles that used to rely on emoji added in Unicode 13
 * (🪝 hook, 🪱 worm). Those emoji are missing in older Segoe UI Emoji fonts on Windows and
 * render as empty tofu boxes, so these font-independent icons are used instead.
 */

export const SHOP_ICON_HOOK =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">' +
  '<circle cx="14.8" cy="4.2" r="2.1" fill="none" stroke="#fde68a" stroke-width="1.9"/>' +
  '<path d="M14.8 6.3 V13.2 C14.8 19.5 6.2 19.5 6.2 13.4 V11.1" fill="none" stroke="#fde68a" stroke-width="2.3" stroke-linecap="round"/>' +
  '<path d="M6.2 11.1 L4.1 13.5 L8.7 13.7 Z" fill="#fde68a"/>' +
  '</svg>';

export const SHOP_ICON_BAIT =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">' +
  '<path d="M3.2 16.2 C4.6 11.2 8 10.2 10.3 12.7 C12.1 14.7 14.4 14.8 16.1 11.9 C17.4 9.7 19.3 9 21 10" fill="none" stroke="#fca5a5" stroke-width="3.3" stroke-linecap="round"/>' +
  '<path d="M3.2 16.2 C4.6 11.2 8 10.2 10.3 12.7 C12.1 14.7 14.4 14.8 16.1 11.9 C17.4 9.7 19.3 9 21 10" fill="none" stroke="#fecaca" stroke-width="1.2" stroke-linecap="round"/>' +
  '<circle cx="20.4" cy="9.8" r=".8" fill="#7f1d1d"/>' +
  '</svg>';
