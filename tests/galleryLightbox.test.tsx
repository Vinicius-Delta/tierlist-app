import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  clearGalleryCaches,
  loadGalleryList,
  seedGalleryImageBytes,
} from '@/lib/galleryCache';
import { api } from '@/lib/api';
import { createDefaultTiers } from '@/lib/palettes';
import type { GalleryImage, TierList } from '@/types';
import {
  Lightbox,
  getIndexAfterDelete,
  getNextLightboxIndex,
  type LightboxSlide,
} from '@/components/Lightbox';

const sampleList: TierList = {
  id: 'list-gallery',
  name: 'Movies',
  bucket: 'movies',
  paletteId: 'editorial',
  items: {
    tt0133093: {
      imdbId: 'tt0133093',
      title: 'The Matrix',
      year: 1999,
      titleType: 'Movie',
      genres: ['Action', 'Sci-Fi'],
      posterState: 'missing',
    },
  },
  tiers: createDefaultTiers('editorial'),
  pool: ['tt0133093'],
  updatedAt: 1,
};

const mockStoreState = {
  lists: [sampleList],
  order: ['list-gallery'],
  activeId: 'list-gallery',
  selectedItemId: 'tt0133093',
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
  applySgdbId: () => {},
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

import { ItemDetail, buildInlineGalleryPreview } from '@/components/ItemDetail';

describe('ItemDetail gallery & Lightbox', () => {
  afterEach(() => {
    clearGalleryCaches();
    vi.restoreAllMocks();
  });

  it('caps inline thumbnails to 6 slots with +N overflow count', () => {
    const seven: GalleryImage[] = Array.from({ length: 7 }, (_, i) => ({
      id: `tmdb:backdrop:/b${i}.jpg`,
      source: 'tmdb',
      kind: 'backdrop',
      filePath: `/b${i}.jpg`,
    }));

    const preview = buildInlineGalleryPreview(seven, 6);
    expect(preview.visible).toHaveLength(5);
    expect(preview.overflowCount).toBe(2);

    const exact = buildInlineGalleryPreview(seven.slice(0, 6), 6);
    expect(exact.visible).toHaveLength(6);
    expect(exact.overflowCount).toBe(0);
  });

  it('renders gallery beside poster without filter pills', () => {
    const html = renderToStaticMarkup(<ItemDetail list={sampleList} />);

    expect(html).toContain('class="inspector-media-row"');
    expect(html).toContain('class="inspector-poster"');
    expect(html).toContain('class="inspector-gallery"');
    expect(html).toContain('+ Add');
    expect(html).toContain('Reload poster');
    expect(html).not.toContain('>Backdrops<');
    expect(html).not.toContain('>Posters<');
  });

  it('shows cached gallery items and overflow tile without filter pills in inspector', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:thumb');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const items: GalleryImage[] = Array.from({ length: 7 }, (_, i) => ({
      id: `tmdb:backdrop:/b${i}.jpg`,
      source: 'tmdb',
      kind: 'backdrop',
      filePath: `/b${i}.jpg`,
    }));
    vi.spyOn(api.gallery, 'list').mockResolvedValue({
      hasTmdbKey: true,
      items,
    });
    await loadGalleryList('tt0133093');
    seedGalleryImageBytes('tt0133093', items[0].id, 'thumb', new Uint8Array([1, 2]));

    // Render Lightbox with mixed slides and verify actions/navigation helpers
    const slides: LightboxSlide[] = [
      { id: 'board-poster', source: 'board-poster', kind: 'board-poster', url: 'blob:poster' },
      { id: 'tmdb:backdrop:/b0.jpg', source: 'tmdb', kind: 'backdrop', filePath: '/b0.jpg' },
      { id: 'local:custom.png', source: 'local', kind: 'custom' },
    ];

    const boardHtml = renderToStaticMarkup(
      <Lightbox
        imdbId="tt0133093"
        title="The Matrix"
        year={1999}
        slides={slides}
        activeIndex={0}
        onIndexChange={() => {}}
        onClose={() => {}}
        onSetAsPoster={async () => true}
        onDeleteLocal={async () => {}}
      />
    );
    expect(boardHtml).toContain('1 / 3');
    expect(boardHtml).toContain('Current board poster');
    expect(boardHtml).not.toContain('>Delete<');

    const tmdbHtml = renderToStaticMarkup(
      <Lightbox
        imdbId="tt0133093"
        title="The Matrix"
        year={1999}
        slides={slides}
        activeIndex={1}
        onIndexChange={() => {}}
        onClose={() => {}}
        onSetAsPoster={async () => true}
        onDeleteLocal={async () => {}}
      />
    );
    expect(tmdbHtml).toContain('2 / 3');
    expect(tmdbHtml).toContain('Set as board poster');
    expect(tmdbHtml).not.toContain('>Delete<');

    const localHtml = renderToStaticMarkup(
      <Lightbox
        imdbId="tt0133093"
        title="The Matrix"
        year={1999}
        slides={slides}
        activeIndex={2}
        onIndexChange={() => {}}
        onClose={() => {}}
        onSetAsPoster={async () => true}
        onDeleteLocal={async () => {}}
      />
    );
    expect(localHtml).toContain('3 / 3');
    expect(localHtml).toContain('Set as board poster');
    expect(localHtml).toContain('>Delete<');

    const sgdbSlides: LightboxSlide[] = [
      {
        id: 'sgdb:grid:1',
        source: 'sgdb',
        kind: 'grid',
        url: 'https://cdn2.steamgriddb.com/grid/1.png',
        thumbUrl: 'https://cdn2.steamgriddb.com/thumb/1.png',
      },
      {
        id: 'sgdb:hero:2',
        source: 'sgdb',
        kind: 'hero',
        url: 'https://cdn2.steamgriddb.com/hero/2.png',
        thumbUrl: 'https://cdn2.steamgriddb.com/thumb/2.png',
      },
    ];
    const sgdbGridHtml = renderToStaticMarkup(
      <Lightbox
        imdbId="sgdb-100"
        title="Hades"
        year={2020}
        slides={sgdbSlides}
        activeIndex={0}
        onIndexChange={() => {}}
        onClose={() => {}}
        onSetAsPoster={async () => true}
        onDeleteLocal={async () => {}}
      />
    );
    expect(sgdbGridHtml).toContain('Grid');
    expect(sgdbGridHtml).toContain('Set as board poster');
    expect(sgdbGridHtml).not.toContain('>Delete<');

    const sgdbHeroHtml = renderToStaticMarkup(
      <Lightbox
        imdbId="sgdb-100"
        title="Hades"
        year={2020}
        slides={sgdbSlides}
        activeIndex={1}
        onIndexChange={() => {}}
        onClose={() => {}}
        onSetAsPoster={async () => true}
        onDeleteLocal={async () => {}}
      />
    );
    expect(sgdbHeroHtml).toContain('Hero');
    expect(sgdbHeroHtml).not.toContain('>Delete<');

    expect(getNextLightboxIndex(0, -1, 3)).toBe(0);
    expect(getNextLightboxIndex(0, 1, 3)).toBe(1);
    expect(getNextLightboxIndex(2, 1, 3)).toBe(2);
    expect(getIndexAfterDelete(2, 2)).toBe(1);
    expect(getIndexAfterDelete(0, 0)).toBeNull();
  });
});
