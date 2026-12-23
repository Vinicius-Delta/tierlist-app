import { describe, expect, it, vi } from 'vitest';
import {
  fetchTmdbImageBytes,
  resolveTmdbGallery,
  resolveTmdbPosters,
  sanitizeTmdbFilePath,
} from '../electron/tmdb';

describe('resolveTmdbPosters', () => {
  it('picks movie or tv results, downloads w500 posters, skips cached, and retries on 429', async () => {
    const written = new Map<string, Uint8Array>();
    const cachedIds = new Set<string>(['ttCached']);
    let rateLimitedOnce = false;

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/find/ttMovie')) {
        if (!rateLimitedOnce) {
          rateLimitedOnce = true;
          return new Response('rate limit', {
            status: 429,
            headers: { 'Retry-After': '0.01' },
          });
        }
        return new Response(
          JSON.stringify({
            movie_results: [{ overview: 'A movie plot.', poster_path: '/m.jpg' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/find/ttTv')) {
        return new Response(
          JSON.stringify({
            movie_results: [],
            tv_results: [{ overview: 'A series plot.', poster_path: '/t.jpg' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/find/ttCached')) {
        return new Response(
          JSON.stringify({
            movie_results: [{ overview: 'Cached plot.', poster_path: '/c.jpg' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/find/ttMissing')) {
        return new Response(
          JSON.stringify({ movie_results: [], tv_results: [], tv_episode_results: [] }),
          { status: 200 }
        );
      }
      if (url.includes('image.tmdb.org/t/p/w500/')) {
        return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const results = await resolveTmdbPosters(
      [
        { imdbId: 'ttMovie', title: 'Movie' },
        { imdbId: 'ttTv', title: 'TV' },
        { imdbId: 'ttCached', title: 'Cached' },
        { imdbId: 'ttMissing', title: 'Missing' },
      ],
      'v3-test-key',
      {
        hasPoster: async (id) => cachedIds.has(id) || written.has(id),
        writePoster: async (id, bytes) => {
          written.set(id, bytes);
        },
      },
      {
        fetchFn: mockFetch as unknown as typeof fetch,
        concurrency: 2,
        sleepFn: async () => {},
      }
    );

    expect(rateLimitedOnce).toBe(true);
    expect(results).toEqual([
      { imdbId: 'ttMovie', title: 'Movie', overview: 'A movie plot.', posterState: 'ok' },
      { imdbId: 'ttTv', title: 'TV', overview: 'A series plot.', posterState: 'ok' },
      { imdbId: 'ttCached', title: 'Cached', overview: 'Cached plot.', posterState: 'ok' },
      { imdbId: 'ttMissing', title: 'Missing', overview: undefined, posterState: 'missing' },
    ]);
    expect(written.has('ttMovie')).toBe(true);
    expect(written.has('ttTv')).toBe(true);
    expect(written.has('ttCached')).toBe(false);
  });
});

describe('resolveTmdbGallery and fetchTmdbImageBytes', () => {
  it('returns hasTmdbKey: false when no key is provided', async () => {
    const res = await resolveTmdbGallery('tt0133093', '   ');
    expect(res).toEqual({ items: [], hasTmdbKey: false });
  });

  it('resolves movie, tv, and tv_episode galleries on demand and skips /find when identity is cached', async () => {
    let retried429 = false;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/find/ttMovie')) {
        return new Response(
          JSON.stringify({ movie_results: [{ id: 603 }] }),
          { status: 200 }
        );
      }
      if (url.includes('/movie/603/images')) {
        if (!retried429) {
          retried429 = true;
          return new Response('rate limit', { status: 429, headers: { 'Retry-After': '0.01' } });
        }
        return new Response(
          JSON.stringify({
            backdrops: [{ file_path: '/b1.jpg', width: 1920, height: 1080 }],
            posters: [{ file_path: '/p1.jpg', width: 1000, height: 1500 }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/tv/1399/images')) {
        return new Response(
          JSON.stringify({
            backdrops: [{ file_path: '/tvb1.jpg', width: 1920, height: 1080 }],
            posters: [],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/find/ttEp')) {
        return new Response(
          JSON.stringify({
            tv_episode_results: [{ show_id: 1396, season_number: 5, episode_number: 14 }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/tv/1396/season/5/episode/14/images')) {
        return new Response(
          JSON.stringify({
            stills: [{ file_path: '/ep1.jpg', width: 1280, height: 720 }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('image.tmdb.org/t/p/w1280/b1.jpg')) {
        return new Response(new Uint8Array([9, 8, 7]), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const movieRes = await resolveTmdbGallery('ttMovie', 'v3-key', undefined, {
      fetchFn: mockFetch as unknown as typeof fetch,
      sleepFn: async () => {},
    });
    expect(retried429).toBe(true);
    expect(movieRes.tmdbIdentity).toEqual({ tmdbId: 603, tmdbMediaType: 'movie' });
    expect(movieRes.items).toEqual([
      {
        id: 'tmdb:backdrop:/b1.jpg',
        source: 'tmdb',
        kind: 'backdrop',
        filePath: '/b1.jpg',
        width: 1920,
        height: 1080,
      },
      {
        id: 'tmdb:poster:/p1.jpg',
        source: 'tmdb',
        kind: 'poster',
        filePath: '/p1.jpg',
        width: 1000,
        height: 1500,
      },
    ]);

    // Cached TV identity should bypass /find completely
    const tvRes = await resolveTmdbGallery(
      'ttTvCached',
      'v3-key',
      { tmdbId: 1399, tmdbMediaType: 'tv' },
      { fetchFn: mockFetch as unknown as typeof fetch, sleepFn: async () => {} }
    );
    expect(tvRes.items).toHaveLength(1);
    expect(mockFetch).not.toHaveBeenCalledWith(expect.stringContaining('/find/ttTvCached'), expect.anything());

    // Episode stills
    const epRes = await resolveTmdbGallery('ttEp', 'v3-key', undefined, {
      fetchFn: mockFetch as unknown as typeof fetch,
      sleepFn: async () => {},
    });
    expect(epRes.tmdbIdentity).toEqual({
      tmdbId: 1396,
      tmdbMediaType: 'tv_episode',
      tmdbSeason: 5,
      tmdbEpisode: 14,
    });
    expect(epRes.items[0].kind).toBe('still');

    // Fetch image bytes & sanitize path
    const bytes = await fetchTmdbImageBytes('/b1.jpg', 'w1280', {
      fetchFn: mockFetch as unknown as typeof fetch,
      sleepFn: async () => {},
    });
    expect(bytes).toEqual(new Uint8Array([9, 8, 7]));
    expect(() => sanitizeTmdbFilePath('../bad.jpg')).toThrow();
  });
});
