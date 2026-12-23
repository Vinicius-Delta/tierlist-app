export const SGDB_API_BASE = 'https://www.steamgriddb.com/api/v2';

export const SGDB_ALLOWED_CDN_HOSTS = new Set([
  'cdn2.steamgriddb.com',
  'cdn.steamgriddb.com',
  'www.steamgriddb.com',
  's3.amazonaws.com',
]);

export const MAX_SGDB_SEARCH_RESULTS = 12;

export const PREFERRED_SGDB_PORTRAIT_DIMENSIONS = new Set(['600x900', '660x930', '342x482']);

export interface SgdbSearchGameRaw {
  id?: number;
  name?: string;
  release_date?: number | null;
  verified?: boolean;
  types?: string[];
}

export interface SgdbImageRaw {
  id?: number;
  score?: number;
  style?: string;
  width?: number;
  height?: number;
  nsfw?: boolean;
  humor?: boolean;
  url?: string;
  thumb?: string;
  mime?: string;
  upvotes?: number;
  downvotes?: number;
}

export interface SgdbApiResponse<T> {
  success?: boolean;
  data?: T;
  errors?: string[];
}

export interface SgdbGalleryItem {
  id: string;
  source: 'sgdb';
  kind: 'grid' | 'hero';
  url: string;
  thumbUrl: string;
  width?: number;
  height?: number;
}

export function buildSgdbAuthHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey.trim()}`,
    Accept: 'application/json',
  };
}

export function buildSgdbAuthRequest(
  url: string,
  apiKey: string
): { url: string; init: RequestInit } {
  return {
    url,
    init: {
      headers: buildSgdbAuthHeaders(apiKey),
    },
  };
}

export function buildSgdbSearchEndpoint(term: string): string {
  return `${SGDB_API_BASE}/search/autocomplete/${encodeURIComponent(term.trim())}`;
}

export function buildSgdbGridsEndpoint(
  gameId: number,
  options: { dimensions?: string; types?: string; nsfw?: boolean; humor?: boolean } = {}
): string {
  const params = new URLSearchParams();
  if (options.dimensions) params.set('dimensions', options.dimensions);
  params.set('types', options.types ?? 'static');
  params.set('nsfw', String(options.nsfw ?? false));
  params.set('humor', String(options.humor ?? false));
  return `${SGDB_API_BASE}/grids/game/${gameId}?${params.toString()}`;
}

export function buildSgdbHeroesEndpoint(
  gameId: number,
  options: { types?: string; nsfw?: boolean; humor?: boolean } = {}
): string {
  const params = new URLSearchParams();
  params.set('types', options.types ?? 'static');
  params.set('nsfw', String(options.nsfw ?? false));
  params.set('humor', String(options.humor ?? false));
  return `${SGDB_API_BASE}/heroes/game/${gameId}?${params.toString()}`;
}

/** Filename-safe synthetic ID for games added from SteamGridDB. */
export function sgdbSyntheticId(sgdbId: number): string {
  return `sgdb-${sgdbId}`;
}

export function isSgdbItemId(id: string): boolean {
  return /^sgdb-\d+$/.test(id);
}

/**
 * Validates that a SteamGridDB image URL uses HTTPS without credentials
 * and points to an allowlisted SteamGridDB CDN host.
 */
export function sanitizeSgdbImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('SteamGridDB image URL is empty.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid SteamGridDB image URL: "${raw}"`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`SteamGridDB image URL must use HTTPS: "${raw}"`);
  }

  if (parsed.username || parsed.password) {
    throw new Error(`SteamGridDB image URL must not contain credentials: "${raw}"`);
  }

  const host = parsed.hostname.toLowerCase();
  if (!SGDB_ALLOWED_CDN_HOSTS.has(host)) {
    throw new Error(`Disallowed SteamGridDB image host: "${host}"`);
  }

  if (host === 's3.amazonaws.com' && !parsed.pathname.startsWith('/steamgriddb/')) {
    throw new Error(`Disallowed S3 path for SteamGridDB image: "${parsed.pathname}"`);
  }

  return parsed.toString();
}

export function normalizeGameTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function releaseDateToYear(releaseDate?: number | null): number | undefined {
  if (typeof releaseDate !== 'number' || !Number.isFinite(releaseDate)) return undefined;
  const ms = releaseDate * 1000;
  const year = new Date(ms).getUTCFullYear();
  if (!Number.isInteger(year) || year < 1950 || year > 2100) return undefined;
  return year;
}

export function isValidSgdbGame(game: SgdbSearchGameRaw): game is SgdbSearchGameRaw & {
  id: number;
  name: string;
} {
  return (
    typeof game.id === 'number' &&
    Number.isInteger(game.id) &&
    game.id > 0 &&
    typeof game.name === 'string' &&
    game.name.trim().length > 0
  );
}

/**
 * Ranks SteamGridDB autocomplete matches by title similarity and release year.
 * Priority:
 *   1. Exact normalized title + exact year match
 *   2. Exact normalized title + year within ±1
 *   3. Exact normalized title (missing or other year)
 *   4. Prefix/substring match + exact year match
 *   5. Prefix/substring match
 *   6. Remaining hits
 * Tie-breakers: verified === true, closer release year (when known), then API order.
 */
export function rankSgdbSearchMatches(
  games: readonly SgdbSearchGameRaw[],
  queryTitle: string,
  queryYear?: number
): Array<SgdbSearchGameRaw & { id: number; name: string }> {
  const normQuery = normalizeGameTitle(queryTitle);
  const scored: Array<{
    game: SgdbSearchGameRaw & { id: number; name: string };
    tier: number;
    verified: number;
    yearDistance: number;
    index: number;
  }> = [];

  games.forEach((entry, index) => {
    if (!isValidSgdbGame(entry)) return;
    const normName = normalizeGameTitle(entry.name);
    const gameYear = releaseDateToYear(entry.release_date);

    const isExactTitle = normQuery.length > 0 && normName === normQuery;
    const isPartialTitle =
      !isExactTitle &&
      normQuery.length > 0 &&
      (normName.startsWith(normQuery) ||
        normName.includes(normQuery) ||
        normQuery.includes(normName));

    const hasExactYear = queryYear !== undefined && gameYear !== undefined && gameYear === queryYear;
    const hasCloseYear =
      queryYear !== undefined && gameYear !== undefined && Math.abs(gameYear - queryYear) <= 1;

    let tier = 1;
    if (isExactTitle && hasExactYear) tier = 6;
    else if (isExactTitle && hasCloseYear) tier = 5;
    else if (isExactTitle) tier = 4;
    else if (isPartialTitle && hasExactYear) tier = 3;
    else if (isPartialTitle) tier = 2;

    const yearDistance =
      queryYear !== undefined && gameYear !== undefined
        ? Math.abs(gameYear - queryYear)
        : Number.POSITIVE_INFINITY;

    scored.push({
      game: entry,
      tier,
      verified: entry.verified ? 1 : 0,
      yearDistance,
      index,
    });
  });

  scored.sort((a, b) => {
    if (b.tier !== a.tier) return b.tier - a.tier;
    if (b.verified !== a.verified) return b.verified - a.verified;
    if (a.yearDistance !== b.yearDistance) return a.yearDistance - b.yearDistance;
    return a.index - b.index;
  });

  return scored.map((item) => item.game);
}

export function isPortraitSgdbImage(img: SgdbImageRaw): boolean {
  return (
    typeof img.width === 'number' &&
    typeof img.height === 'number' &&
    img.width > 0 &&
    img.height > img.width
  );
}

function safeSgdbUrlOrNull(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return sanitizeSgdbImageUrl(raw);
  } catch {
    return null;
  }
}

function compareSgdbImagesByScore(
  a: { img: SgdbImageRaw; index: number },
  b: { img: SgdbImageRaw; index: number }
): number {
  const scoreA = typeof a.img.score === 'number' ? a.img.score : 0;
  const scoreB = typeof b.img.score === 'number' ? b.img.score : 0;
  if (scoreB !== scoreA) return scoreB - scoreA;
  const upA = typeof a.img.upvotes === 'number' ? a.img.upvotes : 0;
  const upB = typeof b.img.upvotes === 'number' ? b.img.upvotes : 0;
  if (upB !== upA) return upB - upA;
  return a.index - b.index;
}

/**
 * Selects the best static, non-NSFW, non-humor portrait grid:
 * 1. Highest-scored 600x900 grid
 * 2. Otherwise highest-scored other portrait grid (height > width), preferring standard portrait sizes (660x930, 342x482)
 * 3. Returns null if no safe portrait grid is available (never falls back to landscape).
 */
export function selectBestSgdbGrid(grids: readonly SgdbImageRaw[]): SgdbImageRaw | null {
  const exact600x900: Array<{ img: SgdbImageRaw; index: number }> = [];
  const preferredPortrait: Array<{ img: SgdbImageRaw; index: number }> = [];
  const otherPortrait: Array<{ img: SgdbImageRaw; index: number }> = [];

  grids.forEach((img, index) => {
    if (img.nsfw === true || img.humor === true) return;
    if (!isPortraitSgdbImage(img)) return;
    if (!safeSgdbUrlOrNull(img.url)) return;

    const dims = `${img.width}x${img.height}`;
    if (dims === '600x900') {
      exact600x900.push({ img, index });
    } else if (PREFERRED_SGDB_PORTRAIT_DIMENSIONS.has(dims)) {
      preferredPortrait.push({ img, index });
    } else {
      otherPortrait.push({ img, index });
    }
  });

  if (exact600x900.length > 0) {
    exact600x900.sort(compareSgdbImagesByScore);
    return exact600x900[0].img;
  }
  if (preferredPortrait.length > 0) {
    preferredPortrait.sort(compareSgdbImagesByScore);
    return preferredPortrait[0].img;
  }
  if (otherPortrait.length > 0) {
    otherPortrait.sort(compareSgdbImagesByScore);
    return otherPortrait[0].img;
  }
  return null;
}

export function collectSgdbGalleryEntries(
  entries: readonly SgdbImageRaw[] | undefined,
  kind: 'grid' | 'hero',
  limit: number,
  seen: Set<string>
): SgdbGalleryItem[] {
  if (!entries || entries.length === 0 || limit <= 0) return [];
  const ordered = entries
    .map((img, index) => ({ img, index }))
    .sort(compareSgdbImagesByScore);

  const out: SgdbGalleryItem[] = [];
  for (const { img, index } of ordered) {
    if (out.length >= limit) break;
    if (img.nsfw === true || img.humor === true) continue;
    if (kind === 'grid' && !isPortraitSgdbImage(img)) continue;
    const url = safeSgdbUrlOrNull(img.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const thumbUrl = safeSgdbUrlOrNull(img.thumb) ?? url;
    const entryId = typeof img.id === 'number' && Number.isInteger(img.id) ? String(img.id) : `${index}`;
    out.push({
      id: `sgdb:${kind}:${entryId}`,
      source: 'sgdb',
      kind,
      url,
      thumbUrl,
      width: typeof img.width === 'number' ? img.width : undefined,
      height: typeof img.height === 'number' ? img.height : undefined,
    });
  }
  return out;
}
