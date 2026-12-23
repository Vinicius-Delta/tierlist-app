import type {
  AppSettings,
  ElectronApi,
  GalleryImage,
  JpgFilePayload,
  Library,
  PosterProgress,
  SettingsUpdateInput,
  SgdbSearchResult,
} from '@/types';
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
  type SgdbImageRaw,
  type SgdbSearchGameRaw,
} from '../../shared/sgdb';
import {
  buildTmdbAuthRequest,
  buildTmdbExternalIdsEndpoint,
  buildTmdbImagesEndpoint,
  buildTmdbSearchEndpoint,
  collectTmdbImageEntries,
  extractImdbIdFromExternalIds,
  extractTmdbFindMatch,
  parseTmdbSearchResults,
  sanitizeTmdbFilePath,
  tmdbImageSizeForVariant,
  type TmdbExternalIdsResponse,
  type TmdbFindResponse,
  type TmdbImagesResponse,
  type TmdbSearchResponseRaw,
} from '../../shared/tmdb';

const LIB_KEY = 'tierlist:library:v1';
const SETTINGS_KEY = 'tierlist:browser-tmdb-key:v1';
const SGDB_SETTINGS_KEY = 'tierlist:browser-sgdb-key:v1';

const EMPTY_LIBRARY: Library = {
  version: 1,
  lists: [],
  order: [],
  activeId: null,
};

const memoryPosters = new Map<string, Uint8Array>();
const memoryGalleryLocal = new Map<string, Array<{ image: GalleryImage; bytes: Uint8Array }>>();

export function formatIpcError(err: unknown, fallback = 'Operation failed.'): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `••••••••${trimmed.slice(-4)}`;
}

function pickBrowserFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    document.body.appendChild(input);

    const cleanup = () => {
      input.remove();
    };

    input.addEventListener('change', () => {
      const file = input.files?.[0] ?? null;
      cleanup();
      resolve(file);
    });

    input.addEventListener('cancel', () => {
      cleanup();
      resolve(null);
    });

    input.click();
  });
}

function triggerBrowserDownload(filename: string, bytes: Uint8Array): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'image/jpeg' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function createBrowserShim(): ElectronApi {
  return {
    isElectron: false,
    library: {
      async load(): Promise<Library> {
        try {
          const raw = localStorage.getItem(LIB_KEY);
          if (!raw) return EMPTY_LIBRARY;
          const parsed = JSON.parse(raw) as Library;
          if (parsed && parsed.version === 1 && Array.isArray(parsed.lists)) {
            return parsed;
          }
          return EMPTY_LIBRARY;
        } catch {
          return EMPTY_LIBRARY;
        }
      },
      async save(library: Library): Promise<void> {
        localStorage.setItem(LIB_KEY, JSON.stringify(library));
      },
    },
    settings: {
      async get(): Promise<AppSettings> {
        const key = localStorage.getItem(SETTINGS_KEY) ?? '';
        const sgdbKey = localStorage.getItem(SGDB_SETTINGS_KEY) ?? '';
        return {
          hasTmdbKey: Boolean(key),
          ...(key ? { maskedTmdbKey: maskKey(key) } : {}),
          hasSgdbKey: Boolean(sgdbKey),
          ...(sgdbKey ? { maskedSgdbKey: maskKey(sgdbKey) } : {}),
        };
      },
      async set(input: SettingsUpdateInput): Promise<AppSettings> {
        if (input.tmdbKey !== undefined) {
          const trimmed = input.tmdbKey.trim();
          if (!trimmed) localStorage.removeItem(SETTINGS_KEY);
          else localStorage.setItem(SETTINGS_KEY, trimmed);
        }
        if (input.sgdbKey !== undefined) {
          const trimmed = input.sgdbKey.trim();
          if (!trimmed) localStorage.removeItem(SGDB_SETTINGS_KEY);
          else localStorage.setItem(SGDB_SETTINGS_KEY, trimmed);
        }
        const key = localStorage.getItem(SETTINGS_KEY) ?? '';
        const sgdbKey = localStorage.getItem(SGDB_SETTINGS_KEY) ?? '';
        return {
          hasTmdbKey: Boolean(key),
          ...(key ? { maskedTmdbKey: maskKey(key) } : {}),
          hasSgdbKey: Boolean(sgdbKey),
          ...(sgdbKey ? { maskedSgdbKey: maskKey(sgdbKey) } : {}),
        };
      },
      async testTmdb(tmdbKey?: string): Promise<{ ok: boolean; message: string }> {
        const key = (tmdbKey?.trim() || localStorage.getItem(SETTINGS_KEY) || '').trim();
        if (!key) {
          return { ok: false, message: 'Enter a TMDB v3 API key or v4 read token.' };
        }
        try {
          const req = buildTmdbAuthRequest('https://api.themoviedb.org/3/configuration', key);
          const res = await fetch(req.url, req.init);
          if (res.ok) return { ok: true, message: 'TMDB key verified.' };
          return { ok: false, message: `TMDB returned HTTP ${res.status}.` };
        } catch (err) {
          return {
            ok: false,
            message: err instanceof Error ? err.message : 'Network error reaching TMDB.',
          };
        }
      },
      async testSgdb(sgdbKey?: string): Promise<{ ok: boolean; message: string }> {
        const key = (sgdbKey?.trim() || localStorage.getItem(SGDB_SETTINGS_KEY) || '').trim();
        if (!key) {
          return { ok: false, message: 'Enter a SteamGridDB API key.' };
        }
        try {
          const req = buildSgdbAuthRequest(buildSgdbSearchEndpoint('portal'), key);
          const res = await fetch(req.url, req.init);
          if (res.ok) return { ok: true, message: 'SteamGridDB key verified.' };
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
      },
    },
    sgdb: {
      async search(query) {
        const key = (localStorage.getItem(SGDB_SETTINGS_KEY) ?? '').trim();
        if (!key) return { hasSgdbKey: false, results: [] };
        try {
          const req = buildSgdbAuthRequest(buildSgdbSearchEndpoint(query), key);
          const res = await fetch(req.url, req.init);
          if (!res.ok) return { hasSgdbKey: true, results: [] };
          const payload = (await res.json()) as SgdbApiResponse<SgdbSearchGameRaw[]>;
          const ranked = rankSgdbSearchMatches(payload.data ?? [], query).slice(
            0,
            MAX_SGDB_SEARCH_RESULTS
          );
          const results: SgdbSearchResult[] = [];
          for (const game of ranked) {
            let gridUrl: string | undefined;
            let thumbUrl: string | undefined;
            try {
              const gReq = buildSgdbAuthRequest(
                buildSgdbGridsEndpoint(game.id, { dimensions: '600x900' }),
                key
              );
              const gRes = await fetch(gReq.url, gReq.init);
              const gPayload = gRes.ok
                ? ((await gRes.json()) as SgdbApiResponse<SgdbImageRaw[]>)
                : { data: [] };
              let best = selectBestSgdbGrid(gPayload.data ?? []);
              if (!best) {
                const fbReq = buildSgdbAuthRequest(buildSgdbGridsEndpoint(game.id), key);
                const fbRes = await fetch(fbReq.url, fbReq.init);
                const fbPayload = fbRes.ok
                  ? ((await fbRes.json()) as SgdbApiResponse<SgdbImageRaw[]>)
                  : { data: [] };
                best = selectBestSgdbGrid(fbPayload.data ?? []);
              }
              if (best?.url) gridUrl = sanitizeSgdbImageUrl(best.url);
              thumbUrl = best?.thumb ? sanitizeSgdbImageUrl(best.thumb) : gridUrl;
            } catch {
              gridUrl = undefined;
              thumbUrl = undefined;
            }
            results.push({
              sgdbId: game.id,
              title: game.name.trim(),
              year: releaseDateToYear(game.release_date),
              verified: game.verified,
              ...(gridUrl ? { gridUrl } : {}),
              ...(thumbUrl ? { thumbUrl } : {}),
            });
          }
          return { hasSgdbKey: true, results };
        } catch {
          return { hasSgdbKey: true, results: [] };
        }
      },
      async thumbnail(url) {
        try {
          const safe = sanitizeSgdbImageUrl(url);
          const res = await fetch(safe);
          return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
        } catch {
          return null;
        }
      },
      async downloadPoster(imdbId, url) {
        try {
          const safe = sanitizeSgdbImageUrl(url);
          const res = await fetch(safe);
          if (!res.ok) return { ok: false };
          const bytes = new Uint8Array(await res.arrayBuffer());
          if (bytes.byteLength === 0) return { ok: false };
          memoryPosters.set(imdbId, bytes);
          return { ok: true, bytes };
        } catch {
          return { ok: false };
        }
      },
    },
    tmdb: {
      async search(query) {
        const key = (localStorage.getItem(SETTINGS_KEY) ?? '').trim();
        if (!key) return { hasTmdbKey: false, results: [] };
        try {
          const req = buildTmdbAuthRequest(buildTmdbSearchEndpoint(query), key);
          const res = await fetch(req.url, req.init);
          if (!res.ok) return { hasTmdbKey: true, results: [] };
          return {
            hasTmdbKey: true,
            results: parseTmdbSearchResults((await res.json()) as TmdbSearchResponseRaw),
          };
        } catch {
          return { hasTmdbKey: true, results: [] };
        }
      },
      async externalIds(mediaType, tmdbId) {
        const key = (localStorage.getItem(SETTINGS_KEY) ?? '').trim();
        if (!key) return { imdbId: null };
        try {
          const req = buildTmdbAuthRequest(buildTmdbExternalIdsEndpoint(mediaType, tmdbId), key);
          const res = await fetch(req.url, req.init);
          if (!res.ok) return { imdbId: null };
          return {
            imdbId: extractImdbIdFromExternalIds((await res.json()) as TmdbExternalIdsResponse),
          };
        } catch {
          return { imdbId: null };
        }
      },
      async thumbnail(posterPath) {
        try {
          const res = await fetch(`https://image.tmdb.org/t/p/w185${sanitizeTmdbFilePath(posterPath)}`);
          return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
        } catch {
          return null;
        }
      },
      async downloadPoster(imdbId, posterPath) {
        try {
          const safePath = sanitizeTmdbFilePath(posterPath);
          const res = await fetch(`https://image.tmdb.org/t/p/w500${safePath}`);
          if (!res.ok) return { ok: false };
          const bytes = new Uint8Array(await res.arrayBuffer());
          if (bytes.byteLength === 0) return { ok: false };
          memoryPosters.set(imdbId, bytes);
          return { ok: true, bytes };
        } catch {
          return { ok: false };
        }
      },
    },
    dialog: {
      async openCsv() {
        const file = await pickBrowserFile('.csv,text/csv');
        if (!file) return null;
        return { name: file.name, content: await file.text() };
      },
      async openJson() {
        const file = await pickBrowserFile('.json,application/json');
        if (!file) return null;
        return { name: file.name, content: await file.text() };
      },
      async saveJson(library: Library, suggestedName: string) {
        const name = suggestedName.toLowerCase().endsWith('.json')
          ? suggestedName
          : `${suggestedName}.json`;
        const blob = new Blob([JSON.stringify(library, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        return { savedPath: name };
      },
      async saveJpg(bytes: Uint8Array, suggestedName: string) {
        const name = suggestedName.toLowerCase().endsWith('.jpg')
          ? suggestedName
          : `${suggestedName}.jpg`;
        triggerBrowserDownload(name, bytes);
        return { savedPath: name };
      },
      async saveJpgSet(files: JpgFilePayload[], suggestedFolder: string) {
        const savedPaths: string[] = [];
        files.forEach((f, idx) => {
          const filename = `${suggestedFolder}-${f.filename}`;
          setTimeout(() => triggerBrowserDownload(filename, f.bytes), idx * 120);
          savedPaths.push(filename);
        });
        return { savedPaths, folder: suggestedFolder };
      },
    },
    posters: {
      async resolve(items, onProgress) {
        const key = (localStorage.getItem(SETTINGS_KEY) ?? '').trim();
        const sgdbKey = (localStorage.getItem(SGDB_SETTINGS_KEY) ?? '').trim();
        const total = items.length;
        const out: PosterProgress[] = [];

        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          let posterState: PosterProgress['posterState'] = memoryPosters.has(item.imdbId)
            ? 'ok'
            : 'missing';
          let overview: string | undefined;
          let sgdbId: number | undefined;

          if (item.bucket === 'games') {
            if (sgdbKey && (posterState !== 'ok' || item.force)) {
              try {
                const req = buildSgdbAuthRequest(buildSgdbSearchEndpoint(item.title), sgdbKey);
                const res = await fetch(req.url, req.init);
                if (res.ok) {
                  const payload = (await res.json()) as SgdbApiResponse<SgdbSearchGameRaw[]>;
                  const match = rankSgdbSearchMatches(payload.data ?? [], item.title, item.year)[0];
                  if (match) {
                    sgdbId = match.id;
                    const gReq = buildSgdbAuthRequest(
                      buildSgdbGridsEndpoint(match.id, { dimensions: '600x900' }),
                      sgdbKey
                    );
                    const gRes = await fetch(gReq.url, gReq.init);
                    const gPayload = gRes.ok
                      ? ((await gRes.json()) as SgdbApiResponse<SgdbImageRaw[]>)
                      : { data: [] };
                    let best = selectBestSgdbGrid(gPayload.data ?? []);
                    if (!best) {
                      const fbReq = buildSgdbAuthRequest(buildSgdbGridsEndpoint(match.id), sgdbKey);
                      const fbRes = await fetch(fbReq.url, fbReq.init);
                      const fbPayload = fbRes.ok
                        ? ((await fbRes.json()) as SgdbApiResponse<SgdbImageRaw[]>)
                        : { data: [] };
                      best = selectBestSgdbGrid(fbPayload.data ?? []);
                    }
                    if (best?.url) {
                      const safeUrl = sanitizeSgdbImageUrl(best.url);
                      const imgRes = await fetch(safeUrl);
                      if (imgRes.ok) {
                        memoryPosters.set(item.imdbId, new Uint8Array(await imgRes.arrayBuffer()));
                        posterState = 'ok';
                      }
                    }
                  }
                }
              } catch {
                // Keep missing placeholder on browser CORS/network error
              }
            }
          } else if (key && (posterState !== 'ok' || item.force)) {
            try {
              const req = buildTmdbAuthRequest(
                `https://api.themoviedb.org/3/find/${encodeURIComponent(
                  item.imdbId
                )}?external_source=imdb_id`,
                key
              );
              const res = await fetch(req.url, req.init);
              if (res.ok) {
                const json = (await res.json()) as TmdbFindResponse;
                const match = extractTmdbFindMatch(json)?.match;
                overview = match?.overview?.trim() || undefined;
                if (match?.poster_path) {
                  const safePath = sanitizeTmdbFilePath(match.poster_path);
                  const imgRes = await fetch(`https://image.tmdb.org/t/p/w500${safePath}`);
                  if (imgRes.ok) {
                    const bytes = new Uint8Array(await imgRes.arrayBuffer());
                    memoryPosters.set(item.imdbId, bytes);
                    posterState = 'ok';
                  }
                }
              }
            } catch {
              // Keep missing placeholder on browser CORS/network error
            }
          }

          const progress: PosterProgress = {
            done: i + 1,
            total,
            imdbId: item.imdbId,
            title: item.title,
            overview,
            posterState,
            ...(sgdbId ? { sgdbId } : {}),
          };
          out.push(progress);
          onProgress(progress);
        }

        return out;
      },
      async read(imdbId) {
        return memoryPosters.get(imdbId) ?? null;
      },
      async replace(imdbId) {
        const file = await pickBrowserFile('image/jpeg,image/png,image/webp');
        if (!file) return { ok: false };
        const bytes = new Uint8Array(await file.arrayBuffer());
        memoryPosters.set(imdbId, bytes);
        return { ok: true, bytes };
      },
    },
    gallery: {
      async list(imdbId, identity, options) {
        const localItems = (memoryGalleryLocal.get(imdbId) ?? []).map((entry) => entry.image);
        const key = (localStorage.getItem(SETTINGS_KEY) ?? '').trim();
        const sgdbKey = (localStorage.getItem(SGDB_SETTINGS_KEY) ?? '').trim();

        if (options?.provider === 'sgdb') {
          if (!sgdbKey) {
            return {
              items: localItems,
              hasTmdbKey: Boolean(key),
              hasSgdbKey: false,
              galleryProvider: 'sgdb',
              ...(options.sgdbId ? { sgdbId: options.sgdbId } : {}),
            };
          }
          try {
            let sgdbId = options.sgdbId;
            if (!sgdbId && options.title?.trim()) {
              const sReq = buildSgdbAuthRequest(buildSgdbSearchEndpoint(options.title), sgdbKey);
              const sRes = await fetch(sReq.url, sReq.init);
              if (sRes.ok) {
                const payload = (await sRes.json()) as SgdbApiResponse<SgdbSearchGameRaw[]>;
                sgdbId = rankSgdbSearchMatches(payload.data ?? [], options.title, options.year)[0]?.id;
              }
            }
            if (!sgdbId) {
              return { items: localItems, hasTmdbKey: Boolean(key), hasSgdbKey: true, galleryProvider: 'sgdb' };
            }
            const gReq = buildSgdbAuthRequest(buildSgdbGridsEndpoint(sgdbId), sgdbKey);
            const hReq = buildSgdbAuthRequest(buildSgdbHeroesEndpoint(sgdbId), sgdbKey);
            const [gRes, hRes] = await Promise.all([fetch(gReq.url, gReq.init), fetch(hReq.url, hReq.init)]);
            const gData = gRes.ok ? ((await gRes.json()) as SgdbApiResponse<SgdbImageRaw[]>).data : [];
            const hData = hRes.ok ? ((await hRes.json()) as SgdbApiResponse<SgdbImageRaw[]>).data : [];
            const seen = new Set<string>();
            const heroes = collectSgdbGalleryEntries(hData, 'hero', 24, seen);
            const grids = collectSgdbGalleryEntries(gData, 'grid', 16, seen);
            return {
              items: [...localItems, ...heroes, ...grids],
              hasTmdbKey: Boolean(key),
              hasSgdbKey: true,
              galleryProvider: 'sgdb',
              sgdbId,
            };
          } catch {
            return {
              items: localItems,
              hasTmdbKey: Boolean(key),
              hasSgdbKey: true,
              galleryProvider: 'sgdb',
              ...(options.sgdbId ? { sgdbId: options.sgdbId } : {}),
            };
          }
        }

        if (!key) {
          return {
            items: localItems,
            hasTmdbKey: false,
            hasSgdbKey: Boolean(sgdbKey),
            galleryProvider: 'tmdb',
            ...(identity ? { tmdbIdentity: identity } : {}),
          };
        }

        let resolved = identity;
        try {
          if (!resolved) {
            const findReq = buildTmdbAuthRequest(
              `https://api.themoviedb.org/3/find/${encodeURIComponent(imdbId)}?external_source=imdb_id`,
              key
            );
            const findRes = await fetch(findReq.url, findReq.init);
            if (findRes.ok) {
              const findJson = (await findRes.json()) as TmdbFindResponse;
              resolved = extractTmdbFindMatch(findJson)?.identity;
            }
          }

          if (!resolved) {
            return { items: localItems, hasTmdbKey: true };
          }

          const imgReq = buildTmdbAuthRequest(buildTmdbImagesEndpoint(resolved), key);
          const imgRes = await fetch(imgReq.url, imgReq.init);
          if (!imgRes.ok) {
            return { items: localItems, hasTmdbKey: true, tmdbIdentity: resolved };
          }

          const imgJson = (await imgRes.json()) as TmdbImagesResponse;
          const seen = new Set<string>();
          const backdrops = collectTmdbImageEntries(imgJson.backdrops, 'backdrop', 24, seen);
          const stills = collectTmdbImageEntries(imgJson.stills, 'still', 24, seen);
          const posters = collectTmdbImageEntries(imgJson.posters, 'poster', 16, seen);

          return {
            items: [...localItems, ...backdrops, ...stills, ...posters],
            hasTmdbKey: true,
            tmdbIdentity: resolved,
          };
        } catch {
          return {
            items: localItems,
            hasTmdbKey: true,
            ...(resolved ? { tmdbIdentity: resolved } : {}),
          };
        }
      },
      async readImage(imdbId, imageId, variant, filePath, kind, url) {
        if (imageId.startsWith('local:')) {
          return (
            memoryGalleryLocal.get(imdbId)?.find((entry) => entry.image.id === imageId)?.bytes ??
            null
          );
        }
        if (imageId.startsWith('sgdb:')) {
          if (!url) return null;
          try {
            const safeUrl = sanitizeSgdbImageUrl(url);
            const res = await fetch(safeUrl);
            if (!res.ok) return null;
            return new Uint8Array(await res.arrayBuffer());
          } catch {
            return null;
          }
        }
        if (!filePath) return null;
        try {
          const cleanPath = sanitizeTmdbFilePath(filePath);
          const size = tmdbImageSizeForVariant(variant, kind);
          const res = await fetch(`https://image.tmdb.org/t/p/${size}${cleanPath}`);
          if (!res.ok) return null;
          return new Uint8Array(await res.arrayBuffer());
        } catch {
          return null;
        }
      },
      async addLocal(imdbId) {
        const file = await pickBrowserFile('image/jpeg,image/png,image/webp');
        if (!file) return { ok: false };
        const bytes = new Uint8Array(await file.arrayBuffer());
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
        const image: GalleryImage = {
          id: `local:${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`,
          source: 'local',
          kind: 'custom',
        };
        const existing = memoryGalleryLocal.get(imdbId) ?? [];
        memoryGalleryLocal.set(imdbId, [{ image, bytes }, ...existing]);
        return { ok: true, image, bytes };
      },
      async removeLocal(imdbId, imageId) {
        const existing = memoryGalleryLocal.get(imdbId) ?? [];
        const next = existing.filter((entry) => entry.image.id !== imageId);
        memoryGalleryLocal.set(imdbId, next);
        return { ok: next.length !== existing.length };
      },
      async setAsPoster(imdbId, imageId, filePath, url) {
        let bytes: Uint8Array | null = null;
        if (imageId.startsWith('local:')) {
          bytes =
            memoryGalleryLocal.get(imdbId)?.find((entry) => entry.image.id === imageId)?.bytes ??
            null;
        } else if (imageId.startsWith('sgdb:')) {
          if (url) {
            try {
              const safeUrl = sanitizeSgdbImageUrl(url);
              const res = await fetch(safeUrl);
              if (res.ok) {
                bytes = new Uint8Array(await res.arrayBuffer());
              }
            } catch {
              bytes = null;
            }
          }
        } else if (filePath) {
          try {
            const cleanPath = sanitizeTmdbFilePath(filePath);
            const res = await fetch(`https://image.tmdb.org/t/p/w500${cleanPath}`);
            if (res.ok) {
              bytes = new Uint8Array(await res.arrayBuffer());
            }
          } catch {
            bytes = null;
          }
        }
        if (!bytes || bytes.byteLength === 0) return { ok: false };
        memoryPosters.set(imdbId, bytes);
        return { ok: true, bytes };
      },
    },
  };
}

declare global {
  interface Window {
    api?: ElectronApi;
  }
}

export const api: ElectronApi =
  typeof window !== 'undefined' && window.api ? window.api : createBrowserShim();
