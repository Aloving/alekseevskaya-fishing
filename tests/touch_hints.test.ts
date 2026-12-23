import { afterEach, describe, expect, it, vi } from 'vitest';
import { touchify } from '../src/ui/hud/touchHints';

function mockMedia(matches: boolean): void {
  vi.resetModules();
  vi.stubGlobal('window', { matchMedia: () => ({ matches }) });
}

describe('touchify', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps desktop text untouched', async () => {
    mockMedia(false);
    const mod = await import('../src/ui/hud/touchHints');
    expect(mod.touchify('Подсечь [Space]')).toBe('Подсечь [Space]');
  });

  it('strips hotkey hints on touch devices but keeps slot digits', async () => {
    mockMedia(true);
    const mod = await import('../src/ui/hud/touchHints');
    expect(mod.touchify('Подсечь [Space]')).toBe('Подсечь');
    expect(mod.touchify('🥣 Прикорм [B]')).toBe('🥣 Прикорм');
    expect(mod.touchify('[Слот 1] ЕСТЬ! Удерживайте [G] или ЛКМ чтобы тянуть!')).toBe(
      '[Слот 1] ЕСТЬ! Удерживайте «Тянуть»!',
    );
    expect(mod.touchify('[Слот 1] ПОКЛЁВКА! Жмите [Space] или подсекайте!')).toBe('[Слот 1] ПОКЛЁВКА! Подсекайте!');
    expect(mod.touchify('Жмите «Отстрел» [Space] или «Отцеп»!')).toBe('Жмите «Отстрел» или «Отцеп»!');
    expect(mod.touchify('[1]')).toBe('[1]');
  });

  it('exports touchify', () => {
    expect(typeof touchify).toBe('function');
  });
});
