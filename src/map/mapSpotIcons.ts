/**
 * World-map spot icons for both Canvas 2D medallions and the HTML sidebar list.
 * Custom font-independent vector icons:
 * - tsaplino_lake: grey heron standing on one leg in blue water (Озеро Цаплино)
 * - mokhovets_deep: 2.5D mossy-green lake basin with miniature pines (Озеро Моховец)
 * - buzuluk_bridge: sleek concrete girder road bridge over open river water (Бузулук под мостом)
 * - chiganak: single leafless tilted velvety cattail rising from blue water (рогоз — Чиганак)
 * - chiganak_oxbow: wind-swept golden reed plumes rising from water (золотые метёлки камыша — Старица Чиганак)
 * - ostroluchka_1: leaning tree over water (дерево над водой — чистый узнаваемый силуэт)
 */
import type { WorldNode } from '../core/types';
import {
  drawChiganakCattailIcon,
  drawOxbowReedsIcon,
  drawTreeOverWaterIcon,
} from './mapSpotIconPainters';
import {
  drawBuzulukBridgeIcon,
  drawMokhovetsLakeIcon,
  drawTsaplinoHeronIcon,
} from './mapSpotLandmarkPainters';

export {
  drawChiganakCattailIcon,
  drawOxbowReedsIcon,
  drawTreeOverWaterIcon,
} from './mapSpotIconPainters';
export {
  drawBuzulukBridgeIcon,
  drawMokhovetsLakeIcon,
  drawTsaplinoHeronIcon,
} from './mapSpotLandmarkPainters';

const SPOT_ICONS: Readonly<Record<string, string>> = {
  tsaplino_lake: '🦆',
  buzuluk_bridge: '🌉',
  mokhovets_deep: '🐚',
  chiganak: '🌿',
  chiganak_oxbow: '🌾',
  ostroluchka_1: '🌳',
  ostroluchka_2: '🏖️',
};

export const MAP_ICON_CHIGANAK_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<rect x="1.8" y="16.8" width="20.4" height="5.2" rx="2.6" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<ellipse cx="10.6" cy="18.3" rx="4.2" ry="1.0" fill="none" stroke="#bae6fd" stroke-width="0.95"/>' +
  '<path d="M5.0 20.1 Q8.6 19.3 12.2 20.1 T19.4 20.1" fill="none" stroke="#e0f2fe" stroke-width="1.2" stroke-linecap="round"/>' +
  '<path d="M10.6 18.2 Q11.4 10.6 13.8 2.0" fill="none" stroke="#14532d" stroke-width="2.55" stroke-linecap="round"/>' +
  '<path d="M10.6 18.2 Q11.4 10.6 13.8 2.0" fill="none" stroke="#22c55e" stroke-width="1.3" stroke-linecap="round"/>' +
  '<g transform="rotate(14 12.1 9.1)">' +
  '<rect x="9.0" y="4.5" width="6.2" height="9.2" rx="3.1" fill="#78350f" stroke="#451a03" stroke-width="1.05"/>' +
  '<path d="M13.4 5.5 L13.4 12.7" stroke="#5c2808" stroke-width="1.35" stroke-linecap="round"/>' +
  '<path d="M10.6 6.0 L10.6 12.2" stroke="#b45309" stroke-width="1.45" stroke-linecap="round"/>' +
  '<path d="M10.25 6.6 L10.25 10.8" stroke="#f59e0b" stroke-width="0.7" stroke-linecap="round"/>' +
  '</g>' +
  '</svg>';

export const MAP_ICON_OXBOW_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<rect x="1.8" y="16.8" width="20.4" height="5.2" rx="2.6" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<path d="M4.6 19.6 Q8.3 18.7 12.0 19.6 T19.4 19.6" fill="none" stroke="#e0f2fe" stroke-width="1.25" stroke-linecap="round"/>' +
  '<path d="M7.8 17.6 Q4.8 13.4 2.4 10.8 Q6.2 12.2 9.2 17.6 Z" fill="#eab308" stroke="#854d0e" stroke-width="0.8" stroke-linejoin="round"/>' +
  '<path d="M13.2 17.6 Q17.6 14.0 21.6 12.2 Q17.2 12.8 12.0 17.6 Z" fill="#facc15" stroke="#854d0e" stroke-width="0.8" stroke-linejoin="round"/>' +
  '<path d="M7.6 17.7 Q7.4 11.4 10.2 6.8" fill="none" stroke="#854d0e" stroke-width="2.0" stroke-linecap="round"/>' +
  '<path d="M7.6 17.7 Q7.4 11.4 10.2 6.8" fill="none" stroke="#facc15" stroke-width="0.95" stroke-linecap="round"/>' +
  '<path d="M10.8 17.7 Q11.4 10.2 15.6 4.4" fill="none" stroke="#854d0e" stroke-width="2.1" stroke-linecap="round"/>' +
  '<path d="M10.8 17.7 Q11.4 10.2 15.6 4.4" fill="none" stroke="#fde047" stroke-width="1.05" stroke-linecap="round"/>' +
  '<path d="M14.2 17.7 Q15.4 12.6 19.0 8.8" fill="none" stroke="#854d0e" stroke-width="1.9" stroke-linecap="round"/>' +
  '<path d="M14.2 17.7 Q15.4 12.6 19.0 8.8" fill="none" stroke="#facc15" stroke-width="0.95" stroke-linecap="round"/>' +
  '<path d="M9.6 7.4 C8.8 5.2 10.6 3.5 12.6 4.0 C12.0 5.6 11.4 6.8 9.6 7.4 Z" fill="#fef08a" stroke="#92400e" stroke-width="0.85" stroke-linejoin="round"/>' +
  '<path d="M14.2 5.4 C13.4 2.8 16.4 1.6 19.4 3.0 C17.8 4.8 16.4 5.9 14.2 5.4 Z" fill="#fef08a" stroke="#92400e" stroke-width="0.9" stroke-linejoin="round"/>' +
  '<path d="M15.4 4.2 Q17.0 3.0 18.6 3.2" fill="none" stroke="#d97706" stroke-width="0.7" stroke-linecap="round"/>' +
  '<path d="M17.8 9.4 C17.4 7.2 19.6 6.2 21.8 7.4 C20.6 8.8 19.4 9.7 17.8 9.4 Z" fill="#fde047" stroke="#92400e" stroke-width="0.85" stroke-linejoin="round"/>' +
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

export const MAP_ICON_BUZULUK_BRIDGE_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<rect x="1.8" y="16.8" width="20.4" height="5.2" rx="2.6" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<ellipse cx="12" cy="18.1" rx="8.0" ry="1.15" fill="#0369a1" opacity="0.45"/>' +
  '<path d="M4.6 19.9 Q8.3 19.0 12.0 19.9 T19.4 19.9" fill="none" stroke="#e0f2fe" stroke-width="1.25" stroke-linecap="round"/>' +
  '<path d="M5.2 11.4 L8.8 11.4 L7.8 13.0 L8.0 18.4 L6.0 18.4 L6.2 13.0 Z" fill="#cbd5e1" stroke="#334155" stroke-width="0.8" stroke-linejoin="round"/>' +
  '<path d="M15.2 11.4 L18.8 11.4 L17.8 13.0 L18.0 18.4 L16.0 18.4 L16.2 13.0 Z" fill="#cbd5e1" stroke="#334155" stroke-width="0.8" stroke-linejoin="round"/>' +
  '<path d="M5.3 18.5 Q7.0 18.0 8.7 18.5" fill="none" stroke="#bae6fd" stroke-width="0.85" stroke-linecap="round"/>' +
  '<path d="M15.3 18.5 Q17.0 18.0 18.7 18.5" fill="none" stroke="#bae6fd" stroke-width="0.85" stroke-linecap="round"/>' +
  '<g stroke="#64748b" stroke-width="0.8" stroke-linecap="round">' +
  '<line x1="4.2" y1="6.7" x2="4.2" y2="8.7"/><line x1="8.1" y1="6.7" x2="8.1" y2="8.7"/>' +
  '<line x1="12.0" y1="6.7" x2="12.0" y2="8.7"/><line x1="15.9" y1="6.7" x2="15.9" y2="8.7"/>' +
  '<line x1="19.8" y1="6.7" x2="19.8" y2="8.7"/></g>' +
  '<line x1="1.8" y1="6.7" x2="22.2" y2="6.7" stroke="#334155" stroke-width="1.5" stroke-linecap="round"/>' +
  '<line x1="2.0" y1="6.7" x2="22.0" y2="6.7" stroke="#f8fafc" stroke-width="0.65" stroke-linecap="round"/>' +
  '<rect x="1.5" y="8.4" width="21.0" height="1.4" rx="0.4" fill="#475569" stroke="#1e293b" stroke-width="0.7"/>' +
  '<rect x="1.5" y="9.6" width="21.0" height="2.2" rx="0.55" fill="#e2e8f0" stroke="#334155" stroke-width="0.85"/>' +
  '<line x1="2.3" y1="11.1" x2="21.7" y2="11.1" stroke="#94a3b8" stroke-width="0.75" stroke-linecap="round"/>' +
  '</svg>';

export const MAP_ICON_TSAPLINO_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<rect x="1.8" y="16.8" width="20.4" height="5.2" rx="2.6" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<ellipse cx="10.8" cy="18.4" rx="3.8" ry="0.95" fill="none" stroke="#bae6fd" stroke-width="0.9"/>' +
  '<path d="M5.2 20.1 Q8.6 19.3 12.0 20.1 T18.8 20.1" fill="none" stroke="#e0f2fe" stroke-width="1.2" stroke-linecap="round"/>' +
  '<path d="M10.8 13.2 L10.5 15.6 L10.8 18.4" fill="none" stroke="#334155" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<path d="M11.6 13.3 L13.1 15.1 L11.1 15.9" fill="none" stroke="#475569" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<path d="M5.4 13.4 C6.2 10.0 9.8 9.2 13.6 10.4 C14.5 12.0 12.5 13.9 8.4 14.0 Z" fill="#e2e8f0" stroke="#334155" stroke-width="0.9" stroke-linejoin="round"/>' +
  '<path d="M5.6 13.3 C6.9 10.5 10.0 9.9 12.4 11.3 C11.3 12.9 8.4 13.7 5.6 13.3 Z" fill="#94a3b8" stroke="#334155" stroke-width="0.75" stroke-linejoin="round"/>' +
  '<path d="M12.9 10.6 C11.4 8.6 11.8 6.4 14.1 5.0" fill="none" stroke="#334155" stroke-width="2.9" stroke-linecap="round"/>' +
  '<path d="M12.9 10.6 C11.4 8.6 11.8 6.4 14.1 5.0" fill="none" stroke="#f8fafc" stroke-width="1.6" stroke-linecap="round"/>' +
  '<ellipse cx="14.5" cy="4.9" rx="2.0" ry="1.5" fill="#f8fafc" stroke="#334155" stroke-width="0.85"/>' +
  '<path d="M15.4 3.7 Q13.0 3.0 9.8 4.6 Q12.3 4.8 13.6 4.5 Z" fill="#1e293b"/>' +
  '<path d="M16.1 4.4 L21.6 5.2 L16.0 5.6 Z" fill="#f59e0b" stroke="#78350f" stroke-width="0.7" stroke-linejoin="round"/>' +
  '<circle cx="15.1" cy="4.65" r="0.55" fill="#0f172a"/>' +
  '</svg>';

export const MAP_ICON_MOKHOVETS_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
  '<ellipse cx="12.0" cy="16.0" rx="10.2" ry="5.6" fill="#15803d" stroke="#14532d" stroke-width="0.95"/>' +
  '<ellipse cx="12.0" cy="14.6" rx="10.1" ry="5.2" fill="#22c55e" stroke="#14532d" stroke-width="0.9"/>' +
  '<ellipse cx="12.0" cy="14.9" rx="7.2" ry="3.3" fill="#0ea5e9" stroke="#0369a1" stroke-width="0.9"/>' +
  '<ellipse cx="12.6" cy="15.3" rx="4.4" ry="1.8" fill="#0284c7" opacity="0.65"/>' +
  '<path d="M7.4 14.6 Q10.0 13.8 12.6 14.6 T16.6 14.6" fill="none" stroke="#e0f2fe" stroke-width="1.1" stroke-linecap="round"/>' +
  '<path d="M9.6 16.4 Q12.0 15.9 14.4 16.4" fill="none" stroke="#bae6fd" stroke-width="0.95" stroke-linecap="round"/>' +
  '<path d="M8.4 5.0 L5.8 10.6 L11.0 10.6 Z" fill="#16a34a" stroke="#14532d" stroke-width="0.85" stroke-linejoin="round"/>' +
  '<path d="M12.6 3.6 L9.6 10.2 L15.6 10.2 Z" fill="#22c55e" stroke="#14532d" stroke-width="0.85" stroke-linejoin="round"/>' +
  '<path d="M16.4 6.2 L14.2 10.8 L18.6 10.8 Z" fill="#16a34a" stroke="#14532d" stroke-width="0.8" stroke-linejoin="round"/>' +
  '</svg>';

const CUSTOM_LIST_SVGS: Readonly<Record<string, string>> = {
  tsaplino_lake: MAP_ICON_TSAPLINO_SVG,
  mokhovets_deep: MAP_ICON_MOKHOVETS_SVG,
  buzuluk_bridge: MAP_ICON_BUZULUK_BRIDGE_SVG,
  chiganak: MAP_ICON_CHIGANAK_SVG,
  chiganak_oxbow: MAP_ICON_OXBOW_SVG,
  ostroluchka_1: MAP_ICON_OSTROLUCHKA1_SVG,
};

const CUSTOM_CANVAS_PAINTERS: Readonly<Record<string, (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => void>> = {
  tsaplino_lake: drawTsaplinoHeronIcon,
  mokhovets_deep: drawMokhovetsLakeIcon,
  buzuluk_bridge: drawBuzulukBridgeIcon,
  chiganak: drawChiganakCattailIcon,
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
