import type { Bucket } from '@/types';

const TV_TYPES = new Set(['tvseries', 'tvminiseries', 'tvepisode', 'tvspecial']);
const MOVIE_TYPES = new Set(['movie', 'tvmovie', 'short', 'tvshort', 'video']);
const GAME_TYPES = new Set(['videogame']);

export const BUCKET_LABELS: Record<Bucket, string> = {
  movies: 'Movies',
  animations: 'Animations',
  tv: 'TV Shows',
  games: 'Video Games',
};

/**
 * Normalizes an IMDb title type across camelCase, spaced, and hyphenated formats.
 */
export function normalizeTitleType(titleType: string): string {
  return titleType.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Classifies an IMDb title into one of the four media buckets:
 * 1. Title Type is videoGame -> 'games' (takes precedence over Animation genre)
 * 2. Supported TV/movie type with "Animation" genre -> 'animations'
 * 3. Title Type is tvSeries/tvMiniSeries/tvEpisode/tvSpecial -> 'tv'
 * 4. Title Type is movie/tvMovie/short/tvShort/video -> 'movies'
 * 5. Anything else (e.g. podcastSeries, musicVideo, empty) -> null (outlier)
 */
export function classifyTitle(titleType: string, genres: string[]): Bucket | null {
  const normalizedType = normalizeTitleType(titleType);
  if (GAME_TYPES.has(normalizedType)) {
    return 'games';
  }

  const isTv = TV_TYPES.has(normalizedType);
  const isMovie = MOVIE_TYPES.has(normalizedType);
  if (!isTv && !isMovie) {
    return null;
  }

  const hasAnimation = genres.some((g) => g.trim().toLowerCase() === 'animation');
  if (hasAnimation) {
    return 'animations';
  }

  return isTv ? 'tv' : 'movies';
}
