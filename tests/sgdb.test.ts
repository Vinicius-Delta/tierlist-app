import { describe, expect, it, vi } from 'vitest';
import {
  fetchSgdbImageBytes,
  resolveSgdbGallery,
  resolveSgdbPosters,
  searchSgdbGames,
  testSgdbKey,
} from '../electron/sgdb';
import {
  buildSgdbAuthHeaders,
  buildSgdbGridsEndpoint,
  buildSgdbHeroesEndpoint,
  buildSgdbSearchEndpoint,
  collectSgdbGalleryEntries,
  isSgdbItemId,
  rankSgdbSearchMatches,
  releaseDateToYear,
  sanitizeSgdbImageUrl,
  selectBestSgdbGrid,
  sgdbSyntheticId,
} from '../shared/sgdb';

describe('shared/sgdb helpers', () => {
  it('builds Bearer auth headers and v2 endpoints', () => {
    expect(buildSgdbAuthHeaders('  my-key  ')).toEqual({
      Authorization: 'Bearer my-key',
      Accept: 'application/json',
    });
    expect(buildSgdbSearchEndpoint('Hades II')).toBe(
      'https://www.steamgriddb.com/api/v2/search/autocomplete/Hades%20II'
    );
    expect(buildSgdbGridsEndpoint(123, { dimensions: '600x900' })).toBe(
      'https://www.steamgriddb.com/api/v2/grids/game/123?dimensions=600x900&types=static&nsfw=false&humor=false'
    );
    expect(buildSgdbGridsEndpoint(123)).toBe(
      'https://www.steamgriddb.com/api/v2/grids/game/123?types=static&nsfw=false&humor=false'
    );
    expect(buildSgdbHeroesEndpoint(123)).toBe(
      'https://www.steamgriddb.com/api/v2/heroes/game/123?types=static&nsfw=false&humor=false'
    );
    expect(sgdbSyntheticId(5243210)).toBe('sgdb-5243210');
    expect(isSgdbItemId('sgdb-5243210')).toBe(true);
    expect(isSgdbItemId('tt0133093')).toBe(false);
    expect(releaseDateToYear(Date.UTC(2020, 8, 17) / 1000)).toBe(2020);
    expect(releaseDateToYear(null)).toBeUndefined();
  });

  it('ranks title+year matches accurately', () => {
    const games = [
      { id: 1, name: 'Doom', release_date: Date.UTC(1993, 11, 10) / 1000, verified: true },
      { id: 2, name: 'DOOM', release_date: Date.UTC(2016, 4, 13) / 1000, verified: true },
      { id: 3, name: 'Doom Eternal', release_date: Date.UTC(2020, 2, 20) / 1000, verified: true },
      { id: 4, name: 'Doom: Special', release_date: Date.UTC(2016, 0, 1) / 1000, verified: false },
    ];

    expect(rankSgdbSearchMatches(games, 'DOOM', 2016)[0].id).toBe(2);
    expect(rankSgdbSearchMatches(games, 'Doom', 1993)[0].id).toBe(1);
    expect(rankSgdbSearchMatches(games, 'Doom', 2015)[0].id).toBe(2); // ±1 exact title beats partial
    expect(rankSgdbSearchMatches(games, 'Doom', undefined)[0].id).toBe(1); // exact + verified + first
  });

  it('prefers verified exact match with missing release_date over partial match with year', () => {
    const games = [
      { id: 10, name: 'Resident Evil 2 Remake', release_date: Date.UTC(2019, 0, 25) / 1000, verified: true },
      { id: 20, name: 'Resident Evil 2', release_date: null, verified: true },
    ];
    expect(rankSgdbSearchMatches(games, 'Resident Evil 2', 2019)[0].id).toBe(20);
  });

  it('selects highest-scored 600x900 grid, falls back to portrait sizes, and rejects landscape/nsfw/humor', () => {
    const grid600Low = {
      id: 1,
      width: 600,
      height: 900,
      score: 2,
      upvotes: 3,
      url: 'https://cdn2.steamgriddb.com/grid/low.png',
    };
    const grid600High = {
      id: 2,
      width: 600,
      height: 900,
      score: 10,
      upvotes: 10,
      url: 'https://cdn2.steamgriddb.com/grid/high.png',
    };
    const grid600Nsfw = {
      id: 3,
      width: 600,
      height: 900,
      score: 99,
      nsfw: true,
      url: 'https://cdn2.steamgriddb.com/grid/nsfw.png',
    };
    const grid660 = {
      id: 4,
      width: 660,
      height: 930,
      score: 5,
      url: 'https://cdn2.steamgriddb.com/grid/660.png',
    };
    const gridWeirdPortrait = {
      id: 5,
      width: 400,
      height: 700,
      score: 99,
      url: 'https://cdn2.steamgriddb.com/grid/weird.png',
    };
    const gridLandscape = {
      id: 6,
      width: 920,
      height: 430,
      score: 50,
      url: 'https://cdn2.steamgriddb.com/grid/wide.png',
    };
    const gridSquare = {
      id: 7,
      width: 512,
      height: 512,
      score: 50,
      url: 'https://cdn2.steamgriddb.com/grid/square.png',
    };

    expect(selectBestSgdbGrid([grid600Low, grid600Nsfw, grid600High, grid660])?.id).toBe(2);
    expect(selectBestSgdbGrid([gridWeirdPortrait, grid660, gridLandscape])?.id).toBe(4);
    expect(selectBestSgdbGrid([gridWeirdPortrait, gridLandscape])?.id).toBe(5);
    expect(selectBestSgdbGrid([gridLandscape, gridSquare, grid600Nsfw])).toBeNull();
  });

  it('validates HTTPS CDN allowlist URLs and rejects disallowed hosts/protocols', () => {
    expect(sanitizeSgdbImageUrl('https://cdn2.steamgriddb.com/grid/abc.png')).toBe(
      'https://cdn2.steamgriddb.com/grid/abc.png'
    );
    expect(sanitizeSgdbImageUrl('https://cdn.steamgriddb.com/hero/abc.jpg')).toBe(
      'https://cdn.steamgriddb.com/hero/abc.jpg'
    );
    expect(sanitizeSgdbImageUrl('https://s3.amazonaws.com/steamgriddb/file.webp')).toBe(
      'https://s3.amazonaws.com/steamgriddb/file.webp'
    );

    expect(() => sanitizeSgdbImageUrl('http://cdn2.steamgriddb.com/grid/abc.png')).toThrow();
    expect(() => sanitizeSgdbImageUrl('https://evil.example.com/grid/abc.png')).toThrow();
    expect(() => sanitizeSgdbImageUrl('https://s3.amazonaws.com/other-bucket/file.png')).toThrow();
    expect(() => sanitizeSgdbImageUrl('https://user:pass@cdn2.steamgriddb.com/a.png')).toThrow();
    expect(() => sanitizeSgdbImageUrl('javascript:alert(1)')).toThrow();
  });

  it('collects safe, deduplicated SteamGridDB gallery entries respecting limits and orientation', () => {
    const seen = new Set<string>();
    const entries = collectSgdbGalleryEntries(
      [
        {
          id: 1,
          width: 600,
          height: 900,
          score: 5,
          url: 'https://cdn2.steamgriddb.com/grid/1.png',
          thumb: 'https://cdn2.steamgriddb.com/thumb/1.png',
        },
        {
          id: 2,
          width: 920,
          height: 430,
          score: 99,
          url: 'https://cdn2.steamgriddb.com/grid/wide.png',
        },
        {
          id: 3,
          width: 600,
          height: 900,
          score: 10,
          url: 'https://cdn2.steamgriddb.com/grid/2.png',
          thumb: 'https://evil.example.com/bad-thumb.png',
        },
      ],
      'grid',
      16,
      seen
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      id: 'sgdb:grid:3',
      source: 'sgdb',
      kind: 'grid',
      url: 'https://cdn2.steamgriddb.com/grid/2.png',
      thumbUrl: 'https://cdn2.steamgriddb.com/grid/2.png',
      width: 600,
      height: 900,
    });
    expect(entries[1].id).toBe('sgdb:grid:1');
  });
});

describe('electron/sgdb client', () => {
  it('verifies SteamGridDB API key with Bearer auth', async () => {
    const fetchFn = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer sgdb-test-key');
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    });
    expect(await testSgdbKey('sgdb-test-key', fetchFn as unknown as typeof fetch)).toEqual({
      ok: true,
      message: 'SteamGridDB key verified.',
    });
    expect(await testSgdbKey('   ', fetchFn as unknown as typeof fetch)).toMatchObject({ ok: false });

    const unauthFetch = vi.fn(async () => new Response('unauthorized', { status: 401 }));
    expect(await testSgdbKey('bad', unauthFetch as unknown as typeof fetch)).toEqual({
      ok: false,
      message: 'Invalid SteamGridDB API key (401).',
    });
  });

  it('retries 429, prefers 600x900, falls back to portrait, and leaves overview unset', async () => {
    const written = new Map<string, Uint8Array>();
    let retriedOnce = false;

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/search/autocomplete/Hades')) {
        if (!retriedOnce) {
          retriedOnce = true;
          return new Response('rate limit', {
            status: 429,
            headers: { 'Retry-After': '0.01' },
          });
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              { id: 100, name: 'Hades', release_date: Date.UTC(2020, 8, 17) / 1000, verified: true },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/search/autocomplete/FallbackGame')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: 200, name: 'FallbackGame', release_date: Date.UTC(2019, 0, 1) / 1000 }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/search/autocomplete/LandscapeOnly')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: 300, name: 'LandscapeOnly' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/grids/game/100?dimensions=600x900')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              { id: 1, width: 600, height: 900, score: 4, url: 'https://cdn2.steamgriddb.com/grid/hades-low.png' },
              { id: 2, width: 600, height: 900, score: 15, url: 'https://cdn2.steamgriddb.com/grid/hades-best.png' },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/grids/game/200?dimensions=600x900')) {
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      }
      if (url.includes('/grids/game/200?types=static')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              { id: 20, width: 660, height: 930, score: 7, url: 'https://cdn2.steamgriddb.com/grid/fallback.webp' },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/grids/game/300?')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              { id: 30, width: 920, height: 430, score: 99, url: 'https://cdn2.steamgriddb.com/grid/wide.png' },
            ],
          }),
          { status: 200 }
        );
      }
      if (url === 'https://cdn2.steamgriddb.com/grid/hades-best.png') {
        return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), { status: 200 });
      }
      if (url === 'https://cdn2.steamgriddb.com/grid/fallback.webp') {
        return new Response(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const results = await resolveSgdbPosters(
      [
        { imdbId: 'ttHades', title: 'Hades', year: 2020 },
        { imdbId: 'ttFallback', title: 'FallbackGame', year: 2019 },
        { imdbId: 'ttLandscape', title: 'LandscapeOnly' },
      ],
      'sgdb-key',
      {
        hasPoster: async (id) => written.has(id),
        writePoster: async (id, bytes) => {
          written.set(id, bytes);
        },
      },
      { fetchFn: mockFetch as unknown as typeof fetch, sleepFn: async () => {}, concurrency: 2 }
    );

    expect(retriedOnce).toBe(true);
    expect(results).toEqual([
      { imdbId: 'ttHades', title: 'Hades', posterState: 'ok', sgdbId: 100 },
      { imdbId: 'ttFallback', title: 'FallbackGame', posterState: 'ok', sgdbId: 200 },
      { imdbId: 'ttLandscape', title: 'LandscapeOnly', posterState: 'missing', sgdbId: 300 },
    ]);
    expect('overview' in results[0]).toBe(false);
    expect(written.has('ttHades')).toBe(true);
    expect(written.has('ttFallback')).toBe(true);
    expect(written.has('ttLandscape')).toBe(false);
  });

  it('rejects disallowed hosts in fetchSgdbImageBytes without calling fetch', async () => {
    const fetchFn = vi.fn();
    expect(
      await fetchSgdbImageBytes('https://evil.example.com/grid/a.png', {
        fetchFn: fetchFn as unknown as typeof fetch,
      })
    ).toBeNull();
    expect(
      await fetchSgdbImageBytes('http://cdn2.steamgriddb.com/grid/a.png', {
        fetchFn: fetchFn as unknown as typeof fetch,
      })
    ).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('resolves game gallery grids and heroes and searches games with cover thumbnails', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/search/autocomplete/Celeste')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: 500, name: 'Celeste', release_date: Date.UTC(2018, 0, 25) / 1000, verified: true }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/grids/game/500?dimensions=600x900')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 50,
                width: 600,
                height: 900,
                score: 10,
                url: 'https://cdn2.steamgriddb.com/grid/celeste.png',
                thumb: 'https://cdn2.steamgriddb.com/thumb/celeste.png',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/grids/game/500?types=static')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 50,
                width: 600,
                height: 900,
                score: 10,
                url: 'https://cdn2.steamgriddb.com/grid/celeste.png',
                thumb: 'https://cdn2.steamgriddb.com/thumb/celeste.png',
              },
              {
                id: 51,
                width: 920,
                height: 430,
                score: 50,
                url: 'https://cdn2.steamgriddb.com/grid/wide-ignored.png',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/heroes/game/500?')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 60,
                width: 1920,
                height: 620,
                score: 20,
                url: 'https://cdn2.steamgriddb.com/hero/celeste-hero.png',
                thumb: 'https://cdn2.steamgriddb.com/thumb/celeste-hero.png',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('not found', { status: 404 });
    });

    const searchRes = await searchSgdbGames('Celeste', 'key', {
      fetchFn: mockFetch as unknown as typeof fetch,
      sleepFn: async () => {},
    });
    expect(searchRes).toEqual([
      {
        sgdbId: 500,
        title: 'Celeste',
        year: 2018,
        verified: true,
        gridUrl: 'https://cdn2.steamgriddb.com/grid/celeste.png',
        thumbUrl: 'https://cdn2.steamgriddb.com/thumb/celeste.png',
      },
    ]);

    const galleryRes = await resolveSgdbGallery('Celeste', 'key', undefined, 2018, {
      fetchFn: mockFetch as unknown as typeof fetch,
      sleepFn: async () => {},
    });
    expect(galleryRes.hasSgdbKey).toBe(true);
    expect(galleryRes.sgdbId).toBe(500);
    expect(galleryRes.items.map((i) => i.id)).toEqual(['sgdb:hero:60', 'sgdb:grid:50']);

    const noKey = await resolveSgdbGallery('Celeste', '   ');
    expect(noKey).toEqual({ items: [], hasSgdbKey: false });
  });

  it('re-downloads cached poster when force is true and preserves existing poster on failure', async () => {
    const written = new Map<string, Uint8Array>([['ttHades', new Uint8Array([1, 1, 1])]]);
    let failGrid = false;

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/search/autocomplete/Hades')) {
        return new Response(
          JSON.stringify({ success: true, data: [{ id: 100, name: 'Hades', verified: true }] }),
          { status: 200 }
        );
      }
      if (url.includes('/grids/game/100?')) {
        if (failGrid) return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: 2, width: 600, height: 900, score: 15, url: 'https://cdn2.steamgriddb.com/grid/new.png' }],
          }),
          { status: 200 }
        );
      }
      if (url === 'https://cdn2.steamgriddb.com/grid/new.png') {
        return new Response(new Uint8Array([9, 9, 9]), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const store = {
      hasPoster: async (id: string) => written.has(id),
      writePoster: async (id: string, bytes: Uint8Array) => {
        written.set(id, bytes);
      },
    };

    const forced = await resolveSgdbPosters(
      [{ imdbId: 'ttHades', title: 'Hades', force: true }],
      'key',
      store,
      { fetchFn: mockFetch as unknown as typeof fetch, sleepFn: async () => {} }
    );
    expect(forced[0].posterState).toBe('ok');
    expect(written.get('ttHades')).toEqual(new Uint8Array([9, 9, 9]));

    failGrid = true;
    const failedForced = await resolveSgdbPosters(
      [{ imdbId: 'ttHades', title: 'Hades', force: true }],
      'key',
      store,
      { fetchFn: mockFetch as unknown as typeof fetch, sleepFn: async () => {} }
    );
    expect(failedForced[0].posterState).toBe('ok');
    expect(written.get('ttHades')).toEqual(new Uint8Array([9, 9, 9]));
  });
});
