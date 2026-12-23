/**
 * Touch-aware text helpers: on phones/tablets there is no keyboard, so hotkey hints
 * like `[Space]`, `[G]`, `[H]`, `[X]` only add visual noise to buttons, banners and the event feed.
 * Desktop text is left untouched.
 */

const TOUCH_QUERY = '(pointer: coarse), (max-width: 820px)';
let touchMql: MediaQueryList | null = null;

export function isTouchUi(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  touchMql ??= window.matchMedia(TOUCH_QUERY);
  return touchMql.matches;
}

/** One hotkey token: `[Space]`, `[G]`, `[Q / −]` (slot digits like `[1]` and `[Слот 1]` are kept). */
const KEY = String.raw`\[(?:Space|[A-Z](?:\s*\/\s*[A-Z−+-])*)\]`;

const PHRASE_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [new RegExp(String.raw`${KEY}\s*или\s*ЛКМ`, 'g'), '«Тянуть»'],
  [new RegExp(String.raw`Жмите\s*${KEY}\s*или\s*подсекайте`, 'g'), 'Подсекайте'],
  [new RegExp(String.raw`${KEY}\s*\/\s*ЛКМ`, 'g'), '«Тянуть»'],
  [new RegExp(String.raw`\s*${KEY}(?:\s*\/\s*${KEY})+`, 'g'), ''],
  [new RegExp(String.raw`\s*${KEY}`, 'g'), ''],
  [/(«Тянуть»)\s+чтобы\s+тянуть/g, '$1'],
  [/\s+([!.,?:;])/g, '$1'],
  [/ {2,}/g, ' '],
];

/** Removes keyboard hints from a label / message when the UI is in touch mode. */
export function touchify(text: string): string {
  if (!isTouchUi()) return text;
  return PHRASE_RULES.reduce((acc, [re, to]) => acc.replace(re, to), text);
}

/** Pick a dedicated touch phrasing when available, otherwise the desktop one. */
export function pickHint(desktop: string, touch: string): string {
  return isTouchUi() ? touch : desktop;
}

/** Assign textContent only when it changed (avoids needless DOM churn under a pressed finger). */
export function setTextIfChanged(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
