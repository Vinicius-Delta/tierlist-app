import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildDefaultWrappedConfigs,
  renderFullBoardCanvas,
  renderWrappedCardCanvas,
} from '@/lib/exportJpg';
import { computeWrappedStats } from '@/lib/wrappedStats';
import type { TierList } from '@/types';

interface RecordedDraw {
  fillRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }>;
  fillTexts: Array<{ text: string; x: number; y: number; font: string; fillStyle: string }>;
}

function stubMockCanvas(): RecordedDraw {
  const recorded: RecordedDraw = { fillRects: [], fillTexts: [] };

  const makeCtx = () => {
    const state = {
      fillStyle: '#000000',
      strokeStyle: '#000000',
      font: '16px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      lineWidth: 1,
      globalAlpha: 1,
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetY: 0,
    };

    return new Proxy(state, {
      get(target, prop) {
        if (prop in target) return target[prop as keyof typeof target];
        if (prop === 'fillRect') {
          return (x: number, y: number, w: number, h: number) => {
            recorded.fillRects.push({ x, y, w, h, fillStyle: String(target.fillStyle) });
          };
        }
        if (prop === 'fillText') {
          return (text: string, x: number, y: number) => {
            recorded.fillTexts.push({
              text,
              x,
              y,
              font: target.font,
              fillStyle: String(target.fillStyle),
            });
          };
        }
        if (prop === 'measureText') {
          return (text: string) => {
            const match = /(\d+(?:\.\d+)?)px/.exec(target.font);
            const size = match ? Number(match[1]) : 16;
            return { width: text.length * size * 0.56 };
          };
        }
        if (prop === 'createLinearGradient') {
          return () => ({ addColorStop: () => {} });
        }
        return () => {};
      },
      set(target, prop, value) {
        (target as Record<string, unknown>)[String(prop)] = value;
        return true;
      },
    });
  };

  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => makeCtx(),
    }),
  });

  return recorded;
}

function makeCustomList(): TierList {
  return {
    id: 'list-custom',
    name: '2026 Sci-Fi Favorites',
    bucket: 'movies',
    paletteId: 'editorial-pop',
    items: {
      tt1: {
        imdbId: 'tt1',
        title: 'Arrival',
        year: 2016,
        titleType: 'movie',
        genres: ['Sci-Fi', 'Drama'],
        rating: 7.9,
        posterState: 'missing',
      },
    },
    tiers: [
      { id: 't1', label: 'Masterpiece', subtitle: 'All-time', color: '#ff5c1a', itemIds: ['tt1'] },
      { id: 't2', label: 'Guilty Pleasure', subtitle: 'Fun', color: '#dfb422', itemIds: [] },
      { id: 't3', label: 'F', subtitle: 'Skip', color: '#0d0d0d', itemIds: [] },
    ],
    pool: [],
    updatedAt: 1700000000000,
  };
}

describe('exportJpg custom tier and list name rendering', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('widens Full Board JPG label column and keeps custom tier labels >= 24px', async () => {
    const recorded = stubMockCanvas();
    const list = makeCustomList();

    await renderFullBoardCanvas(list, {
      includeSubtitles: true,
      includeCaptions: false,
      includePool: false,
      includeFooter: true,
    });

    const topTierRect = recorded.fillRects.find((r) => r.fillStyle === '#ff5c1a');
    expect(topTierRect).toBeDefined();
    expect(topTierRect!.w).toBeGreaterThanOrEqual(195);
    expect(topTierRect!.w).toBeLessThanOrEqual(256);

    const masterpieceDraw = recorded.fillTexts.find((t) => t.text === 'Masterpiece');
    expect(masterpieceDraw).toBeDefined();
    const fontPx = Number(/(\d+)px/.exec(masterpieceDraw!.font)?.[1] ?? 0);
    expect(fontPx).toBeGreaterThanOrEqual(26);

    const subDraw = recorded.fillTexts.find((t) => t.text === 'All-time');
    expect(subDraw).toBeDefined();
    const subPx = Number(/(\d+(?:\.\d+)?)px/.exec(subDraw!.font)?.[1] ?? 0);
    expect(subPx).toBeGreaterThanOrEqual(14);
  });

  it('widens Wrapped Card 5 label column and keeps custom tier labels >= 26px', async () => {
    const recorded = stubMockCanvas();
    const list = makeCustomList();
    const stats = computeWrappedStats(list);
    const configs = buildDefaultWrappedConfigs(list, stats);
    const c5 = configs.find((c) => c.id === 'c5')!;

    await renderWrappedCardCanvas(list, stats, c5, 3, 3);

    const topTierRect = recorded.fillRects.find((r) => r.fillStyle === '#ff5c1a');
    expect(topTierRect).toBeDefined();
    expect(topTierRect!.w).toBeGreaterThanOrEqual(155);
    expect(topTierRect!.w).toBeLessThanOrEqual(198);

    const masterpieceDraw = recorded.fillTexts.find((t) => t.text === 'Masterpiece');
    expect(masterpieceDraw).toBeDefined();
    const fontPx = Number(/(\d+)px/.exec(masterpieceDraw!.font)?.[1] ?? 0);
    expect(fontPx).toBeGreaterThanOrEqual(26);
  });

  it('promotes list.name into the #0e0e0e header band on Wrapped Cover (c1)', async () => {
    const recorded = stubMockCanvas();
    const list = makeCustomList();
    const stats = computeWrappedStats(list);
    const configs = buildDefaultWrappedConfigs(list, stats);
    const c1 = configs.find((c) => c.id === 'c1')!;

    expect(c1.subcopy).toBe('github.com/Vinicius-Delta/tierlist-app');

    await renderWrappedCardCanvas(list, stats, c1, 1, 3);

    const headerRect = recorded.fillRects.find(
      (r) => r.x === 0 && r.y === 0 && r.w === 1080 && r.fillStyle === '#0e0e0e'
    );
    expect(headerRect).toBeDefined();

    const titleDraw = recorded.fillTexts.find((t) => t.text === '2026 Sci-Fi Favorites');
    expect(titleDraw).toBeDefined();
    expect(titleDraw!.fillStyle).toBe('#f6f4ee');
    expect(titleDraw!.y).toBeLessThan(headerRect!.h);
    const fontPx = Number(/(\d+)px/.exec(titleDraw!.font)?.[1] ?? 0);
    expect(fontPx).toBeGreaterThanOrEqual(40);
  });
});
