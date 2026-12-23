import type {
  GalleryImage,
  GalleryImageKind,
  GalleryImageVariant,
  TmdbIdentity,
  TmdbSearchMediaType,
  TmdbSearchResult,
} from './ipc';

export type TmdbImageSize = 'w185' | 'w300' | 'w342' | 'w500' | 'w780' | 'w1280';

export interface TmdbFindMediaResult {
  id?: number;
  show_id?: number;
  season_number?: number;
  episode_number?: number;
  overview?: string;
  poster_path?: string | null;
}

export interface TmdbFindResponse {
  movie_results?: TmdbFindMediaResult[];
  tv_results?: TmdbFindMediaResult[];
  tv_episode_results?: TmdbFindMediaResult[];
}

export interface TmdbRawImageEntry {
  file_path?: string;
  width?: number;
  height?: number;
}

export interface TmdbImagesResponse {
  backdrops?: TmdbRawImageEntry[];
  posters?: TmdbRawImageEntry[];
  stills?: TmdbRawImageEntry[];
}

export type TmdbGalleryItem = GalleryImage & {
  source: 'tmdb';
  kind: 'backdrop' | 'poster' | 'still';
  filePath: string;
};

export function isBearerToken(apiKey: string): boolean {
  const trimmed = apiKey.trim();
  return trimmed.startsWith('eyJ') || (trimmed.length > 45 && trimmed.includes('.'));
}

export function buildTmdbAuthRequest(
  url: string,
  apiKey: string
): { url: string; init: RequestInit } {
  const trimmed = apiKey.trim();
  if (isBearerToken(trimmed)) {
    return {
      url,
      init: {
        headers: {
          Authorization: `Bearer ${trimmed}`,
          Accept: 'application/json',
        },
      },
    };
  }
  const sep = url.includes('?') ? '&' : '?';
  return {
    url: `${url}${sep}api_key=${encodeURIComponent(trimmed)}`,
    init: {
      headers: {
        Accept: 'application/json',
      },
    },
  };
}

export function sanitizeTmdbFilePath(filePath: string): string {
  const cleaned = filePath.trim();
  if (!/^\/[a-zA-Z0-9._-]+$/.test(cleaned)) {
    throw new Error(`Invalid TMDB image path: "${filePath}"`);
  }
  return cleaned;
}

export function tmdbImageSizeForVariant(
  variant: GalleryImageVariant,
  kind?: GalleryImageKind
): TmdbImageSize {
  if (variant === 'thumb') {
    return kind === 'poster' ? 'w342' : 'w300';
  }
  return kind === 'poster' ? 'w780' : 'w1280';
}

export function extractTmdbFindMatch(data: TmdbFindResponse): {
  match: TmdbFindMediaResult;
  identity?: TmdbIdentity;
} | null {
  if (data.movie_results?.[0]) {
    const match = data.movie_results[0];
    return {
      match,
      identity:
        typeof match.id === 'number'
          ? { tmdbId: match.id, tmdbMediaType: 'movie' }
          : undefined,
    };
  }
  if (data.tv_results?.[0]) {
    const match = data.tv_results[0];
    return {
      match,
      identity:
        typeof match.id === 'number'
          ? { tmdbId: match.id, tmdbMediaType: 'tv' }
          : undefined,
    };
  }
  if (data.tv_episode_results?.[0]) {
    const match = data.tv_episode_results[0];
    const identity: TmdbIdentity | undefined =
      typeof match.show_id === 'number' &&
      typeof match.season_number === 'number' &&
      typeof match.episode_number === 'number'
        ? {
            tmdbId: match.show_id,
            tmdbMediaType: 'tv_episode',
            tmdbSeason: match.season_number,
            tmdbEpisode: match.episode_number,
          }
        : typeof match.id === 'number'
          ? { tmdbId: match.id, tmdbMediaType: 'tv' }
          : undefined;
    return { match, identity };
  }
  return null;
}

export function buildTmdbImagesEndpoint(identity: TmdbIdentity): string {
  if (identity.tmdbMediaType === 'movie') {
    return `https://api.themoviedb.org/3/movie/${identity.tmdbId}/images?include_image_language=en,null`;
  }
  if (
    identity.tmdbMediaType === 'tv_episode' &&
    typeof identity.tmdbSeason === 'number' &&
    typeof identity.tmdbEpisode === 'number'
  ) {
    return `https://api.themoviedb.org/3/tv/${identity.tmdbId}/season/${identity.tmdbSeason}/episode/${identity.tmdbEpisode}/images`;
  }
  return `https://api.themoviedb.org/3/tv/${identity.tmdbId}/images?include_image_language=en,null`;
}

export function collectTmdbImageEntries(
  entries: TmdbRawImageEntry[] | undefined,
  kind: 'backdrop' | 'poster' | 'still',
  limit: number,
  seen: Set<string>
): TmdbGalleryItem[] {
  if (!entries || entries.length === 0 || limit <= 0) return [];
  const out: TmdbGalleryItem[] = [];
  for (const entry of entries) {
    if (out.length >= limit) break;
    const rawPath = entry.file_path;
    if (!rawPath) continue;
    let filePath: string;
    try {
      filePath = sanitizeTmdbFilePath(rawPath);
    } catch {
      continue;
    }
    if (seen.has(filePath)) continue;
    seen.add(filePath);
    out.push({
      id: `tmdb:${kind}:${filePath}`,
      source: 'tmdb',
      kind,
      filePath,
      width: typeof entry.width === 'number' ? entry.width : undefined,
      height: typeof entry.height === 'number' ? entry.height : undefined,
    });
  }
  return out;
}


export interface TmdbSearchRawEntry {
  id?: number;
  media_type?: string;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  poster_path?: string | null;
  genre_ids?: number[];
}

export interface TmdbSearchResponseRaw {
  results?: TmdbSearchRawEntry[];
}

export interface TmdbExternalIdsResponse {
  imdb_id?: string | null;
}

export const TMDB_ANIMATION_GENRE_ID = 16;
export const MAX_TMDB_SEARCH_RESULTS = 12;

export function buildTmdbSearchEndpoint(query: string): string {
  return `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(
    query.trim()
  )}&include_adult=false&page=1`;
}

export function buildTmdbExternalIdsEndpoint(
  mediaType: TmdbSearchMediaType,
  tmdbId: number
): string {
  return `https://api.themoviedb.org/3/${mediaType}/${tmdbId}/external_ids`;
}

function parseYear(date: string | undefined): number | undefined {
  const match = date?.match(/^(\d{4})/);
  return match ? Number.parseInt(match[1], 10) : undefined;
}

/**
 * Keeps only movie/tv hits from a /search/multi payload and normalizes them.
 */
export function parseTmdbSearchResults(data: TmdbSearchResponseRaw): TmdbSearchResult[] {
  const out: TmdbSearchResult[] = [];
  for (const entry of data.results ?? []) {
    if (out.length >= MAX_TMDB_SEARCH_RESULTS) break;
    if (entry.media_type !== 'movie' && entry.media_type !== 'tv') continue;
    if (typeof entry.id !== 'number' || !Number.isInteger(entry.id) || entry.id <= 0) continue;
    const title = (entry.media_type === 'movie' ? entry.title : entry.name)?.trim();
    if (!title) continue;

    let posterPath: string | undefined;
    if (entry.poster_path) {
      try {
        posterPath = sanitizeTmdbFilePath(entry.poster_path);
      } catch {
        posterPath = undefined;
      }
    }

    out.push({
      tmdbId: entry.id,
      mediaType: entry.media_type,
      title,
      year: parseYear(entry.media_type === 'movie' ? entry.release_date : entry.first_air_date),
      overview: entry.overview?.trim() || undefined,
      ...(posterPath ? { posterPath } : {}),
      genreIds: Array.isArray(entry.genre_ids)
        ? entry.genre_ids.filter((g) => typeof g === 'number')
        : [],
    });
  }
  return out;
}

export function extractImdbIdFromExternalIds(data: TmdbExternalIdsResponse): string | null {
  const id = data.imdb_id?.trim();
  return id && /^tt\d+$/.test(id) ? id : null;
}

/** Filename-safe synthetic id for titles TMDB knows but has no IMDb id for. */
export function tmdbSyntheticId(mediaType: TmdbSearchMediaType, tmdbId: number): string {
  return `tmdb-${mediaType}-${tmdbId}`;
}

/** Filename-safe id for empty cards created by hand. */
export function manualItemId(uuid: string): string {
  return `manual-${uuid}`;
}

export function isImdbTitleId(id: string): boolean {
  return /^tt\d+$/.test(id);
}

export function imdbTitleUrl(id: string): string | null {
  return isImdbTitleId(id) ? `https://www.imdb.com/title/${id}/` : null;
}