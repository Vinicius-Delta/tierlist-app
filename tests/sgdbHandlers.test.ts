import { beforeEach, describe, expect, it, vi } from 'vitest';

const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
const sgdbMock = vi.hoisted(() => ({
  fetchSgdbImageBytes: vi.fn(),
  resolveSgdbGallery: vi.fn(),
  resolveSgdbPosters: vi.fn(),
}));
const tmdbMock = vi.hoisted(() => ({
  fetchTmdbImageBytes: vi.fn(),
  resolveTmdbGallery: vi.fn(),
  resolveTmdbPosters: vi.fn(),
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => {
      handlers.set(channel, fn);
    },
  },
  BrowserWindow: { getFocusedWindow: () => null },
  dialog: { showOpenDialog: vi.fn() },
}));

vi.mock('../electron/sgdb', () => sgdbMock);
vi.mock('../electron/tmdb', () => tmdbMock);

import { registerGalleryHandlers } from '../electron/ipc/gallery';
import { resolveMixedPosters } from '../electron/ipc/posters';
import type { Storage } from '../electron/storage';

function makeStorageMock(): Storage {
  return {
    readTmdbKey: vi.fn(async () => 'tmdb-key'),
    readSgdbKey: vi.fn(async () => 'sgdb-key'),
    hasPoster: vi.fn(async () => false),
    writePoster: vi.fn(async () => {}),
    listLocalGalleryImages: vi.fn(async () => []),
    readLocalGalleryImage: vi.fn(async () => null),
  } as unknown as Storage;
}

describe('mixed-bucket poster routing', () => {
  it('routes games to SteamGridDB and non-games to TMDB with shared progress totals', async () => {
    const progressEvents: Array<{ done: number; total: number; imdbId: string; sgdbId?: number }> = [];
    const resolveTmdb = vi.fn(async (items, _key, _store, opts) => {
      for (let i = 0; i < items.length; i += 1) {
        opts?.onProgress?.(i + 1, items.length, {
          imdbId: items[i].imdbId,
          title: items[i].title,
          overview: 'Movie plot',
          posterState: 'ok',
          tmdbIdentity: { tmdbId: 603, tmdbMediaType: 'movie' },
        });
      }
      return [];
    });
    const resolveSgdb = vi.fn(async (items, _key, _store, opts) => {
      for (let i = 0; i < items.length; i += 1) {
        opts?.onProgress?.(i + 1, items.length, {
          imdbId: items[i].imdbId,
          title: items[i].title,
          posterState: 'ok',
          sgdbId: 777,
        });
      }
      return [];
    });

    const store = makeStorageMock();
    const res = await resolveMixedPosters(
      [
        { imdbId: 'ttMovie', title: 'The Matrix', bucket: 'movies', year: 1999 },
        { imdbId: 'ttGame', title: 'Hades', bucket: 'games', year: 2020 },
        { imdbId: 'ttDefault', title: 'Default Movie' },
      ],
      'tmdb-key',
      'sgdb-key',
      store,
      (p) => progressEvents.push(p),
      { resolveTmdb, resolveSgdb }
    );

    expect(resolveTmdb).toHaveBeenCalledTimes(1);
    expect(resolveTmdb.mock.calls[0][0].map((i: { imdbId: string }) => i.imdbId)).toEqual([
      'ttMovie',
      'ttDefault',
    ]);
    expect(resolveSgdb).toHaveBeenCalledTimes(1);
    expect(resolveSgdb.mock.calls[0][0]).toEqual([
      { imdbId: 'ttGame', title: 'Hades', bucket: 'games', year: 2020 },
    ]);
    expect(resolveSgdb.mock.calls[0][3]?.concurrency).toBe(3);
    expect(resolveTmdb.mock.calls[0][3]?.concurrency).toBe(6);

    expect(progressEvents).toHaveLength(3);
    expect(res.map((r) => r.done)).toEqual([1, 2, 3]);
    expect(res.every((r) => r.total === 3)).toBe(true);
    expect(res.find((r) => r.imdbId === 'ttGame')?.sgdbId).toBe(777);
    expect(res.find((r) => r.imdbId === 'ttGame')?.overview).toBeUndefined();
    expect(res.find((r) => r.imdbId === 'ttMovie')?.overview).toBe('Movie plot');
  });
});

describe('gallery IPC handlers for SteamGridDB', () => {
  beforeEach(() => {
    handlers.clear();
    sgdbMock.fetchSgdbImageBytes.mockReset();
    sgdbMock.resolveSgdbGallery.mockReset();
    tmdbMock.fetchTmdbImageBytes.mockReset();
    tmdbMock.resolveTmdbGallery.mockReset();
  });

  it('lists SteamGridDB gallery for games and enforces HTTPS CDN allowlist on readImage & setAsPoster', async () => {
    const storage = makeStorageMock();
    registerGalleryHandlers(storage, () => null);

    sgdbMock.resolveSgdbGallery.mockResolvedValue({
      items: [
        {
          id: 'sgdb:grid:10',
          source: 'sgdb',
          kind: 'grid',
          url: 'https://cdn2.steamgriddb.com/grid/10.png',
          thumbUrl: 'https://cdn2.steamgriddb.com/thumb/10.png',
        },
      ],
      hasSgdbKey: true,
      sgdbId: 99,
    });
    sgdbMock.fetchSgdbImageBytes.mockResolvedValue(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));

    const listHandler = handlers.get('gallery:list')!;
    const listRes = (await listHandler({}, 'ttGame', undefined, {
      provider: 'sgdb',
      title: 'Hades',
      year: 2020,
    })) as { ok: boolean; data: { galleryProvider: string; sgdbId: number; hasSgdbKey: boolean } };
    expect(listRes.ok).toBe(true);
    expect(listRes.data.galleryProvider).toBe('sgdb');
    expect(listRes.data.sgdbId).toBe(99);
    expect(listRes.data.hasSgdbKey).toBe(true);
    expect(tmdbMock.resolveTmdbGallery).not.toHaveBeenCalled();

    const readHandler = handlers.get('gallery:readImage')!;
    const badRead = (await readHandler(
      {},
      'ttGame',
      'sgdb:grid:10',
      'full',
      undefined,
      'grid',
      'https://evil.example.com/10.png'
    )) as { ok: boolean; error?: { code: string } };
    expect(badRead.ok).toBe(false);
    expect(badRead.error?.code).toBe('VALIDATION_FAILED');
    expect(sgdbMock.fetchSgdbImageBytes).not.toHaveBeenCalled();

    const setPosterHandler = handlers.get('gallery:setAsPoster')!;
    const badSet = (await setPosterHandler(
      {},
      'ttGame',
      'sgdb:grid:10',
      undefined,
      'http://cdn2.steamgriddb.com/grid/10.png'
    )) as { ok: boolean; error?: { code: string } };
    expect(badSet.ok).toBe(false);
    expect(badSet.error?.code).toBe('VALIDATION_FAILED');
    expect(storage.writePoster).not.toHaveBeenCalled();

    const goodSet = (await setPosterHandler(
      {},
      'ttGame',
      'sgdb:grid:10',
      undefined,
      'https://cdn2.steamgriddb.com/grid/10.png'
    )) as { ok: boolean; data: { ok: boolean } };
    expect(goodSet.ok).toBe(true);
    expect(goodSet.data.ok).toBe(true);
    expect(storage.writePoster).toHaveBeenCalledTimes(1);
  });
});
