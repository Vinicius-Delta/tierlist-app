import { api } from '@/lib/api';
import { detectImageMime } from '@/lib/posterCache';
import type {
  GalleryImage,
  GalleryImageVariant,
  GalleryListOptions,
  GalleryListResult,
  TmdbIdentity,
} from '@/types';

export const GALLERY_META_CACHE_LIMIT = 50;
export const GALLERY_THUMB_CACHE_LIMIT = 96;
export const GALLERY_FULL_CACHE_LIMIT = 16;

interface CachedImageEntry {
  url: string;
  blob: Blob;
}

/**
 * Fixed-capacity LRU cache using Map insertion order, invoking `onEvict`
 * whenever an entry is evicted, replaced with a new value, or removed.
 */
export class LruCache<K, V> {
  private readonly map = new Map<K, V>();
  private readonly maxEntries: number;
  private readonly onEvict?: (value: V, key: K) => void;

  constructor(maxEntries: number, onEvict?: (value: V, key: K) => void) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
    this.onEvict = onEvict;
  }

  get size(): number {
    return this.map.size;
  }

  peek(key: K): V | undefined {
    return this.map.get(key);
  }

  get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      const prev = this.map.get(key)!;
      this.map.delete(key);
      if (prev !== value) {
        this.onEvict?.(prev, key);
      }
      this.map.set(key, value);
      return;
    }

    while (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value as K | undefined;
      if (oldestKey === undefined) break;
      const oldestVal = this.map.get(oldestKey)!;
      this.map.delete(oldestKey);
      this.onEvict?.(oldestVal, oldestKey);
    }

    this.map.set(key, value);
  }

  delete(key: K): boolean {
    const existing = this.map.get(key);
    if (existing === undefined && !this.map.has(key)) {
      return false;
    }
    this.map.delete(key);
    if (existing !== undefined) {
      this.onEvict?.(existing, key);
    }
    return true;
  }

  clear(): void {
    for (const [key, val] of this.map.entries()) {
      this.onEvict?.(val, key);
    }
    this.map.clear();
  }
}

function revokeEntry(entry: CachedImageEntry): void {
  try {
    URL.revokeObjectURL(entry.url);
  } catch {
    // Ignore environments without URL.revokeObjectURL
  }
}

function imageCacheKey(imdbId: string, imageId: string, variant: GalleryImageVariant): string {
  return `${imdbId}::${imageId}::${variant}`;
}

const metaCache = new LruCache<string, GalleryListResult>(GALLERY_META_CACHE_LIMIT);
const thumbCache = new LruCache<string, CachedImageEntry>(GALLERY_THUMB_CACHE_LIMIT, revokeEntry);
const fullCache = new LruCache<string, CachedImageEntry>(GALLERY_FULL_CACHE_LIMIT, revokeEntry);

const inFlightLists = new Map<string, Promise<GalleryListResult>>();
const inFlightImages = new Map<string, Promise<string | null>>();

function getVariantCache(variant: GalleryImageVariant): LruCache<string, CachedImageEntry> {
  return variant === 'full' ? fullCache : thumbCache;
}

export function getCachedGalleryList(imdbId: string): GalleryListResult | null {
  return metaCache.get(imdbId) ?? null;
}

export function invalidateGalleryList(imdbId: string): void {
  metaCache.delete(imdbId);
}

export async function loadGalleryList(
  imdbId: string,
  identity?: TmdbIdentity,
  options?: GalleryListOptions
): Promise<GalleryListResult> {
  const cached = metaCache.get(imdbId);
  if (cached) return cached;

  const pending = inFlightLists.get(imdbId);
  if (pending) return pending;

  const task = (async () => {
    try {
      const result = options
        ? await api.gallery.list(imdbId, identity, options)
        : await api.gallery.list(imdbId, identity);
      metaCache.set(imdbId, result);
      return result;
    } finally {
      inFlightLists.delete(imdbId);
    }
  })();

  inFlightLists.set(imdbId, task);
  return task;
}

export function getCachedGalleryImageUrl(
  imdbId: string,
  imageId: string,
  variant: GalleryImageVariant
): string | null {
  return getVariantCache(variant).get(imageCacheKey(imdbId, imageId, variant))?.url ?? null;
}

export function seedGalleryImageBytes(
  imdbId: string,
  imageId: string,
  variant: GalleryImageVariant,
  bytes: Uint8Array
): string {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: detectImageMime(copy) });
  const url = URL.createObjectURL(blob);
  getVariantCache(variant).set(imageCacheKey(imdbId, imageId, variant), { url, blob });
  return url;
}

export async function ensureGalleryImageLoaded(
  imdbId: string,
  image: GalleryImage,
  variant: GalleryImageVariant
): Promise<string | null> {
  const key = imageCacheKey(imdbId, image.id, variant);
  const cache = getVariantCache(variant);
  const existing = cache.get(key);
  if (existing) return existing.url;

  const pending = inFlightImages.get(key);
  if (pending) return pending;

  const task = (async () => {
    try {
      const sgdbUrl = variant === 'thumb' ? (image.thumbUrl ?? image.url) : image.url;
      const bytes = await api.gallery.readImage(
        imdbId,
        image.id,
        variant,
        image.filePath,
        image.kind,
        image.source === 'sgdb' ? sgdbUrl : undefined
      );
      if (!bytes || bytes.byteLength === 0) return null;
      return seedGalleryImageBytes(imdbId, image.id, variant, bytes);
    } catch {
      return null;
    } finally {
      inFlightImages.delete(key);
    }
  })();

  inFlightImages.set(key, task);
  return task;
}

export function prependLocalGalleryImage(
  imdbId: string,
  image: GalleryImage,
  bytes?: Uint8Array
): void {
  if (bytes && bytes.byteLength > 0) {
    seedGalleryImageBytes(imdbId, image.id, 'thumb', bytes);
  }
  const existing = metaCache.get(imdbId);
  if (existing) {
    const filtered = existing.items.filter((item) => item.id !== image.id);
    metaCache.set(imdbId, {
      ...existing,
      items: [image, ...filtered],
    });
  }
}

export function removeGalleryImageFromCache(imdbId: string, imageId: string): void {
  thumbCache.delete(imageCacheKey(imdbId, imageId, 'thumb'));
  fullCache.delete(imageCacheKey(imdbId, imageId, 'full'));
  const existing = metaCache.get(imdbId);
  if (existing) {
    metaCache.set(imdbId, {
      ...existing,
      items: existing.items.filter((item) => item.id !== imageId),
    });
  }
}

export function getGalleryCacheStats(): { meta: number; thumb: number; full: number } {
  return {
    meta: metaCache.size,
    thumb: thumbCache.size,
    full: fullCache.size,
  };
}

export function clearGalleryCaches(): void {
  metaCache.clear();
  thumbCache.clear();
  fullCache.clear();
  inFlightLists.clear();
  inFlightImages.clear();
}
