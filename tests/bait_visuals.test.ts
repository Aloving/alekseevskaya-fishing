import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/catalogs';
import { renderBaitDishSvg, renderBaitVisual } from '../src/ui/hud/baitPlateArt';

const { catalogs } = loadGameData();

describe('Bait Visuals & Data-Driven Assets', () => {
  it('every configured bait image in shop_and_camping.json exists under public/', () => {
    const withImages = catalogs.shop.baits.filter((b) => Boolean(b.image));
    expect(withImages.length).toBeGreaterThanOrEqual(4);
    for (const bait of withImages) {
      const rel = bait.image!.replace(/^\.\//, '');
      const abs = join(process.cwd(), 'public', rel);
      expect(existsSync(abs), `Missing bait asset ${abs}`).toBe(true);
    }
  });

  it('renderBaitVisual uses <img> when configured and watercolor <svg> fallback otherwise', () => {
    for (const bait of catalogs.shop.baits) {
      const html = renderBaitVisual(bait, 'shop');
      if (bait.image) {
        expect(html).toContain('<img');
        expect(html).toContain(bait.image);
        expect(html).toContain('af-bait-img--shop');
      } else {
        expect(html).toContain('<svg');
        expect(html).toContain('af-bait-svg--shop');
      }
      // Watercolor SVG fallback must render cleanly for every bait ID
      const svg = renderBaitDishSvg(bait.id, bait.category);
      expect(svg).toContain('<svg');
      expect(svg).toContain('viewBox="0 0 120 120"');
    }

    expect(renderBaitVisual(null, 'dish')).toContain('Пусто');
  });
});
