import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GALLERY_FULL_CACHE_LIMIT,
  GALLERY_THUMB_CACHE_LIMIT,
  LruCache,
  clearGalleryCaches,
  ensureGalleryImageLoaded,
  getCachedGalleryImageUrl,
  getGalleryCacheStats,
  loadGalleryList,
  prependLocalGalleryImage,
  removeGalleryImageFromCache,
  seedGalleryImageBytes,
} from '@/lib/galleryCache';
import { api } from '@/lib/api';

describe('LruCache', () => {
  it('evicts least-recently-used entries and invokes onEvict', () => {
    const evicted: Array<[string, number]> = [];
    const cache = new LruCache<string, number>(3, (val, key) => {
      evicted.push([key, val]);
    });

    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    // Touch 'a' so 'b' becomes LRU
    expect(cache.get('a')).toBe(1);

    cache.set('d', 4);
    expect(cache.size).toBe(3);
    expect(cache.peek('b')).toBeUndefined();
    expect(cache.peek('a')).toBe(1);
    expect(evicted).toEqual([['b', 2]]);
  });
});

describe('galleryCache bounded memory and deduplication', () => {
  afterEach(() => {
    clearGalleryCaches();
    vi.restoreAllMocks();
  });

  it('caps thumb and full caches and revokes object URLs on eviction', () => {
    let urlSeq = 0;
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:mock-${++urlSeq}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revoked.push(url);
    });

    for (let i = 0; i < GALLERY_THUMB_CACHE_LIMIT + 5; i += 1) {
      seedGalleryImageBytes('tt1', `img-${i}`, 'thumb', new Uint8Array([i]));
    }
    expect(getGalleryCacheStats().thumb).toBe(GALLERY_THUMB_CACHE_LIMIT);
    expect(revoked).toHaveLength(5);
    expect(revoked[0]).toBe('blob:mock-1');

    for (let i = 0; i < GALLERY_FULL_CACHE_LIMIT + 3; i += 1) {
      seedGalleryImageBytes('tt1', `full-${i}`, 'full', new Uint8Array([i]));
    }
    expect(getGalleryCacheStats().full).toBe(GALLERY_FULL_CACHE_LIMIT);
    expect(revoked).toHaveLength(8);
  });

  it('deduplicates concurrent list and image reads and removes local images cleanly', async () => {
    let seq = 0;
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:dedup-${++seq}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revoked.push(url);
    });

    const listSpy = vi.spyOn(api.gallery, 'list').mockResolvedValue({
      hasTmdbKey: true,
      items: [{ id: 'tmdb:backdrop:/a.jpg', source: 'tmdb', kind: 'backdrop', filePath: '/a.jpg' }],
    });
    const readSpy = vi
      .spyOn(api.gallery, 'readImage')
      .mockResolvedValue(new Uint8Array([10, 20, 30]));

    const [l1, l2] = await Promise.all([loadGalleryList('tt100'), loadGalleryList('tt100')]);
    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(l1.items).toHaveLength(1);
    expect(l2.items).toHaveLength(1);

    const img = l1.items[0];
    const [u1, u2] = await Promise.all([
      ensureGalleryImageLoaded('tt100', img, 'thumb'),
      ensureGalleryImageLoaded('tt100', img, 'thumb'),
    ]);
    expect(readSpy).toHaveBeenCalledTimes(1);
    expect(u1).toBe('blob:dedup-1');
    expect(u2).toBe('blob:dedup-1');

    prependLocalGalleryImage(
      'tt100',
      { id: 'local:custom.png', source: 'local', kind: 'custom' },
      new Uint8Array([1, 2])
    );
    expect(getCachedGalleryImageUrl('tt100', 'local:custom.png', 'thumb')).toBe('blob:dedup-2');

    removeGalleryImageFromCache('tt100', 'local:custom.png');
    expect(getCachedGalleryImageUrl('tt100', 'local:custom.png', 'thumb')).toBeNull();
    expect(revoked).toContain('blob:dedup-2');
  });
});
