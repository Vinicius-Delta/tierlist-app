import type { Tier, TierList } from '@/types';

export interface PalettePreset {
  id: string;
  name: string;
  shortName: string;
  accent: string;
  colors: readonly string[];
}

export interface DefaultTierSpec {
  label: string;
  subtitle: string;
  color: string;
}

export const DEFAULT_TIER_SPECS: readonly DefaultTierSpec[] = [
  { label: 'S', subtitle: 'Masterpiece', color: '#ff5c1a' },
  { label: 'A', subtitle: 'Essential', color: '#dfb422' },
  { label: 'B', subtitle: 'Worth rewatching', color: '#f2b5e8' },
  { label: 'C', subtitle: 'Mixed feelings', color: '#4646ff' },
  { label: 'D', subtitle: 'Forgettable', color: '#2bb8ad' },
  { label: 'F', subtitle: 'Not for me', color: '#0d0d0d' },
];

export const PALETTE_PRESETS: readonly PalettePreset[] = [
  {
    id: 'editorial-pop',
    name: 'Editorial Pop',
    shortName: 'Editorial Pop',
    accent: '#ff5c1a',
    colors: ['#ff5c1a', '#dfb422', '#f2b5e8', '#4646ff', '#2bb8ad', '#0d0d0d'],
  },
  {
    id: 'sunset',
    name: 'Sunset Dawn-to-Dusk',
    shortName: 'Sunset',
    accent: '#ff5636',
    colors: ['#ffe082', '#ff9e3d', '#ff5636', '#d63675', '#6e36a8', '#1b1d3d'],
  },
  {
    id: 'heat',
    name: 'Thermal Signal',
    shortName: 'Thermal',
    accent: '#e63946',
    colors: ['#e63946', '#ff7a1a', '#f4c430', '#38b08f', '#3b6fd8', '#1f2433'],
  },
  {
    id: 'verdict',
    name: 'Verdict Scale',
    shortName: 'Verdict',
    accent: '#0d8a55',
    colors: ['#0d8a55', '#7ccf2e', '#f5c71a', '#ff7d29', '#dc2646', '#18181b'],
  },
  {
    id: 'podium',
    name: 'Gold to Ash',
    shortName: 'Gold to Ash',
    accent: '#f5b800',
    colors: ['#f5b800', '#e6842e', '#c45c44', '#8c636c', '#535763', '#18191c'],
  },
  {
    id: 'electric',
    name: 'Spotlight to Midnight',
    shortName: 'Spotlight',
    accent: '#c8ff3d',
    colors: ['#c8ff3d', '#2dd4bf', '#38bdf8', '#4758eb', '#472e8a', '#151521'],
  },
];

export const QUICK_SWATCHES: readonly string[] = [
  '#ff5c1a',
  '#dfb422',
  '#f2b5e8',
  '#4646ff',
  '#2bb8ad',
  '#0d0d0d',
  '#c8ff3d',
  '#ff4fa3',
  '#e63946',
  '#0d8a55',
  '#6e36a8',
  '#535763',
];

export function getPaletteById(paletteId: string | undefined): PalettePreset {
  return PALETTE_PRESETS.find((p) => p.id === paletteId) ?? PALETTE_PRESETS[0];
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) || 0;
  const g = Number.parseInt(full.slice(2, 4), 16) || 0;
  const b = Number.parseInt(full.slice(4, 6), 16) || 0;
  return [r, g, b];
}

function toHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Computes WCAG relative luminance [0..1] for a hex color.
 */
export function relativeLuminance(hex: string): number {
  const [r8, g8, b8] = parseHex(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r8) + 0.7152 * toLinear(g8) + 0.0722 * toLinear(b8);
}

/**
 * Chooses high-contrast dark (#111111) or light (#f6f4ee) ink for any tier hex color.
 */
export function pickContrastInk(hex: string): '#111111' | '#f6f4ee' {
  return relativeLuminance(hex) >= 0.25 ? '#111111' : '#f6f4ee';
}

export interface WrappedColorPair {
  bg: string;
  fg: '#111111' | '#f6f4ee';
}

export interface WrappedTheme {
  swatches: string[];
  topColor: string;
  top: WrappedColorPair;
  accentColors: [string, string, string, string];
  accents: [WrappedColorPair, WrappedColorPair, WrappedColorPair, WrappedColorPair];
  hotTakeColor: string;
  hotTake: WrappedColorPair;
  darkSurfaceAccent: string;
}

/**
 * Picks a bright accent color suitable for text on a #0e0e0e dark surface,
 * checking topColor first, then the brightest readable swatch, else #f6f4ee.
 */
export function pickDarkSurfaceAccent(topColor: string, swatches: readonly string[]): string {
  if (pickContrastInk(topColor) === '#111111') {
    return topColor;
  }
  let brightest: string | null = null;
  let maxLum = -1;
  for (const swatch of swatches) {
    if (pickContrastInk(swatch) === '#111111') {
      const lum = relativeLuminance(swatch);
      if (lum > maxLum) {
        maxLum = lum;
        brightest = swatch;
      }
    }
  }
  return brightest ?? '#f6f4ee';
}

/**
 * Derives the live Wrapped story theme from a TierList's current tiers and paletteId.
 * Falls back to the selected palette preset when fewer than 4 tiers exist.
 */
export function resolveWrappedTheme(
  list: Pick<TierList, 'tiers' | 'paletteId'>,
  hotTakeTierIndex?: number | null
): WrappedTheme {
  const preset = getPaletteById(list.paletteId);
  const tierColors = list.tiers.map((t) => t.color).filter((c) => Boolean(c));
  const swatches = tierColors.length > 0 ? tierColors.slice(0, 6) : [...preset.colors.slice(0, 6)];

  const topColor = tierColors[0] ?? preset.accent;

  const accentList: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    if (i < tierColors.length) {
      accentList.push(tierColors[i]);
    } else {
      const used = new Set(accentList.map((c) => c.toLowerCase()));
      const preferred = preset.colors[i];
      const nextUnused =
        preferred && !used.has(preferred.toLowerCase())
          ? preferred
          : preset.colors.find((c) => !used.has(c.toLowerCase())) ??
            preset.colors[i % preset.colors.length] ??
            preset.accent;
      accentList.push(nextUnused);
    }
  }

  const accentColors = accentList as [string, string, string, string];
  const accents = accentColors.map((bg) => ({
    bg,
    fg: pickContrastInk(bg),
  })) as [WrappedColorPair, WrappedColorPair, WrappedColorPair, WrappedColorPair];

  const rawHotTake =
    hotTakeTierIndex != null && hotTakeTierIndex >= 0
      ? list.tiers[hotTakeTierIndex]?.color
      : undefined;
  const hotTakeColor = rawHotTake || topColor;

  return {
    swatches,
    topColor,
    top: { bg: topColor, fg: pickContrastInk(topColor) },
    accentColors,
    accents,
    hotTakeColor,
    hotTake: { bg: hotTakeColor, fg: pickContrastInk(hotTakeColor) },
    darkSurfaceAccent: pickDarkSurfaceAccent(topColor, swatches),
  };
}

/**
 * Maps a 6-color progression palette across N tiers (1..12), preserving exact
 * palette colors when N === 6 and interpolating cleanly otherwise.
 */
export function mapPaletteColors(paletteId: string, count: number): string[] {
  const preset = getPaletteById(paletteId);
  const stops = preset.colors;
  if (count <= 0) return [];
  if (count === 1) return [stops[0]];
  if (count === stops.length) return [...stops];

  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const pos = (i / (count - 1)) * (stops.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(stops.length - 1, Math.ceil(pos));
    const t = pos - lo;
    if (lo === hi) {
      out.push(stops[lo]);
    } else {
      const [r1, g1, b1] = parseHex(stops[lo]);
      const [r2, g2, b2] = parseHex(stops[hi]);
      out.push(toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t));
    }
  }
  return out;
}

export function createDefaultTiers(idPrefix = 'tier'): Tier[] {
  return DEFAULT_TIER_SPECS.map((spec, idx) => ({
    id: `${idPrefix}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    label: spec.label,
    subtitle: spec.subtitle,
    color: spec.color,
    itemIds: [],
  }));
}
