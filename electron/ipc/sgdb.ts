import { fetchSgdbImageBytes, searchSgdbGames } from '../sgdb';
import type { Storage } from '../storage';
import { handleIpc } from './typed';
import { assertImdbId, assertNonEmptyString, assertSgdbImageUrl } from './validation';

export function registerSgdbHandlers(storage: Storage): void {
  handleIpc('sgdb:search', async (_event, rawQuery) => {
    const query = assertNonEmptyString(rawQuery, 'query', 200);
    const apiKey = await storage.readSgdbKey();
    if (!apiKey.trim()) {
      return { hasSgdbKey: false, results: [] };
    }
    return { hasSgdbKey: true, results: await searchSgdbGames(query, apiKey) };
  });

  handleIpc('sgdb:thumbnail', async (_event, rawUrl) => {
    const safeUrl = assertSgdbImageUrl(rawUrl);
    return fetchSgdbImageBytes(safeUrl);
  });

  handleIpc('sgdb:downloadPoster', async (_event, rawImdbId, rawUrl) => {
    const imdbId = assertImdbId(rawImdbId);
    const safeUrl = assertSgdbImageUrl(rawUrl);
    const bytes = await fetchSgdbImageBytes(safeUrl);
    if (!bytes) return { ok: false };
    await storage.writePoster(imdbId, bytes);
    return { ok: true, bytes };
  });
}
