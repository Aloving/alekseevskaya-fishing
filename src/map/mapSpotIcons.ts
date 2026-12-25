/**
 * World-map spot icons for both Canvas 2D medallions and the HTML sidebar list.
 * Custom font-independent vector icons:
 * - chiganak: unmistakable Chiganak dam with high reservoir and twin spillways (плотина Чиганака)
 * - chiganak_oxbow: golden-yellow reeds and cattails rising from water (жёлтый камыш — Старица Чиганак)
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
  '<rect x="2.6" y="2.6" width="18.8" height="6.4" rx="2.4" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<path d="M5.0 5.0 Q8.5 4.1 12.0 5.0 T19.0 5.0" fill="none" stroke="#e0f2fe" stroke-width="1.2" stroke-linecap="round"/>' +
  '<rect x="1.8" y="16.4" width="20.4" height="5.4" rx="2.6" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<path d="M2.0 17.6 L3.8 7.4 H20.2 L22.0 17.6 Z" fill="#f59e0b" stroke="#78350f" stroke-width="1.15" stroke-linejoin="round"/>' +
  '<path d="M2.4 15.2 H21.6 L22.0 17.6 H2.0 Z" fill="#d97706" opacity="0.45"/>' +
  '<path d="M3.4 7.4 H20.6 L21.0 9.8 H3.0 Z" fill="#fde68a" stroke="#92400e" stroke-width="0.9" stroke-linejoin="round"/>' +
  '<path d="M4.4 8.5 H19.6" stroke="#fef9c3" stroke-width="0.85" stroke-linecap="round"/>' +
  '<path d="M6.6 9.8 H10.4 L11.1 17.8 H5.9 Z" fill="#38bdf8" stroke="#0284c7" stroke-width="0.75"/>' +
  '<path d="M13.6 9.8 H17.4 L18.1 17.8 H12.9 Z" fill="#38bdf8" stroke="#0284c7" stroke-width="0.75"/>' +
  '<path d="M7.9 10.6 L7.6 17.0 M9.2 11.4 L9.5 17.0 M14.8 10.6 L14.5 17.0 M16.1 11.4 L16.4 17.0" fill="none" stroke="#f0f9ff" stroke-width="1.15" stroke-linecap="round"/>' +
  '<path d="M2.0 17.6 L3.8 7.4 H20.2 L22.0 17.6" fill="none" stroke="#78350f" stroke-width="1.15" stroke-linejoin="round"/>' +
  '<circle cx="6.7" cy="17.8" r="1.55" fill="#f0f9ff"/>' +
  '<circle cx="9.5" cy="18.1" r="1.65" fill="#f0f9ff"/>' +
  '<circle cx="14.5" cy="18.1" r="1.65" fill="#f0f9ff"/>' +
  '<circle cx="17.3" cy="17.8" r="1.55" fill="#f0f9ff"/>' +
  '<path d="M4.6 20.1 Q12.0 19.3 19.4 20.1" fill="none" stroke="#bae6fd" stroke-width="1.1" stroke-linecap="round"/>' +
  '</svg>';

export const MAP_ICON_OXBOW_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<rect x="1.8" y="16.8" width="20.4" height="5.2" rx="2.6" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<path d="M9.2 17.4 Q6.4 13.0 2.2 9.4 Q7.0 11.2 10.8 17.4 Z" fill="#facc15" stroke="#a16207" stroke-width="0.85" stroke-linejoin="round"/>' +
  '<path d="M14.8 17.4 Q17.6 13.0 21.8 9.8 Q17.0 11.4 13.2 17.4 Z" fill="#facc15" stroke="#a16207" stroke-width="0.85" stroke-linejoin="round"/>' +
  '<path d="M10.0 17.4 Q8.2 11.6 5.2 5.4 Q9.2 9.8 11.4 17.4 Z" fill="#fde047" stroke="#a16207" stroke-width="0.8" stroke-linejoin="round"/>' +
  '<path d="M14.0 17.4 Q15.8 11.8 18.8 6.0 Q14.8 10.2 12.6 17.4 Z" fill="#fde047" stroke="#a16207" stroke-width="0.8" stroke-linejoin="round"/>' +
  '<path d="M10.6 17.4 L7.4 6.2" fill="none" stroke="#a16207" stroke-width="2.1" stroke-linecap="round"/>' +
  '<path d="M10.6 17.4 L7.4 6.2" fill="none" stroke="#facc15" stroke-width="1.1" stroke-linecap="round"/>' +
  '<path d="M12.0 17.4 L12.0 2.6" fill="none" stroke="#a16207" stroke-width="2.3" stroke-linecap="round"/>' +
  '<path d="M12.0 17.4 L12.0 2.6" fill="none" stroke="#fde047" stroke-width="1.2" stroke-linecap="round"/>' +
  '<path d="M13.4 17.4 L16.6 6.8" fill="none" stroke="#a16207" stroke-width="2.1" stroke-linecap="round"/>' +
  '<path d="M13.4 17.4 L16.6 6.8" fill="none" stroke="#facc15" stroke-width="1.1" stroke-linecap="round"/>' +
  '<path d="M8.5 11.2 L7.6 7.9" fill="none" stroke="#451a03" stroke-width="3.7" stroke-linecap="round"/>' +
  '<path d="M8.5 11.2 L7.6 7.9" fill="none" stroke="#92400e" stroke-width="2.2" stroke-linecap="round"/>' +
  '<path d="M8.1 10.5 L7.5 8.4" fill="none" stroke="#f59e0b" stroke-width="0.8" stroke-linecap="round"/>' +
  '<rect x="10.35" y="4.6" width="3.3" height="6.4" rx="1.65" fill="#92400e" stroke="#451a03" stroke-width="0.85"/>' +
  '<rect x="11.1" y="5.5" width="0.95" height="4.5" rx="0.48" fill="#f59e0b"/>' +
  '<path d="M15.6 11.5 L16.4 8.4" fill="none" stroke="#451a03" stroke-width="3.7" stroke-linecap="round"/>' +
  '<path d="M15.6 11.5 L16.4 8.4" fill="none" stroke="#92400e" stroke-width="2.2" stroke-linecap="round"/>' +
  '<path d="M15.9 10.8 L16.4 8.9" fill="none" stroke="#f59e0b" stroke-width="0.8" stroke-linecap="round"/>' +
  '<path d="M6.0 17.2 Q12.0 16.4 18.0 17.2" fill="none" stroke="#38bdf8" stroke-width="1.2" stroke-linecap="round"/>' +
  '<path d="M4.6 19.2 Q8.3 18.2 12.0 19.2 T19.4 19.2" fill="none" stroke="#e0f2fe" stroke-width="1.3" stroke-linecap="round"/>' +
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
