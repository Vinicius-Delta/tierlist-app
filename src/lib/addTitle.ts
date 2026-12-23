import { sgdbSyntheticId } from '../../shared/sgdb';
import { imdbTitleUrl, manualItemId, tmdbSyntheticId, TMDB_ANIMATION_GENRE_ID } from '../../shared/tmdb';
import { classifyTitle } from './classify';
import type { Bucket, Item, SgdbSearchResult, TierList, TmdbSearchResult } from '@/types';

export { imdbTitleUrl };

export type AddItemStatus = 'added' | 'duplicate' | 'trashed';

/**
 * Resolves the item id for a TMDB result: the real IMDb id when known,
 * otherwise a filename-safe synthetic id.
 */
export function resolveTmdbItemId(result: TmdbSearchResult, imdbId: string | null): string {
  return imdbId ?? tmdbSyntheticId(result.mediaType, result.tmdbId);
}

/** Maps a TMDB search hit to the IMDb-style title type used by classify.ts. */
export function titleTypeForTmdb(mediaType: TmdbSearchResult['mediaType']): string {
  return mediaType === 'movie' ? 'movie' : 'tvSeries';
}

/** Maps TMDB genre ids to the genre names classify.ts understands. */
export function genresForTmdb(genreIds: readonly number[]): string[] {
  return genreIds.includes(TMDB_ANIMATION_GENRE_ID) ? ['Animation'] : [];
}

/** Bucket a TMDB search result belongs to, based on classify.ts. */
export function bucketForTmdbResult(result: TmdbSearchResult): Bucket | null {
  return classifyTitle(titleTypeForTmdb(result.mediaType), genresForTmdb(result.genreIds));
}

export function buildItemFromTmdbResult(
  result: TmdbSearchResult,
  itemId: string,
  posterState: Item['posterState']
): Item {
  return {
    imdbId: itemId,
    title: result.title,
    year: result.year,
    titleType: titleTypeForTmdb(result.mediaType),
    genres: genresForTmdb(result.genreIds),
    overview: result.overview,
    posterState,
    tmdbId: result.tmdbId,
    tmdbMediaType: result.mediaType,
  };
}

export function buildItemFromSgdbResult(
  result: SgdbSearchResult,
  posterState: Item['posterState']
): Item {
  return {
    imdbId: sgdbSyntheticId(result.sgdbId),
    title: result.title,
    year: result.year,
    titleType: 'videoGame',
    genres: [],
    posterState,
    sgdbId: result.sgdbId,
  };
}

const BUCKET_TITLE_TYPES: Record<Bucket, string> = {
  movies: 'movie',
  animations: 'movie',
  tv: 'tvSeries',
  games: 'videoGame',
};

export function buildEmptyItem(title: string, bucket: Bucket, uuid: string): Item {
  return {
    imdbId: manualItemId(uuid),
    title: title.trim(),
    titleType: BUCKET_TITLE_TYPES[bucket],
    genres: bucket === 'animations' ? ['Animation'] : [],
    posterState: 'missing',
  };
}

export function newManualUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Checks an id against a list without mutating it. */
export function findExistingStatus(list: TierList, itemId: string): AddItemStatus {
  if (list.items[itemId]) return 'duplicate';
  if ((list.trash ?? []).some((t) => t.item.imdbId === itemId)) return 'trashed';
  return 'added';
}
