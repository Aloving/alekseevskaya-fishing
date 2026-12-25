/**
 * World-map spot icons for both Canvas 2D medallions and the HTML sidebar list.
 * Custom font-independent vector icons:
 * - chiganak: solid flood-protection sand dam (сплошная песчаная плотина от паводков)
 * - chiganak_oxbow: miniature of calm backwater and far-bank reeds (Старица Чиганак)
 * - ostroluchka_1: leaning tree over water (дерево над водой — чистый узнаваемый силуэт)
 */
import type { WorldNode } from '../core/types';
import { drawOxbowReedsIcon, drawSandDamIcon, drawTreeOverWaterIcon } from './mapSpotIconPainters';

export { drawOxbowReedsIcon, drawSandDamIcon, drawTreeOverWaterIcon } from './mapSpotIconPainters';

const SPOT_ICONS: Readonly<Record<string, string>> = {
  tsaplino_lake: '🦆',
  buzuluk_bridge: '🌉',
  mokhovets_deep: '🐚',
  chiganak: '🏜️',
  chiganak_oxbow: '🌾',
  ostroluchka_1: '🌳',
  ostroluchka_2: '🏖️',
};

export const MAP_ICON_CHIGANAK_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<rect x="2.6" y="4.2" width="18.8" height="7.0" rx="2.4" fill="#38bdf8"/>' +
  '<path d="M5.0 6.7 Q8.5 5.9 12.0 6.7 T19.0 6.7" fill="none" stroke="#e0f2fe" stroke-width="1.15" stroke-linecap="round"/>' +
  '<path d="M1.8 18.8 L4.7 9.1 H19.3 L22.2 18.8 Z" fill="#f59e0b" stroke="#92400e" stroke-width="1.15" stroke-linejoin="round"/>' +
  '<path d="M4.7 9.1 H19.3 L20.0 11.4 H4.0 Z" fill="#fde68a"/>' +
  '<path d="M5.4 10.2 H18.6" stroke="#fef9c3" stroke-width="0.9" stroke-linecap="round"/>' +
  '<path d="M2.6 15.8 H21.4 L22.2 18.8 H1.8 Z" fill="#d97706" opacity="0.55"/>' +
  '<path d="M4.2 13.6 H19.8" stroke="#b45309" stroke-width="0.85" stroke-linecap="round" opacity="0.5"/>' +
  '<circle cx="7.0" cy="13.0" r="0.8" fill="#92400e"/>' +
  '<circle cx="11.8" cy="15.2" r="0.8" fill="#92400e"/>' +
  '<circle cx="16.8" cy="13.2" r="0.8" fill="#92400e"/>' +
  '<circle cx="9.2" cy="16.5" r="0.7" fill="#92400e"/>' +
  '<circle cx="15.0" cy="16.4" r="0.7" fill="#92400e"/>' +
  '<path d="M1.8 18.8 L4.7 9.1 H19.3 L22.2 18.8 Z" fill="none" stroke="#92400e" stroke-width="1.15" stroke-linejoin="round"/>' +
  '<rect x="2.2" y="18.2" width="19.6" height="2.9" rx="1.4" fill="#22c55e" stroke="#15803d" stroke-width="0.85"/>' +
  '<path d="M6.2 18.2 L5.6 16.7 M6.6 18.2 L7.2 16.9 M17.4 18.2 L16.8 16.8 M17.8 18.2 L18.5 16.9" stroke="#15803d" stroke-width="1.0" stroke-linecap="round"/>' +
  '</svg>';

export const MAP_ICON_OXBOW_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<defs><clipPath id="af-oxbow-clip"><rect x="2.4" y="3.0" width="19.2" height="18.0" rx="4.6"/></clipPath></defs>' +
  '<rect x="2.4" y="3.0" width="19.2" height="18.0" rx="4.6" fill="#bae6fd"/>' +
  '<g clip-path="url(#af-oxbow-clip)">' +
  '<path d="M2.0 9.5 Q5.0 6.2 7.8 7.8 Q10.6 5.6 13.8 7.3 Q16.8 5.8 19.5 7.4 Q21.2 6.8 22.4 9.5 Z" fill="#166534"/>' +
  '<rect x="2.0" y="8.8" width="20.4" height="2.8" fill="#84cc16"/>' +
  '<rect x="2.0" y="10.1" width="20.4" height="2.0" fill="#15803d"/>' +
  '<path d="M3.2 11.8 L3.7 8.6 M5.4 11.8 L5.9 9.4 M7.6 11.8 L8.1 8.6 M9.8 11.8 L10.3 9.4 M12.0 11.8 L12.5 8.6 M14.2 11.8 L14.7 9.4 M16.4 11.8 L16.9 8.6 M18.6 11.8 L19.1 9.4 M20.8 11.8 L21.3 8.6" stroke="#22c55e" stroke-width="1.05" stroke-linecap="round"/>' +
  '<rect x="2.0" y="11.7" width="20.4" height="9.6" fill="#0ea5e9"/>' +
  '<rect x="2.0" y="11.7" width="20.4" height="2.4" fill="#0284c7"/>' +
  '<path d="M11.4 14.3 H18.6 M13.2 16.5 H19.6 M11.8 18.6 H16.8" stroke="#bae6fd" stroke-width="0.95" stroke-linecap="round"/>' +
  '<path d="M3.4 21.2 Q4.2 15.2 3.8 12.2 M5.1 21.2 Q6.0 15.5 6.7 12.4 M6.6 21.2 Q8.0 16.2 9.6 13.6 M4.4 21.2 Q7.0 17.5 10.2 16.2" fill="none" stroke="#15803d" stroke-width="1.5" stroke-linecap="round"/>' +
  '<path d="M4.1 21.2 Q4.9 16.2 5.4 13.4 M5.8 21.2 Q7.2 16.8 8.6 14.4" fill="none" stroke="#4ade80" stroke-width="1.0" stroke-linecap="round"/>' +
  '<path d="M6.5 13.5 L6.8 12.2 M8.9 14.6 L9.5 13.5" stroke="#78350f" stroke-width="1.7" stroke-linecap="round"/>' +
  '</g>' +
  '<rect x="2.4" y="3.0" width="19.2" height="18.0" rx="4.6" fill="none" stroke="#0369a1" stroke-width="1.0"/>' +
  '</svg>';

export const MAP_ICON_OSTROLUCHKA1_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<rect x="1.8" y="16.8" width="20.4" height="5.2" rx="2.6" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<path d="M9.0 18.8 Q12.2 17.8 15.4 18.8 T20.6 18.8" fill="none" stroke="#e0f2fe" stroke-width="1.3" stroke-linecap="round"/>' +
  '<path d="M11.6 20.5 Q14.6 19.9 17.6 20.5" fill="none" stroke="#bae6fd" stroke-width="0.95" stroke-linecap="round" opacity="0.85"/>' +
  '<path d="M1.8 19.3 C1.8 16.3 3.4 14.8 6.0 14.9 C8.0 15.0 9.1 16.2 9.6 18.1 C8.1 19.2 4.8 19.6 1.8 19.3 Z" fill="#16a34a" stroke="#14532d" stroke-width="0.95" stroke-linejoin="round"/>' +
  '<path d="M4.2 16.7 C4.9 12.6 7.8 10.1 12.0 9.1 L13.8 10.6 C10.0 11.4 7.8 13.4 7.2 16.8 Z" fill="#78350f" stroke="#451a03" stroke-width="0.85" stroke-linejoin="round"/>' +
  '<path d="M5.4 15.6 Q7.3 12.1 11.8 10.1" fill="none" stroke="#b45309" stroke-width="1.15" stroke-linecap="round"/>' +
  '<path d="M10.6 10.9 Q13.4 10.4 15.6 10.8" fill="none" stroke="#78350f" stroke-width="1.5" stroke-linecap="round"/>' +
  '<g fill="#15803d">' +
  '<circle cx="10.0" cy="7.4" r="4.55"/><circle cx="14.5" cy="6.1" r="5.15"/>' +
  '<circle cx="18.4" cy="8.7" r="4.35"/><circle cx="14.2" cy="9.4" r="4.05"/>' +
  '</g>' +
  '<g fill="#22c55e">' +
  '<circle cx="10.0" cy="7.4" r="3.65"/><circle cx="14.5" cy="6.1" r="4.25"/>' +
  '<circle cx="18.4" cy="8.7" r="3.45"/><circle cx="14.2" cy="9.4" r="3.15"/>' +
  '</g>' +
  '<circle cx="13.8" cy="5.0" r="2.35" fill="#4ade80"/>' +
  '<circle cx="10.2" cy="6.4" r="1.8" fill="#4ade80"/>' +
  '<circle cx="18.2" cy="7.9" r="1.5" fill="#4ade80"/>' +
  '</svg>';

const CUSTOM_LIST_SVGS: Readonly<Record<string, string>> = {
  chiganak: MAP_ICON_CHIGANAK_SVG,
  chiganak_oxbow: MAP_ICON_OXBOW_SVG,
  ostroluchka_1: MAP_ICON_OSTROLUCHKA1_SVG,
};

const CUSTOM_CANVAS_PAINTERS: Readonly<Record<string, (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => void>> = {
  chiganak: drawSandDamIcon,
  chiganak_oxbow: drawOxbowReedsIcon,
  ostroluchka_1: drawTreeOverWaterIcon,
};

export function isCustomVectorNodeIcon(node: WorldNode): boolean {
  return Boolean(node.waterbodyId && node.waterbodyId in CUSTOM_CANVAS_PAINTERS);
}

export function getNodeEmoji(node: WorldNode): string {
  if (node.type === 'cabin') return '🏡';
  if (node.type === 'shop') return '🛒';
  return (node.waterbodyId && SPOT_ICONS[node.waterbodyId]) || '🌿';
}

export function getNodeListIconHtml(node: WorldNode): string {
  const custom = node.waterbodyId ? CUSTOM_LIST_SVGS[node.waterbodyId] : undefined;
  return custom ?? getNodeEmoji(node);
}

export function drawMapNodeIcon(
  ctx: CanvasRenderingContext2D,
  node: WorldNode,
  x: number,
  y: number,
  size: number,
): void {
  const painter = node.waterbodyId ? CUSTOM_CANVAS_PAINTERS[node.waterbodyId] : undefined;
  if (painter) {
    painter(ctx, x, y, size * 1.18);
    return;
  }
  ctx.font = `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(getNodeEmoji(node), x, y + 1);
}
