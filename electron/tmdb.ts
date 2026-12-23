import type {
  TmdbIdentity,
  TmdbMediaType,
  TmdbSearchMediaType,
  TmdbSearchResult,
} from '../shared/ipc';
import {
  buildTmdbAuthRequest,
  buildTmdbExternalIdsEndpoint,
  buildTmdbImagesEndpoint,
  buildTmdbSearchEndpoint,
  collectTmdbImageEntries,
  extractImdbIdFromExternalIds,
  extractTmdbFindMatch,
  isBearerToken,
  parseTmdbSearchResults,
  sanitizeTmdbFilePath,
  tmdbImageSizeForVariant,
  type TmdbExternalIdsResponse,
  type TmdbFindResponse,
  type TmdbGalleryItem,
  type TmdbImagesResponse,
  type TmdbImageSize,
  type TmdbSearchResponseRaw,
} from '../shared/tmdb';

export type { TmdbIdentity, TmdbMediaType, TmdbImageSize };
export { isBearerToken, sanitizeTmdbFilePath, tmdbImageSizeForVariant };

export interface TmdbResolveInput {
  imdbId: string;
  title: string;
  force?: boolean;
}

export interface TmdbResolveResult {
  imdbId: string;
  title: string;
  overview?: string;
  posterState: 'ok' | 'missing';
  tmdbIdentity?: TmdbIdentity;
}

export type TmdbGalleryImage = TmdbGalleryItem;

export interface TmdbGalleryResult {
  items: TmdbGalleryImage[];
  hasTmdbKey: boolean;
  tmdbIdentity?: TmdbIdentity;
}

export interface TmdbGalleryOptions {
  fetchFn?: typeof fetch;
  maxRetries?: number;
  sleepFn?: (ms: number) => Promise<void>;
  maxBackdrops?: number;
  maxPosters?: number;
  timeoutMs?: number;
}

export interface TmdbPosterStore {
  hasPoster: (imdbId: string) => Promise<boolean>;
  writePoster: (imdbId: string, bytes: Uint8Array) => Promise<void>;
}

export interface TmdbOptions {
  fetchFn?: typeof fetch;
  concurrency?: number;
  maxRetries?: number;
  sleepFn?: (ms: number) => Promise<void>;
  onProgress?: (done: number, total: number, result: TmdbResolveResult) => void;
  timeoutMs?: number;
}

const DEFAULT_SLEEP = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_TMDB_IMAGE_BYTES = 20 * 1024 * 1024;

export function withTimeoutSignal(init: RequestInit, timeoutMs: number): RequestInit {
  if (init.signal || typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function') {
    return init;
  }
  return { ...init, signal: AbortSignal.timeout(timeoutMs) };
}

export async function fetchWithRateLimitRetry(
  url: string,
  init: RequestInit,
  fetchFn: typeof fetch,
  maxRetries: number,
  sleepFn: (ms: number) => Promise<void>,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  let attempt = 0;
  while (true) {
    const res = await fetchFn(url, withTimeoutSignal(init, timeoutMs));
    if (res.status === 429 && attempt < maxRetries) {
      const retryAfterRaw = res.headers.get('Retry-After');
      const retrySec = retryAfterRaw ? Number.parseFloat(retryAfterRaw) : 1;
      const waitMs =
        Number.isFinite(retrySec) && retrySec > 0 ? Math.min(retrySec * 1000, 10000) : 1000;
      attempt += 1;
      await sleepFn(waitMs);
      continue;
    }
    return res;
  }
}

export async function testTmdbKey(
  apiKey: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<{ ok: boolean; message: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { ok: false, message: 'Enter a TMDB v3 API key or v4 read token.' };
  }

  try {
    const req = buildTmdbAuthRequest('https://api.themoviedb.org/3/configuration', trimmed);
    const res = await fetchFn(req.url, withTimeoutSignal(req.init, timeoutMs));
    if (res.ok) {
      return { ok: true, message: 'TMDB key verified.' };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: 'Invalid TMDB API key or token (401).' };
    }
    return { ok: false, message: `TMDB returned HTTP ${res.status}.` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error reaching TMDB.',
    };
  }
}

/**
 * Resolves TMDB metadata and downloads w500 posters for a list of IMDb IDs
 * with bounded concurrency and 429 Retry-After backoff.
 */
export async function resolveTmdbPosters(
  items: TmdbResolveInput[],
  apiKey: string,
  store: TmdbPosterStore,
  options: TmdbOptions = {}
): Promise<TmdbResolveResult[]> {
  const fetchFn = options.fetchFn ?? fetch;
  const concurrency = Math.max(1, options.concurrency ?? 6);
  const maxRetries = options.maxRetries ?? 3;
  const sleepFn = options.sleepFn ?? DEFAULT_SLEEP;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const total = items.length;

  if (total === 0) return [];

  const trimmedKey = apiKey.trim();
  const results = new Array<TmdbResolveResult>(total);
  let cursor = 0;
  let completed = 0;

  async function processOne(item: TmdbResolveInput): Promise<TmdbResolveResult> {
    const alreadyCached = await store.hasPoster(item.imdbId);
    const skipDownload = alreadyCached && !item.force;
    if (!trimmedKey) {
      return {
        imdbId: item.imdbId,
        title: item.title,
        posterState: alreadyCached ? 'ok' : 'missing',
      };
    }

    try {
      const findUrl = `https://api.themoviedb.org/3/find/${encodeURIComponent(
        item.imdbId
      )}?external_source=imdb_id`;
      const req = buildTmdbAuthRequest(findUrl, trimmedKey);
      const findRes = await fetchWithRateLimitRetry(
        req.url,
        req.init,
        fetchFn,
        maxRetries,
        sleepFn,
        timeoutMs
      );

      if (!findRes.ok) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          posterState: alreadyCached ? 'ok' : 'missing',
        };
      }

      const data = (await findRes.json()) as TmdbFindResponse;
      const extracted = extractTmdbFindMatch(data);

      if (!extracted) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          posterState: alreadyCached ? 'ok' : 'missing',
        };
      }

      const { match, identity } = extracted;
      const overview = match.overview?.trim() || undefined;
      if (skipDownload) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          overview,
          posterState: 'ok',
          ...(identity ? { tmdbIdentity: identity } : {}),
        };
      }

      if (!match.poster_path) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          overview,
          posterState: alreadyCached ? 'ok' : 'missing',
          ...(identity ? { tmdbIdentity: identity } : {}),
        };
      }

      const safePosterPath = sanitizeTmdbFilePath(match.poster_path);
      const imgUrl = `https://image.tmdb.org/t/p/w500${safePosterPath}`;
      const imgRes = await fetchWithRateLimitRetry(imgUrl, {}, fetchFn, maxRetries, sleepFn, timeoutMs);
      if (!imgRes.ok) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          overview,
          posterState: alreadyCached ? 'ok' : 'missing',
          ...(identity ? { tmdbIdentity: identity } : {}),
        };
      }

      const buf = new Uint8Array(await imgRes.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_TMDB_IMAGE_BYTES) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          overview,
          posterState: alreadyCached ? 'ok' : 'missing',
          ...(identity ? { tmdbIdentity: identity } : {}),
        };
      }

      await store.writePoster(item.imdbId, buf);

      return {
        imdbId: item.imdbId,
        title: item.title,
        overview,
        posterState: 'ok',
        ...(identity ? { tmdbIdentity: identity } : {}),
      };
    } catch {
      return {
        imdbId: item.imdbId,
        title: item.title,
        posterState: alreadyCached ? 'ok' : 'missing',
      };
    }
  }

  async function worker(): Promise<void> {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= total) return;

      const result = await processOne(items[idx]);
      results[idx] = result;
      completed += 1;
      options.onProgress?.(completed, total, result);
    }
  }

  const workerCount = Math.min(concurrency, total);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

/**
 * Resolves TMDB backdrops/stills and alternate posters on demand for a single title.
 */
export async function resolveTmdbGallery(
  imdbId: string,
  apiKey: string,
  existingIdentity?: TmdbIdentity,
  options: TmdbGalleryOptions = {}
): Promise<TmdbGalleryResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return {
      items: [],
      hasTmdbKey: false,
      ...(existingIdentity ? { tmdbIdentity: existingIdentity } : {}),
    };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const maxRetries = options.maxRetries ?? 3;
  const sleepFn = options.sleepFn ?? DEFAULT_SLEEP;
  const maxBackdrops = options.maxBackdrops ?? 24;
  const maxPosters = options.maxPosters ?? 16;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    let identity = existingIdentity;
    if (!identity) {
      const findUrl = `https://api.themoviedb.org/3/find/${encodeURIComponent(
        imdbId
      )}?external_source=imdb_id`;
      const findReq = buildTmdbAuthRequest(findUrl, trimmedKey);
      const findRes = await fetchWithRateLimitRetry(
        findReq.url,
        findReq.init,
        fetchFn,
        maxRetries,
        sleepFn,
        timeoutMs
      );
      if (!findRes.ok) {
        return { items: [], hasTmdbKey: true };
      }
      const data = (await findRes.json()) as TmdbFindResponse;
      identity = extractTmdbFindMatch(data)?.identity;
      if (!identity) {
        return { items: [], hasTmdbKey: true };
      }
    }

    const imagesReq = buildTmdbAuthRequest(buildTmdbImagesEndpoint(identity), trimmedKey);
    const imagesRes = await fetchWithRateLimitRetry(
      imagesReq.url,
      imagesReq.init,
      fetchFn,
      maxRetries,
      sleepFn,
      timeoutMs
    );
    if (!imagesRes.ok) {
      return { items: [], hasTmdbKey: true, tmdbIdentity: identity };
    }

    const payload = (await imagesRes.json()) as TmdbImagesResponse;
    const seen = new Set<string>();
    const backdrops = collectTmdbImageEntries(payload.backdrops, 'backdrop', maxBackdrops, seen);
    const stills = collectTmdbImageEntries(payload.stills, 'still', maxBackdrops, seen);
    const posters = collectTmdbImageEntries(payload.posters, 'poster', maxPosters, seen);

    return {
      items: [...backdrops, ...stills, ...posters],
      hasTmdbKey: true,
      tmdbIdentity: identity,
    };
  } catch {
    return {
      items: [],
      hasTmdbKey: true,
      ...(existingIdentity ? { tmdbIdentity: existingIdentity } : {}),
    };
  }
}

export async function fetchTmdbImageBytes(
  filePath: string,
  size: TmdbImageSize,
  options: Pick<TmdbGalleryOptions, 'fetchFn' | 'maxRetries' | 'sleepFn' | 'timeoutMs'> = {}
): Promise<Uint8Array | null> {
  const fetchFn = options.fetchFn ?? fetch;
  const maxRetries = options.maxRetries ?? 3;
  const sleepFn = options.sleepFn ?? DEFAULT_SLEEP;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const cleanPath = sanitizeTmdbFilePath(filePath);
    const imgUrl = `https://image.tmdb.org/t/p/${size}${cleanPath}`;
    const res = await fetchWithRateLimitRetry(imgUrl, {}, fetchFn, maxRetries, sleepFn, timeoutMs);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_TMDB_IMAGE_BYTES) return null;
    return bytes;
  } catch {
    return null;
  }
}

export interface TmdbRequestOptions {
  fetchFn?: typeof fetch;
  maxRetries?: number;
  sleepFn?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

/**
 * Searches TMDB movies and TV shows by name. Returns [] without a key or on failure.
 */
export async function searchTmdbTitles(
  query: string,
  apiKey: string,
  options: TmdbRequestOptions = {}
): Promise<TmdbSearchResult[]> {
  const trimmedKey = apiKey.trim();
  const trimmedQuery = query.trim();
  if (!trimmedKey || !trimmedQuery) return [];

  const fetchFn = options.fetchFn ?? fetch;
  try {
    const req = buildTmdbAuthRequest(buildTmdbSearchEndpoint(trimmedQuery), trimmedKey);
    const res = await fetchWithRateLimitRetry(
      req.url,
      req.init,
      fetchFn,
      options.maxRetries ?? 3,
      options.sleepFn ?? DEFAULT_SLEEP,
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );
    if (!res.ok) return [];
    return parseTmdbSearchResults((await res.json()) as TmdbSearchResponseRaw);
  } catch {
    return [];
  }
}

/**
 * Looks up the real IMDb id of a TMDB movie/show. Returns null when unavailable.
 */
export async function fetchTmdbExternalIds(
  mediaType: TmdbSearchMediaType,
  tmdbId: number,
  apiKey: string,
  options: TmdbRequestOptions = {}
): Promise<{ imdbId: string | null }> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) return { imdbId: null };

  const fetchFn = options.fetchFn ?? fetch;
  try {
    const req = buildTmdbAuthRequest(
      buildTmdbExternalIdsEndpoint(mediaType, tmdbId),
      trimmedKey
    );
    const res = await fetchWithRateLimitRetry(
      req.url,
      req.init,
      fetchFn,
      options.maxRetries ?? 3,
      options.sleepFn ?? DEFAULT_SLEEP,
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );
    if (!res.ok) return { imdbId: null };
    return { imdbId: extractImdbIdFromExternalIds((await res.json()) as TmdbExternalIdsResponse) };
  } catch {
    return { imdbId: null };
  }
}