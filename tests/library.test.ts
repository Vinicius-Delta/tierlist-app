import { beforeEach, describe, expect, it } from 'vitest';
import { importImdbCsv } from '@/lib/importCsv';
import {
  deleteTrashedItemInList,
  emptyTrashInList,
  moveItemBetweenLists,
  moveItemInList,
  restoreTrashedItemInList,
  trashItemInList,
  useLibraryStore,
} from '@/store/library';

const SAMPLE = [
  'Const,Title,Title Type,Genres,Year,IMDb Rating',
  'tt1,Alpha,movie,Drama,2020,8.0',
  'tt2,Beta,movie,Sci-Fi,2021,7.5',
  'tt3,Gamma,tvSeries,Crime,2022,8.4',
].join('\n');

describe('library store & pure move helpers', () => {
  beforeEach(() => {
    useLibraryStore.setState({
      lists: [],
      order: [],
      activeId: null,
      selectedItemId: null,
      hydrated: true,
      saveStatus: 'saved',
    });
  });

  it('moves items cleanly between pool, tiers, and indices via moveItemInList', () => {
    const { lists } = importImdbCsv(SAMPLE, 'Test.csv');
    let movies = lists[0];
    const sId = movies.tiers[0].id;
    const aId = movies.tiers[1].id;

    // pool -> S tier
    movies = moveItemInList(movies, 'tt1', sId, 0);
    expect(movies.tiers[0].itemIds).toEqual(['tt1']);
    expect(movies.pool).toEqual(['tt2']);

    // pool -> S tier at index 0
    movies = moveItemInList(movies, 'tt2', sId, 0);
    expect(movies.tiers[0].itemIds).toEqual(['tt2', 'tt1']);
    expect(movies.pool).toEqual([]);

    // S tier -> A tier
    movies = moveItemInList(movies, 'tt2', aId);
    expect(movies.tiers[0].itemIds).toEqual(['tt1']);
    expect(movies.tiers[1].itemIds).toEqual(['tt2']);

    // A tier -> pool
    movies = moveItemInList(movies, 'tt2', 'pool', 0);
    expect(movies.tiers[1].itemIds).toEqual([]);
    expect(movies.pool).toEqual(['tt2']);
  });

  it('moves items between tabs via moveItemBetweenLists and reorders tabs', () => {
    const { lists } = importImdbCsv(SAMPLE, 'Test.csv');
    const moviesId = lists[0].id;
    const tvId = lists[1].id;

    const updated = moveItemBetweenLists(lists, moviesId, 'tt1', tvId);
    expect(updated[0].items['tt1']).toBeUndefined();
    expect(updated[0].pool).toEqual(['tt2']);
    expect(updated[1].items['tt1']?.title).toBe('Alpha');
    expect(updated[1].pool).toContain('tt1');

    useLibraryStore.getState().importLists(lists);
    expect(useLibraryStore.getState().order).toEqual([moviesId, tvId]);
    useLibraryStore.getState().reorderTabs(0, 1);
    expect(useLibraryStore.getState().order).toEqual([tvId, moviesId]);
  });

  it('caches TMDB identity on items without altering items lacking it on hydrate', () => {
    const { lists } = importImdbCsv(SAMPLE, 'Test.csv');
    useLibraryStore.getState().hydrate({
      version: 1,
      lists,
      order: lists.map((l) => l.id),
      activeId: lists[0].id,
    });

    expect(useLibraryStore.getState().lists[0].items['tt1'].tmdbId).toBeUndefined();

    useLibraryStore.getState().applyTmdbIdentity('tt1', {
      tmdbId: 603,
      tmdbMediaType: 'movie',
    });

    const updated = useLibraryStore.getState().lists[0].items['tt1'];
    expect(updated.tmdbId).toBe(603);
    expect(updated.tmdbMediaType).toBe('movie');
  });

  it('trashes, restores to previous tier or pool fallback, and permanently deletes items', () => {
    const { lists } = importImdbCsv(SAMPLE, 'Test.csv');
    let movies = lists[0];
    const sTierId = movies.tiers[0].id;
    const aTierId = movies.tiers[1].id;

    // Place tt1 in S tier, keep tt2 in pool
    movies = moveItemInList(movies, 'tt1', sTierId, 0);

    // Trash tt1 from S tier
    movies = trashItemInList(movies, 'tt1', 1000);
    expect(movies.items['tt1']).toBeUndefined();
    expect(movies.tiers[0].itemIds).toEqual([]);
    expect(movies.trash).toHaveLength(1);
    expect(movies.trash?.[0]).toMatchObject({
      removedAt: 1000,
      fromTierId: sTierId,
    });

    // Restore tt1 -> returns to S tier
    movies = restoreTrashedItemInList(movies, 'tt1');
    expect(movies.items['tt1']?.title).toBe('Alpha');
    expect(movies.tiers[0].itemIds).toEqual(['tt1']);
    expect(movies.trash).toEqual([]);

    // Trash tt1 from A tier, then remove A tier -> restore falls back to pool
    movies = moveItemInList(movies, 'tt1', aTierId, 0);
    movies = trashItemInList(movies, 'tt1', 2000);
    movies = { ...movies, tiers: movies.tiers.filter((t) => t.id !== aTierId) };
    movies = restoreTrashedItemInList(movies, 'tt1');
    expect(movies.pool).toContain('tt1');
    expect(movies.items['tt1']?.title).toBe('Alpha');

    // Trash both and test permanent delete + emptyTrash
    movies = trashItemInList(movies, 'tt1', 3000);
    movies = trashItemInList(movies, 'tt2', 4000);
    expect(movies.trash?.map((e) => e.item.imdbId)).toEqual(['tt2', 'tt1']);

    movies = deleteTrashedItemInList(movies, 'tt2');
    expect(movies.trash?.map((e) => e.item.imdbId)).toEqual(['tt1']);

    movies = emptyTrashInList(movies);
    expect(movies.trash).toEqual([]);
  });

  it('advances selectedItemId cleanly when trashing the selected item via store', () => {
    const { lists } = importImdbCsv(SAMPLE, 'Test.csv');
    const moviesId = lists[0].id;
    useLibraryStore.getState().importLists(lists);
    useLibraryStore.getState().setSelectedItem('tt1');

    useLibraryStore.getState().trashItem(moviesId, 'tt1');
    expect(useLibraryStore.getState().selectedItemId).toBe('tt2');

    useLibraryStore.getState().trashItem(moviesId, 'tt2');
    expect(useLibraryStore.getState().selectedItemId).toBeNull();

    useLibraryStore.getState().restoreTrashedItem(moviesId, 'tt2');
    expect(useLibraryStore.getState().selectedItemId).toBe('tt2');
  });
});
