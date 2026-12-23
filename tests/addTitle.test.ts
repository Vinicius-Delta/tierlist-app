import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStorage } from '../electron/storage';
import { fetchTmdbExternalIds, searchTmdbTitles } from '../electron/tmdb';
import {
  extractImdbIdFromExternalIds,
  imdbTitleUrl,
  parseTmdbSearchResults,
} from '../shared/tmdb';
import {
  buildEmptyItem,
  buildItemFromSgdbResult,
  bucketForTmdbResult,
  resolveTmdbItemId,
} from '@/lib/addTitle';
import { detectImageMime } from '@/lib/posterCache';
import { addItemToPoolInList, useLibraryStore } from '@/store/library';
import type { Item, SgdbSearchResult, TierList, TmdbSearchResult } from '@/types';

const apiMock = vi.hoisted(() => ({
  tmdb: {
    externalIds: vi.fn(),
    downloadPoster: vi.fn(),
  },
  sgdb: {
    downloadPoster: vi.fn(),
  },
}));

vi.mock('@/lib/api', () => ({
  api: apiMock,
  formatIpcError: (err: unknown) => String(err),
}));

function makeList(overrides: Partial<TierList> = {}): TierList {
  return {
    id: 'l1',
    name: 'Test',
    bucket: 'movies',
    items: {},
    tiers: [{ id: 't1', label: 'S', color: '#fff', itemIds: [] }],
    pool: [],
    updatedAt: 0,
    ...overrides,
  };
}

function makeItem(id: string): Item {
  return { imdbId: id, title: id, titleType: 'movie', genres: [], posterState: 'missing' };
}

const RESULT: TmdbSearchResult = {
  tmdbId: 603,
  mediaType: 'movie',
  title: 'The Matrix',
  year: 1999,
  overview: 'Neo.',
  posterPath: '/matrix.jpg',
  genreIds: [28, 878],
};

describe('TMDB search parsing', () => {
  it('keeps only movie and tv hits and normalizes title, year and poster', () => {
    const results = parseTmdbSearchResults({
      results: [
        {
          id: 603,
          media_type: 'movie',
          title: 'The Matrix',
          release_date: '1999-03-30',
          poster_path: '/matrix.jpg',
          genre_ids: [28],
        },
        { id: 1396, media_type: 'tv', name: 'Breaking Bad', first_air_date: '2008-01-20' },
        { id: 287, media_type: 'person', name: 'Brad Pitt' },
        { id: 5, media_type: 'movie', title: '  ' },
      ],
    });
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ tmdbId: 603, mediaType: 'movie', year: 1999, posterPath: '/matrix.jpg' });
    expect(results[1]).toMatchObject({ tmdbId: 1396, mediaType: 'tv', title: 'Breaking Bad', year: 2008 });
    expect(results[1].posterPath).toBeUndefined();
  });

  it('drops unsafe poster paths and tolerates empty payloads', () => {
    const [result] = parseTmdbSearchResults({
      results: [{ id: 1, media_type: 'movie', title: 'X', poster_path: '/../evil' }],
    });
    expect(result.posterPath).toBeUndefined();
    expect(parseTmdbSearchResults({})).toEqual([]);
  });

  it('searches via fetch with the key and returns [] without one', async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ results: [{ id: 1, media_type: 'movie', title: 'A' }] }), {
        status: 200,
      })
    );
    expect(await searchTmdbTitles('matrix', '', { fetchFn })).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();

    const results = await searchTmdbTitles('the matrix', 'abc123', { fetchFn });
    expect(results).toHaveLength(1);
    const calledUrl = String((fetchFn.mock.calls[0] as unknown[])[0]);
    expect(calledUrl).toContain('/search/multi?query=the%20matrix');
  });

  it('retries search on 429', async () => {
    let calls = 0;
    const fetchFn = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('slow down', { status: 429, headers: { 'Retry-After': '0.01' } });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });
    await searchTmdbTitles('x', 'key', { fetchFn, sleepFn: async () => {} });
    expect(calls).toBe(2);
  });
});

describe('id strategy', () => {
  it('uses the real IMDb id from external ids when present', async () => {
    expect(extractImdbIdFromExternalIds({ imdb_id: 'tt0133093' })).toBe('tt0133093');
    expect(extractImdbIdFromExternalIds({ imdb_id: '' })).toBeNull();
    expect(extractImdbIdFromExternalIds({ imdb_id: null })).toBeNull();

    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ imdb_id: 'tt0133093' }), { status: 200 })
    );
    expect(await fetchTmdbExternalIds('movie', 603, 'key', { fetchFn })).toEqual({
      imdbId: 'tt0133093',
    });
  });

  it('falls back to a synthetic tmdb id when no IMDb id exists', () => {
    expect(resolveTmdbItemId(RESULT, 'tt0133093')).toBe('tt0133093');
    expect(resolveTmdbItemId(RESULT, null)).toBe('tmdb-movie-603');
    expect(resolveTmdbItemId({ ...RESULT, mediaType: 'tv', tmdbId: 7 }, null)).toBe('tmdb-tv-7');
  });

  it('builds IMDb links only for tt ids', () => {
    expect(imdbTitleUrl('tt0133093')).toBe('https://www.imdb.com/title/tt0133093/');
    expect(imdbTitleUrl('tmdb-movie-603')).toBeNull();
    expect(imdbTitleUrl('manual-abc')).toBeNull();
  });

  it('classifies results into buckets', () => {
    expect(bucketForTmdbResult(RESULT)).toBe('movies');
    expect(bucketForTmdbResult({ ...RESULT, mediaType: 'tv' })).toBe('tv');
    expect(bucketForTmdbResult({ ...RESULT, genreIds: [16] })).toBe('animations');
  });
});

describe('addItemToPoolInList', () => {
  it('adds a new item to the front of the pool', () => {
    const out = addItemToPoolInList(makeList({ pool: ['a'], items: { a: makeItem('a') } }), makeItem('b'));
    expect(out.status).toBe('added');
    expect(out.list.pool).toEqual(['b', 'a']);
    expect(out.list.items.b).toBeDefined();
  });

  it('reports duplicates without changing the list', () => {
    const list = makeList({ pool: ['a'], items: { a: makeItem('a') } });
    const out = addItemToPoolInList(list, makeItem('a'));
    expect(out.status).toBe('duplicate');
    expect(out.list).toBe(list);
  });

  it('detects items in the trash instead of adding them', () => {
    const list = makeList({ trash: [{ item: makeItem('gone'), removedAt: 1 }] });
    const out = addItemToPoolInList(list, makeItem('gone'));
    expect(out.status).toBe('trashed');
    expect(out.list).toBe(list);
  });
});

describe('store add actions', () => {
  beforeEach(() => {
    apiMock.tmdb.externalIds.mockReset();
    apiMock.tmdb.downloadPoster.mockReset();
    useLibraryStore.setState({
      lists: [makeList()],
      order: ['l1'],
      activeId: 'l1',
      selectedItemId: null,
      hydrated: true,
    });
  });

  it('adds a TMDB result with its IMDb id, poster and identity', async () => {
    apiMock.tmdb.externalIds.mockResolvedValue({ imdbId: 'tt0133093' });
    apiMock.tmdb.downloadPoster.mockResolvedValue({ ok: true, bytes: new Uint8Array([1, 2, 3]) });

    const out = await useLibraryStore.getState().addTmdbResult('l1', RESULT);
    expect(out.status).toBe('added');
    expect(out.itemId).toBe('tt0133093');
    expect(out.posterBytes).toBeDefined();

    const item = useLibraryStore.getState().lists[0].items.tt0133093;
    expect(item).toMatchObject({
      title: 'The Matrix',
      posterState: 'ok',
      tmdbId: 603,
      tmdbMediaType: 'movie',
      overview: 'Neo.',
    });
    expect(useLibraryStore.getState().lists[0].pool).toContain('tt0133093');
  });

  it('uses a synthetic id and missing poster when TMDB has no IMDb id or the download fails', async () => {
    apiMock.tmdb.externalIds.mockResolvedValue({ imdbId: null });
    apiMock.tmdb.downloadPoster.mockResolvedValue({ ok: false });

    const out = await useLibraryStore.getState().addTmdbResult('l1', RESULT);
    expect(out.itemId).toBe('tmdb-movie-603');
    expect(useLibraryStore.getState().lists[0].items['tmdb-movie-603'].posterState).toBe('missing');
  });

  it('does not add a title twice and offers restore for trashed ones', async () => {
    apiMock.tmdb.externalIds.mockResolvedValue({ imdbId: 'tt0133093' });
    apiMock.tmdb.downloadPoster.mockResolvedValue({ ok: false });

    await useLibraryStore.getState().addTmdbResult('l1', RESULT);
    const again = await useLibraryStore.getState().addTmdbResult('l1', RESULT);
    expect(again.status).toBe('duplicate');
    expect(useLibraryStore.getState().lists[0].pool).toHaveLength(1);

    useLibraryStore.getState().trashItem('l1', 'tt0133093');
    const trashed = await useLibraryStore.getState().addTmdbResult('l1', RESULT);
    expect(trashed.status).toBe('trashed');
    expect(useLibraryStore.getState().lists[0].pool).toHaveLength(0);
    expect(apiMock.tmdb.downloadPoster).toHaveBeenCalledTimes(1);
  });

  it('adds an empty card with a manual id, using the list bucket, and ignores blank titles', () => {
    const state = useLibraryStore.getState();
    expect(state.addEmptyCard('l1', '   ').itemId).toBe('');
    expect(useLibraryStore.getState().lists[0].pool).toHaveLength(0);

    const out = state.addEmptyCard('l1', '  Obscure Short  ');
    expect(out.status).toBe('added');
    expect(out.itemId).toMatch(/^manual-/);
    const item = useLibraryStore.getState().lists[0].items[out.itemId];
    expect(item).toMatchObject({ title: 'Obscure Short', titleType: 'movie', posterState: 'missing' });

    const second = useLibraryStore.getState().addEmptyCard('l1', 'Obscure Short');
    expect(second.itemId).not.toBe(out.itemId);
    expect(buildEmptyItem('x', 'tv', 'u').titleType).toBe('tvSeries');
  });
});

describe('empty card poster', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it('stores a local image as the poster of a manual id', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tierlist-manual-'));
    tempDirs.push(dir);
    const storage = createStorage(dir);
    const id = buildEmptyItem('Custom', 'movies', '123e4567-e89b-12d3-a456-426614174000').imdbId;

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const image = await storage.addLocalGalleryImage(id, 'png', png);
    expect(image.id).toMatch(/^local:/);

    const bytes = await storage.readLocalGalleryImage(id, image.id);
    expect(bytes).not.toBeNull();
    await storage.writePoster(id, bytes!);
    expect(await storage.hasPoster(id)).toBe(true);
    expect(Array.from((await storage.readPoster(id))!)).toEqual(Array.from(png));
  });
});

describe('MIME detection and SteamGridDB game item actions', () => {
  const SGDB_RESULT: SgdbSearchResult = {
    sgdbId: 5243210,
    title: 'Hades',
    year: 2020,
    verified: true,
    gridUrl: 'https://cdn2.steamgriddb.com/grid/hades.png',
    thumbUrl: 'https://cdn2.steamgriddb.com/thumb/hades.png',
  };

  it('detects JPEG, PNG, and WebP magic bytes with JPEG fallback', () => {
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(
      detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe('image/png');
    expect(
      detectImageMime(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
      )
    ).toBe('image/webp');
    expect(detectImageMime(new Uint8Array([0x00, 0x01, 0x02]))).toBe('image/jpeg');
  });

  it('builds a SteamGridDB game item with sgdb-<id> and blank overview and handles duplicates/trash', async () => {
    apiMock.sgdb.downloadPoster.mockReset();
    useLibraryStore.setState({
      lists: [makeList({ id: 'g1', name: 'Games', bucket: 'games' })],
      order: ['g1'],
      activeId: 'g1',
      selectedItemId: null,
      hydrated: true,
    });

    const built = buildItemFromSgdbResult(SGDB_RESULT, 'ok');
    expect(built).toEqual({
      imdbId: 'sgdb-5243210',
      title: 'Hades',
      year: 2020,
      titleType: 'videoGame',
      genres: [],
      posterState: 'ok',
      sgdbId: 5243210,
    });
    expect(built.overview).toBeUndefined();

    apiMock.sgdb.downloadPoster.mockResolvedValue({
      ok: true,
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });

    const added = await useLibraryStore.getState().addSgdbResult('g1', SGDB_RESULT);
    expect(added.status).toBe('added');
    expect(added.itemId).toBe('sgdb-5243210');
    expect(useLibraryStore.getState().lists[0].items['sgdb-5243210']).toMatchObject({
      title: 'Hades',
      sgdbId: 5243210,
      titleType: 'videoGame',
      posterState: 'ok',
    });
    expect(useLibraryStore.getState().lists[0].items['sgdb-5243210'].overview).toBeUndefined();

    const dup = await useLibraryStore.getState().addSgdbResult('g1', SGDB_RESULT);
    expect(dup.status).toBe('duplicate');
    expect(apiMock.sgdb.downloadPoster).toHaveBeenCalledTimes(1);

    useLibraryStore.getState().trashItem('g1', 'sgdb-5243210');
    const trashed = await useLibraryStore.getState().addSgdbResult('g1', SGDB_RESULT);
    expect(trashed.status).toBe('trashed');
    expect(useLibraryStore.getState().lists[0].pool).toHaveLength(0);
  });
});
