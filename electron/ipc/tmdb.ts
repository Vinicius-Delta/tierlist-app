import { IpcErrorCode } from '../../shared/ipc';
import { sanitizeTmdbFilePath } from '../../shared/tmdb';
import type { Storage } from '../storage';
import { fetchTmdbExternalIds, fetchTmdbImageBytes, searchTmdbTitles } from '../tmdb';
import { handleIpc, IpcTaggedError } from './typed';
import { assertImdbId, assertNonEmptyString } from './validation';

function assertSearchMediaType(value: unknown): 'movie' | 'tv' {
  if (value !== 'movie' && value !== 'tv') {
    throw new IpcTaggedError('mediaType must be "movie" or "tv".', IpcErrorCode.VALIDATION_FAILED);
  }
  return value;
}

function assertTmdbId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new IpcTaggedError('tmdbId must be a positive integer.', IpcErrorCode.VALIDATION_FAILED);
  }
  return value;
}

export function registerTmdbHandlers(storage: Storage): void {
  handleIpc('tmdb:search', async (_event, rawQuery) => {
    const query = assertNonEmptyString(rawQuery, 'query', 200);
    const apiKey = await storage.readTmdbKey();
    if (!apiKey.trim()) {
      return { hasTmdbKey: false, results: [] };
    }
    return { hasTmdbKey: true, results: await searchTmdbTitles(query, apiKey) };
  });

  handleIpc('tmdb:externalIds', async (_event, rawType, rawId) => {
    const mediaType = assertSearchMediaType(rawType);
    const tmdbId = assertTmdbId(rawId);
    const apiKey = await storage.readTmdbKey();
    return fetchTmdbExternalIds(mediaType, tmdbId, apiKey);
  });

  handleIpc('tmdb:thumbnail', async (_event, rawPosterPath) => {
    if (typeof rawPosterPath !== 'string') {
      throw new IpcTaggedError('posterPath must be a string.', IpcErrorCode.VALIDATION_FAILED);
    }
    let posterPath: string;
    try {
      posterPath = sanitizeTmdbFilePath(rawPosterPath);
    } catch (err) {
      throw new IpcTaggedError((err as Error).message, IpcErrorCode.VALIDATION_FAILED);
    }
    return fetchTmdbImageBytes(posterPath, 'w185');
  });

  handleIpc('tmdb:downloadPoster', async (_event, rawImdbId, rawPosterPath) => {
    const imdbId = assertImdbId(rawImdbId);
    if (typeof rawPosterPath !== 'string') {
      throw new IpcTaggedError('posterPath must be a string.', IpcErrorCode.VALIDATION_FAILED);
    }
    let posterPath: string;
    try {
      posterPath = sanitizeTmdbFilePath(rawPosterPath);
    } catch (err) {
      throw new IpcTaggedError((err as Error).message, IpcErrorCode.VALIDATION_FAILED);
    }
    const bytes = await fetchTmdbImageBytes(posterPath, 'w500');
    if (!bytes) return { ok: false };
    await storage.writePoster(imdbId, bytes);
    return { ok: true, bytes };
  });
}
