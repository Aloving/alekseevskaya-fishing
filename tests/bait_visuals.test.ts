import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getWeeklyBounties } from '../src/core/bounties';
import { loadGameData } from '../src/data/catalogs';
import { renderFishVisual } from '../src/ui/fishArt';
import { renderBaitDishSvg, renderBaitVisual } from '../src/ui/hud/baitPlateArt';
import { renderShopItemArt } from '../src/ui/shopArt';

const { catalogs } = loadGameData();

function assertPublicAssetExists(imagePath: string | undefined, label: string): void {
  expect(imagePath, `Missing image field for ${label}`).toBeTruthy();
  const rel = imagePath!.replace(/^\.\//, '');
  const abs = join(process.cwd(), 'public', rel);
  expect(existsSync(abs), `Missing asset file ${abs} for ${label}`).toBe(true);
}

describe('Visuals & Data-Driven Assets', () => {
  it('every fish species in species_14_catalog.json has an existing image under public/', () => {
    expect(catalogs.species.length).toBe(16);
    expect(catalogs.speciesMap['burbot']?.name).toBe('Налим');
    expect(catalogs.speciesMap['catfish']?.name).toBe('Сом');
    for (const sp of catalogs.species) {
      assertPublicAssetExists(sp.image, `species:${sp.id}`);
      const html = renderFishVisual(sp, sp.id);
      expect(html).toContain('<img');
      expect(html).toContain(sp.image!);
    }
  });

  it('every bait and shop item in shop_and_camping.json has an existing image under public/', () => {
    assertPublicAssetExists(
      catalogs.shop.dailyStarterKit.grantRodIfNoneWorking.image,
      'dailyStarterKit:rod',
    );
    expect(catalogs.shop.dailyStarterKit.kits?.length).toBe(2);
    for (const kit of catalogs.shop.dailyStarterKit.kits ?? []) {
      assertPublicAssetExists(
        kit.grantRodIfNoneWorking.image,
        `dailyStarterKit:${kit.id}:rod`,
      );
    }
    for (const rod of catalogs.shop.rods) {
      assertPublicAssetExists(rod.image, `rod:${rod.id}`);
      expect(renderShopItemArt('rod', rod.id, rod.image, rod.name)).toContain(rod.image!);
    }
    for (const reel of catalogs.shop.reels) {
      assertPublicAssetExists(reel.image, `reel:${reel.id}`);
      expect(renderShopItemArt('reel', reel.id, reel.image, reel.name)).toContain(reel.image!);
    }
    for (const line of catalogs.shop.lines) {
      assertPublicAssetExists(line.image, `line:${line.id}`);
      expect(renderShopItemArt('line', line.id, line.image, line.name)).toContain(line.image!);
    }
    for (const leader of catalogs.shop.leaders) {
      assertPublicAssetExists(leader.image, `leader:${leader.id}`);
      expect(renderShopItemArt('leader', leader.id, leader.image, leader.name)).toContain(leader.image!);
    }
    for (const ht of catalogs.shop.hooksAndTools) {
      assertPublicAssetExists(ht.image, `hookOrTool:${ht.id}`);
      const cat = ht.id.startsWith('tool_') ? 'tool' : 'hook';
      expect(renderShopItemArt(cat, ht.id, ht.image, ht.name)).toContain(ht.image!);
    }
    for (const gb of catalogs.shop.groundbaits) {
      assertPublicAssetExists(gb.image, `groundbait:${gb.id}`);
      expect(renderShopItemArt('groundbait', gb.id, gb.image, gb.name)).toContain(gb.image!);
    }
    for (const item of catalogs.shop.campingAndFood) {
      assertPublicAssetExists(item.image, `campingAndFood:${item.id}`);
      const cat = item.permanentTool ? 'camp' : 'food';
      expect(renderShopItemArt(cat, item.id, item.image, item.name)).toContain(item.image!);
    }
    expect(catalogs.shop.baits.length).toBeGreaterThanOrEqual(27);
    for (const bait of catalogs.shop.baits) {
      assertPublicAssetExists(bait.image, `bait:${bait.id}`);
    }
    for (const fl of catalogs.shop.floats ?? []) {
      assertPublicAssetExists(fl.image, `float:${fl.id}`);
      expect(renderShopItemArt('float', fl.id, fl.image, fl.name)).toContain(fl.image!);
      expect(renderShopItemArt('float', fl.id, undefined, fl.name)).toContain('<svg');
    }
    for (const fw of catalogs.shop.feederWeights ?? []) {
      assertPublicAssetExists(fw.image, `feeder_weight:${fw.id}`);
      expect(renderShopItemArt('feeder_weight', fw.id, fw.image, fw.name)).toContain(fw.image!);
      expect(renderShopItemArt('feeder_weight', fw.id, undefined, fw.name)).toContain('<svg');
    }
    for (const al of catalogs.shop.biteAlarms ?? []) {
      assertPublicAssetExists(al.image, `bite_alarm:${al.id}`);
      expect(renderShopItemArt('bite_alarm', al.id, al.image, al.name)).toContain(al.image!);
      expect(renderShopItemArt('bite_alarm', al.id, undefined, al.name)).toContain('<svg');
    }
    for (const gm of catalogs.shop.feederGums ?? []) {
      assertPublicAssetExists(gm.image, `feeder_gum:${gm.id}`);
      expect(renderShopItemArt('feeder_gum', gm.id, gm.image, gm.name)).toContain(gm.image!);
      expect(renderShopItemArt('feeder_gum', gm.id, undefined, gm.name)).toContain('<svg');
    }
  });

  it('renderBaitVisual uses <img> when configured and watercolor <svg> fallback otherwise', () => {
    for (const bait of catalogs.shop.baits) {
      const html = renderBaitVisual(bait, 'shop');
      expect(html).toContain('<img');
      expect(html).toContain(bait.image!);
      expect(html).toContain('af-bait-img--shop');
      // Watercolor SVG fallback must still render cleanly for every bait ID
      const svg = renderBaitDishSvg(bait.id, bait.category);
      expect(svg).toContain('<svg');
      expect(svg).toContain('viewBox="0 0 120 120"');
    }

    expect(renderBaitVisual(null, 'dish')).toContain('Пусто');
  });

  it('weekly bounty board orders all map to existing fish previews rendered via renderFishVisual + hydrateArtFrames', () => {
    // Check 6 consecutive weeks so every slot pool entry is covered
    for (let week = 0; week < 6; week++) {
      const orders = getWeeklyBounties(1 + week * 7);
      expect(orders.length).toBe(5);
      for (const order of orders) {
        const sp = catalogs.speciesMap[order.speciesId];
        expect(sp, `Missing species ${order.speciesId} for bounty ${order.id}`).toBeDefined();
        assertPublicAssetExists(sp?.image, `bounty:${order.id}:${order.speciesId}`);
        const preview = renderFishVisual(sp, order.speciesId, 86);
        expect(preview).toContain('data-af-asset=');
        expect(preview).toContain(sp!.image!);
        expect(preview).not.toMatch(/\bon(?:load|error)=/i);
      }
    }

    const panelSrc = readFileSync(join(process.cwd(), 'src/ui/bountyBoardPanel.ts'), 'utf8');
    expect(panelSrc).toContain('renderFishVisual');
    expect(panelSrc).toContain('hydrateArtFrames');
    expect(panelSrc).toContain('rr-bounty-thumb');
  });
});
