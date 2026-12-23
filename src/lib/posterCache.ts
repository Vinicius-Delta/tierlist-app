import { api } from '@/lib/api';

interface CachedPoster {
  url: string;
  blob: Blob;
}

const cache = new Map<string, CachedPoster>();
const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Set<(imdbId: string) => void>();

export function subscribePosterCache(listener: (imdbId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(imdbId: string): void {
  for (const fn of listeners) {
    fn(imdbId);
  }
}

export function getCachedPosterUrl(imdbId: string): string | null {
  return cache.get(imdbId)?.url ?? null;
}

export function getCachedPosterBlob(imdbId: string): Blob | null {
  return cache.get(imdbId)?.blob ?? null;
}

export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export function detectImageMime(bytes: Uint8Array): SupportedImageMime {
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

export function setPosterBytesInCache(imdbId: string, bytes: Uint8Array): string {
  const prev = cache.get(imdbId);
  if (prev) {
    URL.revokeObjectURL(prev.url);
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: detectImageMime(copy) });
  const url = URL.createObjectURL(blob);
  cache.set(imdbId, { url, blob });
  notify(imdbId);
  return url;
}

export async function ensurePosterLoaded(imdbId: string): Promise<string | null> {
  const existing = cache.get(imdbId);
  if (existing) return existing.url;

  const pending = inFlight.get(imdbId);
  if (pending) return pending;

  const task = (async () => {
    try {
      const bytes = await api.posters.read(imdbId);
      if (!bytes || bytes.byteLength === 0) return null;
      return setPosterBytesInCache(imdbId, bytes);
    } catch {
      return null;
    } finally {
      inFlight.delete(imdbId);
    }
  })();

  inFlight.set(imdbId, task);
  return task;
}

export async function loadPosterBlobForExport(imdbId: string): Promise<Blob | null> {
  const existing = cache.get(imdbId);
  if (existing) return existing.blob;
  await ensurePosterLoaded(imdbId);
  return cache.get(imdbId)?.blob ?? null;
}

export function clearPosterCache(): void {
  for (const entry of cache.values()) {
    try {
      URL.revokeObjectURL(entry.url);
    } catch {
      // Ignore environments without URL.revokeObjectURL
    }
  }
  cache.clear();
  inFlight.clear();
}
