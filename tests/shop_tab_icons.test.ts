import { describe, expect, it } from 'vitest';
import { SHOP_TABS } from '../src/ui/shopEntries';

describe('Shop category tab icons', () => {
  it('uses font-independent SVG icons for hooks and baits instead of Unicode 13 emoji', () => {
    const hooks = SHOP_TABS.find((tab) => tab.id === 'hooks');
    const baits = SHOP_TABS.find((tab) => tab.id === 'baits');
    expect(hooks?.icon).toContain('<svg');
    expect(baits?.icon).toContain('<svg');
    expect(hooks?.icon).not.toContain('🪝');
    expect(baits?.icon).not.toContain('🪱');
  });

  it('keeps all twelve shop category tabs intact including modular floats, feeder rig, and lures', () => {
    expect(SHOP_TABS.map((tab) => tab.id)).toEqual([
      'rods', 'reels', 'lines', 'leaders', 'floats', 'feeder_rig', 'hooks', 'baits', 'lures', 'groundbaits', 'food', 'camp',
    ]);
    for (const id of ['floats', 'feeder_rig', 'lures']) {
      expect(SHOP_TABS.find((t) => t.id === id)?.icon).toContain('<svg');
    }
  });
});
