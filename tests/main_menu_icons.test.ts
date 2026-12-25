import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MENU_ICON_ADMIN_SVG,
  MENU_ICON_PROFILE_SVG,
  MENU_ICON_UPDATES_SVG,
  MENU_ICON_WALLET_SVG,
  MENU_TILE_ICONS,
} from '../src/ui/screens/mainMenuIcons';

describe('Main Menu icons', () => {
  it('provides inline SVG pictograms for all 9 menu tile icon keys', () => {
    const entries = Object.entries(MENU_TILE_ICONS);
    expect(entries.length).toBe(9);
    for (const [key, svg] of entries) {
      expect(svg, `Invalid SVG for ${key}`).toContain('<svg');
      expect(svg, `Missing class for ${key}`).toContain('af-wood-tile-svg');
      expect(/\p{Extended_Pictographic}/u.test(svg)).toBe(false);
    }
  });

  it('uses inline SVGs for top-bar pills and avoids OS-dependent emoji in MainMenuScreen', () => {
    for (const svg of [MENU_ICON_UPDATES_SVG, MENU_ICON_PROFILE_SVG, MENU_ICON_WALLET_SVG, MENU_ICON_ADMIN_SVG]) {
      expect(svg).toContain('<svg');
    }
    const src = readFileSync(join(process.cwd(), 'src', 'ui', 'screens', 'mainMenuScreen.ts'), 'utf8');
    expect(/\p{Extended_Pictographic}/u.test(src)).toBe(false);
  });
});
