import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_INSPECTOR_WIDTH,
  LAYOUT_PREFS_KEY,
  MAX_INSPECTOR_WIDTH,
  MIN_INSPECTOR_WIDTH,
  computeResizedInspectorWidth,
} from '@/lib/layoutPrefs';
import { createDefaultTiers } from '@/lib/palettes';
import type { TierList } from '@/types';

const sampleList: TierList = {
  id: 'list-1',
  name: 'Movies',
  bucket: 'movies',
  paletteId: 'editorial',
  items: {
    tt0000001: {
      imdbId: 'tt0000001',
      title: 'Sample Film',
      year: 2024,
      titleType: 'Movie',
      genres: ['Drama'],
      posterState: 'missing',
    },
  },
  tiers: createDefaultTiers('editorial'),
  pool: ['tt0000001'],
  updatedAt: 1,
};

const mockStoreState = {
  lists: [sampleList],
  order: ['list-1'],
  activeId: 'list-1',
  selectedItemId: 'tt0000001',
  hydrated: true,
  saveStatus: 'saved' as const,
  hydrate: () => {},
  setSaveStatus: () => {},
  importLists: () => {},
  addList: () => 'list-2',
  renameList: () => {},
  closeList: () => {},
  deleteList: () => {},
  setActive: () => {},
  setSelectedItem: () => {},
  reorderTabs: () => {},
  moveItem: () => {},
  moveItemToList: () => {},
  trashItem: () => {},
  restoreTrashedItem: () => {},
  deleteTrashedItem: () => {},
  emptyTrash: () => {},
  applyPosterUpdate: () => {},
  applyTmdbIdentity: () => {},
  renameTier: () => {},
  recolorTier: () => {},
  applyPalette: () => {},
  addTier: () => {},
  removeTier: () => {},
  reorderTiers: () => {},
  resetTiers: () => {},
};

vi.mock('@/store/library', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/store/library')>();
  const useLibraryStore = Object.assign(
    (selector: (s: typeof mockStoreState) => unknown) => selector(mockStoreState),
    {
      getState: () => mockStoreState,
      getInitialState: () => mockStoreState,
      setState: () => {},
      subscribe: () => () => {},
    }
  );
  return {
    ...actual,
    useLibraryStore,
  };
});

import { App } from '@/App';
import { applyPoolPanelWheel, normalizeWheelDelta } from '@/components/Pool';

describe('workspace horizontal split', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('computes non-collapsible inspector widths on divider drag', () => {
    expect(computeResizedInspectorWidth(DEFAULT_INSPECTOR_WIDTH, 800, 700, 1440)).toBe(452);
    expect(computeResizedInspectorWidth(DEFAULT_INSPECTOR_WIDTH, 800, 1000, 1440)).toBe(
      MIN_INSPECTOR_WIDTH
    );
    expect(computeResizedInspectorWidth(DEFAULT_INSPECTOR_WIDTH, 800, 200, 1024)).toBe(512);
    expect(computeResizedInspectorWidth(DEFAULT_INSPECTOR_WIDTH, 800, 200, 1440)).toBe(
      MAX_INSPECTOR_WIDTH
    );
  });

  it('renders resizable grid columns, vertical separator, and poster scale restored from localStorage', () => {
    vi.stubGlobal('window', {
      innerWidth: 1440,
      localStorage: {
        getItem: (key: string) =>
          key === LAYOUT_PREFS_KEY
            ? JSON.stringify({ inspectorWidth: 420, posterScale: 1.4 })
            : null,
        setItem: () => {},
      },
    });

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('--poster-scale:1.4');
    expect(html).toContain('grid-template-columns:minmax(0, 1fr) 6px 420px');
    expect(html).toContain('role="separator"');
    expect(html).toContain('aria-orientation="vertical"');
    expect(html).toContain('aria-valuenow="420"');
    expect(html).toContain('aria-label="Poster scale"');
    expect(html).toContain('>140%</button>');
    expect(html).toContain('class="inspector-poster"');
  });

  it('parameterizes board/pool poster tiles via CSS vars while keeping inspector poster fixed', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../src/styles.css'), 'utf8');

    expect(css).toContain('--poster-w: calc(52px * var(--poster-scale, 1));');
    expect(css).toContain('--poster-h: calc(78px * var(--poster-scale, 1));');
    expect(css).toContain('grid-template-rows: minmax(0, 1fr) auto;');
    expect(css).toContain('min-height: calc(var(--poster-h) + 28px);');
    expect(css).toMatch(/\.poster-tile\s*\{[^}]*width:\s*var\(--poster-w\);\s*height:\s*var\(--poster-h\);/);
    expect(css).toMatch(/\.inspector-poster\s*\{[^}]*width:\s*168px;\s*height:\s*252px;/);
    expect(css).toMatch(/\.tier-row\s*\{[^}]*grid-template-columns:\s*var\(--tier-label-col-w,\s*120px\)\s+minmax\(0,\s*1fr\);/);
    expect(css).toMatch(/\.tab-item\s*\{[^}]*font-size:\s*14px;[^}]*max-width:\s*340px;/);
    expect(css).toMatch(/\.tier-pick-grid\.two-col\s*\{[^}]*repeat\(2,/);
  });

  it('adapts board label column width, tier label size, and 2-col inspector picker for custom tier names', () => {
    const defaultHtml = renderToStaticMarkup(<App />);
    expect(defaultHtml).toContain('style="font-size:34px">D</span>');
    expect(defaultHtml).toContain('style="font-size:14.5px">Forgettable</span>');

    const customList: TierList = {
      ...sampleList,
      name: '2026 Sci-Fi & Neo-Noir Ranked',
      tiers: sampleList.tiers.map((t, idx) =>
        idx === 0
          ? { ...t, label: 'Masterpiece' }
          : idx === 1
            ? { ...t, label: 'ALL TIME CLASSIC' }
            : t
      ),
    };
    const originalLists = mockStoreState.lists;
    mockStoreState.lists = [customList];
    try {
      const html = renderToStaticMarkup(<App />);
      expect(html).not.toContain('--tier-label-col-w:120px');
      expect(html).toMatch(/--tier-label-col-w:(?:1[5-9]\d|20[0-4])px/);
      expect(html).toContain('style="font-size:23px">Masterpiece</span>');
      expect(html).toContain('ALL TIME<br/>CLASSIC');
      expect(html).toContain('tier-pick-grid two-col');
      expect(html).toContain('tier-pick-btn wrap-text');
    } finally {
      mockStoreState.lists = originalLists;
    }
  });

  it('translates vertical mouse-wheel deltas across the pool panel into horizontal strip scroll', () => {
    const strip = { scrollLeft: 40, scrollWidth: 1200, clientWidth: 400 };
    const preventDefault = vi.fn();

    // Pixel mode (deltaMode = 0)
    expect(
      applyPoolPanelWheel(
        { deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: false, preventDefault },
        strip
      )
    ).toBe(true);
    expect(strip.scrollLeft).toBe(160);
    expect(preventDefault).toHaveBeenCalledTimes(1);

    // Line mode (deltaMode = 1 -> * 16)
    preventDefault.mockClear();
    expect(
      applyPoolPanelWheel(
        { deltaX: 0, deltaY: 3, deltaMode: 1, ctrlKey: false, preventDefault },
        strip
      )
    ).toBe(true);
    expect(strip.scrollLeft).toBe(208);
    expect(preventDefault).toHaveBeenCalledTimes(1);

    // Page mode (deltaMode = 2 -> * clientWidth)
    expect(normalizeWheelDelta(1, 2, 400)).toBe(400);

    // Ctrl+wheel zoom is ignored
    preventDefault.mockClear();
    expect(
      applyPoolPanelWheel(
        { deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: true, preventDefault },
        strip
      )
    ).toBe(false);
    expect(strip.scrollLeft).toBe(208);
    expect(preventDefault).not.toHaveBeenCalled();

    // Native horizontal trackpad gesture (|deltaX| >= |deltaY|) is preserved
    expect(
      applyPoolPanelWheel(
        { deltaX: 80, deltaY: 20, deltaMode: 0, ctrlKey: false, preventDefault },
        strip
      )
    ).toBe(false);
    expect(strip.scrollLeft).toBe(208);
    expect(preventDefault).not.toHaveBeenCalled();

    // No-op when pool strip does not overflow horizontally
    const nonOverflowStrip = { scrollLeft: 0, scrollWidth: 400, clientWidth: 400 };
    expect(
      applyPoolPanelWheel(
        { deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: false, preventDefault },
        nonOverflowStrip
      )
    ).toBe(false);
    expect(nonOverflowStrip.scrollLeft).toBe(0);
    expect(preventDefault).not.toHaveBeenCalled();

    // Verify Pool attaches non-passive wheel listener to the whole pool-panel
    const poolSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/Pool.tsx'), 'utf8');
    expect(poolSrc).toContain("panel.addEventListener('wheel', onWheel, { passive: false })");
  });
});
