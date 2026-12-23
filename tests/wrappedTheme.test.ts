import { describe, expect, it } from 'vitest';
import {
  createDefaultTiers,
  getPaletteById,
  mapPaletteColors,
  pickContrastInk,
  pickDarkSurfaceAccent,
  resolveWrappedTheme,
} from '@/lib/palettes';
import type { Tier, TierList } from '@/types';

function makeTier(label: string, color: string, id = label): Tier {
  return { id, label, color, itemIds: [] };
}

function makeList(tiers: Tier[], paletteId?: string): Pick<TierList, 'tiers' | 'paletteId'> {
  return { tiers, paletteId };
}

describe('resolveWrappedTheme', () => {
  it('derives swatches, topColor, accentColors, and hotTakeColor from live tiers', () => {
    const tiers = [
      makeTier('S', '#112233'),
      makeTier('A', '#44aa88'),
      makeTier('B', '#ffe082'),
      makeTier('C', '#c8ff3d'),
      makeTier('D', '#991144'),
      makeTier('F', '#0d0d0d'),
      makeTier('G', '#ffffff'),
    ];
    const theme = resolveWrappedTheme(makeList(tiers, 'editorial-pop'), 4);

    expect(theme.swatches).toEqual([
      '#112233',
      '#44aa88',
      '#ffe082',
      '#c8ff3d',
      '#991144',
      '#0d0d0d',
    ]);
    expect(theme.topColor).toBe('#112233');
    expect(theme.top).toEqual({ bg: '#112233', fg: '#f6f4ee' });
    expect(theme.accentColors).toEqual(['#112233', '#44aa88', '#ffe082', '#c8ff3d']);
    expect(theme.hotTakeColor).toBe('#991144');
    expect(theme.hotTake).toEqual({ bg: '#991144', fg: '#f6f4ee' });
  });

  it('reflects preset palettes mapped onto tiers', () => {
    const preset = getPaletteById('sunset');
    const colors = mapPaletteColors('sunset', 6);
    const tiers = createDefaultTiers('t').map((t, i) => ({ ...t, color: colors[i] }));

    const theme = resolveWrappedTheme(makeList(tiers, 'sunset'), 5);

    expect(theme.swatches).toEqual([...preset.colors]);
    expect(theme.topColor).toBe('#ffe082');
    expect(theme.top).toEqual({ bg: '#ffe082', fg: '#111111' });
    expect(theme.accentColors).toEqual(['#ffe082', '#ff9e3d', '#ff5636', '#d63675']);
    expect(theme.hotTakeColor).toBe('#1b1d3d');
    expect(theme.hotTake).toEqual({ bg: '#1b1d3d', fg: '#f6f4ee' });
  });

  it('pads accentColors from getPaletteById(list.paletteId) when fewer than 4 tiers exist', () => {
    const preset = getPaletteById('verdict');
    const twoTiers = [makeTier('Top', '#f5c71a'), makeTier('Low', '#dc2646')];

    const theme = resolveWrappedTheme(makeList(twoTiers, 'verdict'), 1);

    expect(theme.swatches).toEqual(['#f5c71a', '#dc2646']);
    expect(theme.accentColors).toHaveLength(4);
    expect(theme.accentColors[0]).toBe('#f5c71a');
    expect(theme.accentColors[1]).toBe('#dc2646');
    // Padded slots come from verdict preset colors without repeating #f5c71a / #dc2646
    expect(preset.colors).toContain(theme.accentColors[2]);
    expect(preset.colors).toContain(theme.accentColors[3]);
    expect(new Set(theme.accentColors).size).toBe(4);
    expect(theme.hotTakeColor).toBe('#dc2646');
  });

  it('falls back gracefully when board has 0 tiers or missing hotTakeTierIndex', () => {
    const preset = getPaletteById('electric');
    const theme = resolveWrappedTheme(makeList([], 'electric'), null);

    expect(theme.swatches).toEqual([...preset.colors]);
    expect(theme.topColor).toBe(preset.accent);
    expect(theme.accentColors).toEqual(preset.colors.slice(0, 4));
    expect(theme.hotTakeColor).toBe(preset.accent);
  });

  it('selects dark #111111 ink on bright colors and light #f6f4ee ink on dark colors', () => {
    expect(pickContrastInk('#ffe082')).toBe('#111111');
    expect(pickContrastInk('#c8ff3d')).toBe('#111111');
    expect(pickContrastInk('#0d0d0d')).toBe('#f6f4ee');
    expect(pickContrastInk('#1b1d3d')).toBe('#f6f4ee');

    const tiers = [makeTier('S', '#c8ff3d'), makeTier('A', '#1b1d3d')];
    const theme = resolveWrappedTheme(makeList(tiers, 'editorial-pop'), 1);
    expect(theme.accents[0]).toEqual({ bg: '#c8ff3d', fg: '#111111' });
    expect(theme.accents[1]).toEqual({ bg: '#1b1d3d', fg: '#f6f4ee' });
    expect(theme.hotTake).toEqual({ bg: '#1b1d3d', fg: '#f6f4ee' });
  });

  it('keeps dark-surface accent legible when top tier is dark', () => {
    expect(pickDarkSurfaceAccent('#ff5c1a', ['#ff5c1a', '#dfb422'])).toBe('#ff5c1a');
    expect(pickDarkSurfaceAccent('#0d8a55', ['#0d8a55', '#7ccf2e', '#f5c71a'])).toBe('#f5c71a');
    expect(pickDarkSurfaceAccent('#0d0d0d', ['#0d0d0d', '#1b1d3d'])).toBe('#f6f4ee');
  });
});
