import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getItemName } from '../../src/core/inventory';
import { loadGameData } from '../../src/data/catalogs';
import {
  buildPresetState,
  listCatalogItems,
  loadLabPresets,
  validateLabPreset,
} from '../../src/testkit';

const data = loadGameData();
const { catalogs } = data;

describe('Test Kit integrity & production isolation guard', () => {
  it('listCatalogItems covers every shop section with unique category:itemId keys and resolved names', () => {
    const items = listCatalogItems(catalogs);
    expect(items.length).toBeGreaterThan(50);

    const keys = new Set<string>();
    for (const item of items) {
      const key = `${item.category}:${item.itemId}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
      const resolvedName = getItemName(catalogs.shop, item.category, item.itemId);
      expect(resolvedName).not.toBe(item.itemId);
    }

    const s = catalogs.shop;
    for (const r of s.rods) expect(keys.has(`rod:${r.id}`)).toBe(true);
    for (const r of s.reels) expect(keys.has(`reel:${r.id}`)).toBe(true);
    for (const l of s.lines) expect(keys.has(`line:${l.id}`)).toBe(true);
    for (const l of s.leaders) expect(keys.has(`leader:${l.id}`)).toBe(true);
    for (const f of s.floats ?? []) expect(keys.has(`float:${f.id}`)).toBe(true);
    for (const w of s.feederWeights ?? []) expect(keys.has(`feeder_weight:${w.id}`)).toBe(true);
    for (const a of s.biteAlarms ?? []) expect(keys.has(`bite_alarm:${a.id}`)).toBe(true);
    for (const g of s.feederGums ?? []) expect(keys.has(`feeder_gum:${g.id}`)).toBe(true);
    for (const h of s.hooksAndTools) {
      expect(keys.has(`${h.id.startsWith('tool_') ? 'tool' : 'hook'}:${h.id}`)).toBe(true);
    }
    for (const b of s.baits) expect(keys.has(`bait:${b.id}`)).toBe(true);
    for (const g of s.groundbaits) expect(keys.has(`groundbait:${g.id}`)).toBe(true);
    for (const f of s.campingAndFood) {
      expect(keys.has(`${f.permanentTool ? 'camp' : 'food'}:${f.id}`)).toBe(true);
    }
  });

  it('all data/lab/lab_presets.json entries pass validation and build cleanly', () => {
    const presets = loadLabPresets();
    expect(presets.length).toBeGreaterThanOrEqual(8);
    for (const preset of presets) {
      expect(validateLabPreset(preset, catalogs)).toEqual([]);
      const st = buildPresetState(preset, data);
      expect(st.player.currentNodeId).toBeTruthy();
    }
  });

  it('super_inventory preset contains every catalog item', () => {
    const preset = loadLabPresets().find((p) => p.id === 'super_inventory');
    expect(preset).toBeDefined();
    const st = buildPresetState(preset!, data);
    for (const ref of listCatalogItems(catalogs)) {
      const has = st.inventory.some(
        (i) => i.category === ref.category && i.itemId === ref.itemId && i.storedIn === 'backpack' && i.quantity > 0,
      );
      expect(has, `missing ${ref.category}:${ref.itemId}`).toBe(true);
    }
  });

  it('production code never imports testkit or lab modules, and vite.config.ts excludes lab.html', () => {
    const walkTs = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkTs(full));
        else if (entry.name.endsWith('.ts')) out.push(full);
      }
      return out;
    };

    const prodFiles = [
      join(process.cwd(), 'src', 'main.ts'),
      join(process.cwd(), 'src', 'embed.ts'),
      ...walkTs(join(process.cwd(), 'src', 'app')),
      ...walkTs(join(process.cwd(), 'src', 'ui')),
      ...walkTs(join(process.cwd(), 'src', 'core')),
      ...walkTs(join(process.cwd(), 'src', 'session')),
      ...walkTs(join(process.cwd(), 'src', 'renderer')),
      ...walkTs(join(process.cwd(), 'src', 'map')),
      ...walkTs(join(process.cwd(), 'src', 'audio')),
      ...walkTs(join(process.cwd(), 'src', 'multiplayer')),
      ...walkTs(join(process.cwd(), 'src', 'data')),
      ...walkTs(join(process.cwd(), 'server')),
    ];

    const violations: string[] = [];
    for (const file of prodFiles) {
      const src = readFileSync(file, 'utf8');
      if (/from\s+['"][^'"]*(?:testkit|\/lab\/|^\.\/lab\/|data\/lab)/.test(src)) {
        violations.push(file);
      }
    }
    expect(violations).toEqual([]);

    const viteCfg = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(viteCfg).not.toContain('lab.html');

    const dockerIgnore = readFileSync(join(process.cwd(), '.dockerignore'), 'utf8');
    expect(dockerIgnore).toContain('data/lab');
    expect(dockerIgnore).toContain('lab.html');
  });
});
