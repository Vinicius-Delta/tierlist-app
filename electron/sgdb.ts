import type { SgdbSearchResult } from '../shared/ipc';
import {
  buildSgdbAuthRequest,
  buildSgdbGridsEndpoint,
  buildSgdbHeroesEndpoint,
  buildSgdbSearchEndpoint,
  collectSgdbGalleryEntries,
  MAX_SGDB_SEARCH_RESULTS,
  rankSgdbSearchMatches,
  releaseDateToYear,
  sanitizeSgdbImageUrl,
  selectBestSgdbGrid,
  type SgdbApiResponse,
  type SgdbGalleryItem,
  type SgdbImageRaw,
  type SgdbSearchGameRaw,
} from '../shared/sgdb';
import { fetchWithRateLimitRetry, withTimeoutSignal } from './tmdb';

const DEFAULT_SLEEP = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_SGDB_IMAGE_BYTES = 20 * 1024 * 1024;

export interface SgdbResolveInput {
  imdbId: string;
  title: string;
  year?: number;
  force?: boolean;
}

export interface SgdbResolveResult {
  imdbId: string;
  title: string;
  posterState: 'ok' | 'missing';
  sgdbId?: number;
}

export interface SgdbPosterStore {
  hasPoster: (imdbId: string) => Promise<boolean>;
  writePoster: (imdbId: string, bytes: Uint8Array) => Promise<void>;
}

export interface SgdbRequestOptions {
  fetchFn?: typeof fetch;
  maxRetries?: number;
  sleepFn?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

export interface SgdbResolveOptions extends SgdbRequestOptions {
  concurrency?: number;
  onProgress?: (done: number, total: number, result: SgdbResolveResult) => void;
}

export interface SgdbGalleryOptions extends SgdbRequestOptions {
  maxGrids?: number;
  maxHeroes?: number;
}

export interface SgdbGalleryResult {
  items: SgdbGalleryItem[];
  hasSgdbKey: boolean;
  sgdbId?: number;
}

export async function testSgdbKey(
  apiKey: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<{ ok: boolean; message: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { ok: false, message: 'Enter a SteamGridDB API key.' };
  }

  try {
    const req = buildSgdbAuthRequest(buildSgdbSearchEndpoint('portal'), trimmed);
    const res = await fetchFn(req.url, withTimeoutSignal(req.init, timeoutMs));
    if (res.ok) {
      return { ok: true, message: 'SteamGridDB key verified.' };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: 'Invalid SteamGridDB API key (401).' };
    }
    return { ok: false, message: `SteamGridDB returned HTTP ${res.status}.` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error reaching SteamGridDB.',
    };
  }
}

export async function fetchSgdbImageBytes(
  rawUrl: string,
  options: SgdbRequestOptions = {}
): Promise<Uint8Array | null> {
  let safeUrl: string;
  try {
    safeUrl = sanitizeSgdbImageUrl(rawUrl);
  } catch {
    return null;
  }

  const fetchFn = options.fetchFn ?? fetch;
  const maxRetries = options.maxRetries ?? 3;
  const sleepFn = options.sleepFn ?? DEFAULT_SLEEP;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const res = await fetchWithRateLimitRetry(safeUrl, {}, fetchFn, maxRetries, sleepFn, timeoutMs);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_SGDB_IMAGE_BYTES) return null;
    return bytes;
  } catch {
    return null;
  }
}

async function fetchGameSearchHits(
  title: string,
  apiKey: string,
  fetchFn: typeof fetch,
  maxRetries: number,
  sleepFn: (ms: number) => Promise<void>,
  timeoutMs: number
): Promise<SgdbSearchGameRaw[]> {
  const req = buildSgdbAuthRequest(buildSgdbSearchEndpoint(title), apiKey);
  const res = await fetchWithRateLimitRetry(req.url, req.init, fetchFn, maxRetries, sleepFn, timeoutMs);
  if (!res.ok) return [];
  const payload = (await res.json()) as SgdbApiResponse<SgdbSearchGameRaw[]>;
  return Array.isArray(payload.data) ? payload.data : [];
}

async function fetchGridsForGame(
  sgdbId: number,
  apiKey: string,
  fetchFn: typeof fetch,
  maxRetries: number,
  sleepFn: (ms: number) => Promise<void>,
  timeoutMs: number,
  dimensions?: string
): Promise<SgdbImageRaw[]> {
  const req = buildSgdbAuthRequest(
    buildSgdbGridsEndpoint(sgdbId, { dimensions, types: 'static', nsfw: false, humor: false }),
    apiKey
  );
  const res = await fetchWithRateLimitRetry(req.url, req.init, fetchFn, maxRetries, sleepFn, timeoutMs);
  if (!res.ok) return [];
  const payload = (await res.json()) as SgdbApiResponse<SgdbImageRaw[]>;
  return Array.isArray(payload.data) ? payload.data : [];
}

async function fetchBestGridForGame(
  sgdbId: number,
  apiKey: string,
  fetchFn: typeof fetch,
  maxRetries: number,
  sleepFn: (ms: number) => Promise<void>,
  timeoutMs: number
): Promise<SgdbImageRaw | null> {
  const exactGrids = await fetchGridsForGame(
    sgdbId,
    apiKey,
    fetchFn,
    maxRetries,
    sleepFn,
    timeoutMs,
    '600x900'
  );
  const exactBest = selectBestSgdbGrid(exactGrids);
  if (exactBest) return exactBest;

  const fallbackGrids = await fetchGridsForGame(
    sgdbId,
    apiKey,
    fetchFn,
    maxRetries,
    sleepFn,
    timeoutMs
  );
  return selectBestSgdbGrid(fallbackGrids);
}

/**
 * Resolves SteamGridDB game covers for imported Video Games items.
 * Prefers 600x900 static non-NSFW/non-humor grids with portrait fallback and blank overview.
 */
export async function resolveSgdbPosters(
  items: SgdbResolveInput[],
  apiKey: string,
  store: SgdbPosterStore,
  options: SgdbResolveOptions = {}
): Promise<SgdbResolveResult[]> {
  const fetchFn = options.fetchFn ?? fetch;
  const concurrency = Math.max(1, options.concurrency ?? 3);
  const maxRetries = options.maxRetries ?? 3;
  const sleepFn = options.sleepFn ?? DEFAULT_SLEEP;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const total = items.length;

  if (total === 0) return [];

  const trimmedKey = apiKey.trim();
  const results = new Array<SgdbResolveResult>(total);
  let cursor = 0;
  let completed = 0;

  async function processOne(item: SgdbResolveInput): Promise<SgdbResolveResult> {
    const alreadyCached = await store.hasPoster(item.imdbId);
    const skipDownload = alreadyCached && !item.force;
    if (!trimmedKey || !item.title.trim()) {
      return {
        imdbId: item.imdbId,
        title: item.title,
        posterState: alreadyCached ? 'ok' : 'missing',
      };
    }

    try {
      const hits = await fetchGameSearchHits(
        item.title,
        trimmedKey,
        fetchFn,
        maxRetries,
        sleepFn,
        timeoutMs
      );
      const ranked = rankSgdbSearchMatches(hits, item.title, item.year);
      const match = ranked[0];
      if (!match) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          posterState: alreadyCached ? 'ok' : 'missing',
        };
      }

      if (skipDownload) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          posterState: 'ok',
          sgdbId: match.id,
        };
      }

      const bestGrid = await fetchBestGridForGame(
        match.id,
        trimmedKey,
        fetchFn,
        maxRetries,
        sleepFn,
        timeoutMs
      );
      if (!bestGrid?.url) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          posterState: alreadyCached ? 'ok' : 'missing',
          sgdbId: match.id,
        };
      }

      const bytes = await fetchSgdbImageBytes(bestGrid.url, {
        fetchFn,
        maxRetries,
        sleepFn,
        timeoutMs,
      });
      if (!bytes) {
        return {
          imdbId: item.imdbId,
          title: item.title,
          posterState: alreadyCached ? 'ok' : 'missing',
          sgdbId: match.id,
        };
      }

      await store.writePoster(item.imdbId, bytes);
      return {
        imdbId: item.imdbId,
        title: item.title,
        posterState: 'ok',
        sgdbId: match.id,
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
 * Searches SteamGridDB by name and attaches each hit's best portrait cover URL/thumb
 * (bounded concurrency so results stay fast).
 */
export async function searchSgdbGames(
  query: string,
  apiKey: string,
  options: SgdbRequestOptions = {}
): Promise<SgdbSearchResult[]> {
  const trimmedKey = apiKey.trim();
  const trimmedQuery = query.trim();
  if (!trimmedKey || !trimmedQuery) return [];

  const fetchFn = options.fetchFn ?? fetch;
  const maxRetries = options.maxRetries ?? 3;
  const sleepFn = options.sleepFn ?? DEFAULT_SLEEP;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const rawHits = await fetchGameSearchHits(
      trimmedQuery,
      trimmedKey,
      fetchFn,
      maxRetries,
      sleepFn,
      timeoutMs
    );
    const ranked = rankSgdbSearchMatches(rawHits, trimmedQuery).slice(0, MAX_SGDB_SEARCH_RESULTS);
    const results = new Array<SgdbSearchResult>(ranked.length);

    let cursor = 0;
    const workerCount = Math.min(4, ranked.length);
    async function worker(): Promise<void> {
      while (true) {
        const idx = cursor;
        cursor += 1;
        if (idx >= ranked.length) return;
        const game = ranked[idx];
        let gridUrl: string | undefined;
        let thumbUrl: string | undefined;
        try {
          const bestGrid = await fetchBestGridForGame(
            game.id,
            trimmedKey,
            fetchFn,
            maxRetries,
            sleepFn,
            timeoutMs
          );
          if (bestGrid?.url) {
            try {
              gridUrl = sanitizeSgdbImageUrl(bestGrid.url);
            } catch {
              gridUrl = undefined;
            }
          }
          if (bestGrid?.thumb) {
            try {
              thumbUrl = sanitizeSgdbImageUrl(bestGrid.thumb);
            } catch {
              thumbUrl = gridUrl;
            }
          } else {
            thumbUrl = gridUrl;
          }
        } catch {
          gridUrl = undefined;
          thumbUrl = undefined;
        }
        results[idx] = {
          sgdbId: game.id,
          title: game.name.trim(),
          year: releaseDateToYear(game.release_date),
          verified: game.verified,
          ...(gridUrl ? { gridUrl } : {}),
          ...(thumbUrl ? { thumbUrl } : {}),
        };
      }
    }

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return results;
  } catch {
    return [];
  }
}

/**
 * Resolves SteamGridDB alternate portrait grids and static wide heroes on demand.
 */
export async function resolveSgdbGallery(
  title: string,
  apiKey: string,
  existingSgdbId?: number,
  year?: number,
  options: SgdbGalleryOptions = {}
): Promise<SgdbGalleryResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return {
      items: [],
      hasSgdbKey: false,
      ...(existingSgdbId ? { sgdbId: existingSgdbId } : {}),
    };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const maxRetries = options.maxRetries ?? 3;
  const sleepFn = options.sleepFn ?? DEFAULT_SLEEP;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxGrids = options.maxGrids ?? 16;
  const maxHeroes = options.maxHeroes ?? 24;

  try {
    let sgdbId = existingSgdbId;
    if (!sgdbId && title.trim()) {
      const hits = await fetchGameSearchHits(
        title,
        trimmedKey,
        fetchFn,
        maxRetries,
        sleepFn,
        timeoutMs
      );
      sgdbId = rankSgdbSearchMatches(hits, title, year)[0]?.id;
    }

    if (!sgdbId) {
      return { items: [], hasSgdbKey: true };
    }

    const [gridsRaw, heroesRes] = await Promise.all([
      fetchGridsForGame(sgdbId, trimmedKey, fetchFn, maxRetries, sleepFn, timeoutMs),
      (async () => {
        const req = buildSgdbAuthRequest(
          buildSgdbHeroesEndpoint(sgdbId, { types: 'static', nsfw: false, humor: false }),
          trimmedKey
        );
        const res = await fetchWithRateLimitRetry(
          req.url,
          req.init,
          fetchFn,
          maxRetries,
          sleepFn,
          timeoutMs
        );
        if (!res.ok) return [] as SgdbImageRaw[];
        const payload = (await res.json()) as SgdbApiResponse<SgdbImageRaw[]>;
        return Array.isArray(payload.data) ? payload.data : [];
      })(),
    ]);

    const seen = new Set<string>();
    const heroes = collectSgdbGalleryEntries(heroesRes, 'hero', maxHeroes, seen);
    const grids = collectSgdbGalleryEntries(gridsRaw, 'grid', maxGrids, seen);

    return {
      items: [...heroes, ...grids],
      hasSgdbKey: true,
      sgdbId,
    };
  } catch {
    return {
      items: [],
      hasSgdbKey: true,
      ...(existingSgdbId ? { sgdbId: existingSgdbId } : {}),
    };
  }
}
