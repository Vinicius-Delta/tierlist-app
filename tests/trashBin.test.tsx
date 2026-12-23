import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDefaultTiers } from '@/lib/palettes';
import { computeWrappedStats } from '@/lib/wrappedStats';
import type { TierList } from '@/types';

const defaultTiers = createDefaultTiers('editorial');
defaultTiers[0].itemIds = ['tt1'];

const baseList: TierList = {
  id: 'list-1',
  name: 'Movies',
  bucket: 'movies',
  paletteId: 'editorial',
  items: {
    tt1: {
      imdbId: 'tt1',
      title: 'Alpha',
      year: 2020,
      titleType: 'Movie',
      genres: ['Drama'],
      rating: 8.2,
      posterState: 'missing',
    },
    tt2: {
      imdbId: 'tt2',
      title: 'Beta',
      year: 2021,
      titleType: 'Movie',
      genres: ['Sci-Fi'],
      rating: 7.1,
      posterState: 'missing',
    },
  },
  tiers: defaultTiers,
  pool: ['tt2'],
  trash: [
    {
      item: {
        imdbId: 'tt3',
        title: 'Trashed Tier Item',
        year: 1999,
        titleType: 'Movie',
        genres: ['Action'],
        posterState: 'missing',
      },
      removedAt: 100,
      fromTierId: defaultTiers[0].id,
    },
    {
      item: {
        imdbId: 'tt4',
        title: 'Trashed Pool Item',
        year: 2005,
        titleType: 'Movie',
        genres: ['Comedy'],
        posterState: 'missing',
      },
      removedAt: 90,
    },
    {
      item: {
        imdbId: 'tt5',
        title: 'Trashed Deleted Tier Item',
        year: 2010,
        titleType: 'Movie',
        genres: ['Horror'],
        posterState: 'missing',
      },
      removedAt: 80,
      fromTierId: 'deleted-tier-id',
    },
  ],
  updatedAt: 1,
};

const mockStoreState = {
  lists: [baseList],
  order: ['list-1'],
  activeId: 'list-1',
  selectedItemId: 'tt1',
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

import { shouldTriggerDeleteShortcut } from '@/App';
import { resolveBoardDragAction } from '@/components/Board';
import { ItemDetail } from '@/components/ItemDetail';
import { Pool } from '@/components/Pool';
import { TrashDialog } from '@/components/TrashDialog';

describe('title trash bin UI and shortcuts', () => {
  it('ignores drag-over on trash and triggers trash only on drag-end', () => {
    expect(resolveBoardDragAction('over', 'tt1', 'trash')).toBe('ignore');
    expect(resolveBoardDragAction('end', 'tt1', 'trash')).toBe('trash');
    expect(resolveBoardDragAction('over', 'tt1', 'pool')).toBe('move');
    expect(resolveBoardDragAction('end', 'tt1', null)).toBe('ignore');
  });

  it('renders Trash (N) button in Pool and Remove button in ItemDetail', () => {
    const poolHtml = renderToStaticMarkup(
      <Pool
        poolIds={baseList.pool}
        itemsMap={baseList.items}
        selectedItemId="tt2"
        onSelectItem={() => {}}
        trashCount={baseList.trash?.length ?? 0}
        onOpenTrash={() => {}}
      />
    );
    expect(poolHtml).toContain('class="pool-trash-btn has-items"');
    expect(poolHtml).toContain('aria-label="Trash bin (3)"');
    expect(poolHtml).toContain('<span>Trash</span><em>3</em>');

    const detailHtml = renderToStaticMarkup(<ItemDetail list={baseList} />);
    expect(detailHtml).toContain('>Remove</button>');
  });

  it('renders TrashDialog with origin badges, Restore, Delete permanently, Empty trash, and empty state', () => {
    const fullHtml = renderToStaticMarkup(<TrashDialog list={baseList} onClose={() => {}} />);
    expect(fullHtml).toContain('Trash Bin · Movies');
    expect(fullHtml).toContain('(3)');
    expect(fullHtml).toContain('Trashed Tier Item');
    expect(fullHtml).toContain('From tier S');
    expect(fullHtml).toContain('Trashed Pool Item');
    expect(fullHtml).toContain('From unranked pool');
    expect(fullHtml).toContain('Trashed Deleted Tier Item');
    expect(fullHtml).toContain('Original tier removed · restores to unranked pool');
    expect(fullHtml).toContain('>Restore</button>');
    expect(fullHtml).toContain('>Delete permanently</button>');
    expect(fullHtml).toContain('>Empty trash</button>');

    const emptyList: TierList = { ...baseList, trash: [] };
    const emptyHtml = renderToStaticMarkup(<TrashDialog list={emptyList} onClose={() => {}} />);
    expect(emptyHtml).toContain('Trash is empty.');
    expect(emptyHtml).not.toContain('Empty trash');
  });

  it('excludes trashed titles from wrappedStats totals', () => {
    const stats = computeWrappedStats(baseList);
    expect(stats.totalCount).toBe(2);
    expect(stats.rankedCount).toBe(1);
  });

  it('guards Delete keyboard shortcut against inputs, modals, lightbox, wrapped view, and modifiers', () => {
    const base = {
      key: 'Delete',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: { tagName: 'DIV', isContentEditable: false } as unknown as EventTarget,
      modalOpen: false,
      lightboxOpen: false,
      viewMode: 'board' as const,
      activeId: 'list-1',
      selectedItemId: 'tt1',
    };

    expect(shouldTriggerDeleteShortcut(base)).toBe(true);
    expect(shouldTriggerDeleteShortcut({ ...base, key: 'Backspace' })).toBe(false);
    expect(shouldTriggerDeleteShortcut({ ...base, ctrlKey: true })).toBe(false);
    expect(shouldTriggerDeleteShortcut({ ...base, modalOpen: true })).toBe(false);
    expect(shouldTriggerDeleteShortcut({ ...base, lightboxOpen: true })).toBe(false);
    expect(shouldTriggerDeleteShortcut({ ...base, viewMode: 'wrapped' })).toBe(false);
    expect(shouldTriggerDeleteShortcut({ ...base, selectedItemId: null })).toBe(false);
    expect(
      shouldTriggerDeleteShortcut({
        ...base,
        target: { tagName: 'INPUT', isContentEditable: false } as unknown as EventTarget,
      })
    ).toBe(false);
    expect(
      shouldTriggerDeleteShortcut({
        ...base,
        target: { tagName: 'TEXTAREA', isContentEditable: false } as unknown as EventTarget,
      })
    ).toBe(false);
    expect(
      shouldTriggerDeleteShortcut({
        ...base,
        target: { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget,
      })
    ).toBe(false);
  });
});
