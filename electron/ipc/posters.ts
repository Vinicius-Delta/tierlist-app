import fs from 'node:fs/promises';
import { BrowserWindow, dialog } from 'electron';
import { IpcErrorCode, type PosterProgress, type PosterResolveInput } from '../../shared/ipc';
import { resolveSgdbPosters } from '../sgdb';
import type { Storage } from '../storage';
import { resolveTmdbPosters } from '../tmdb';
import { handleIpc, IpcTaggedError, sendToContents } from './typed';
import {
  assertImdbId,
  assertOptionalString,
  assertPosterResolveItems,
  isSupportedImageBytes,
  MAX_IMAGE_BYTES,
} from './validation';

export async function resolveMixedPosters(
  items: PosterResolveInput[],
  tmdbKey: string,
  sgdbKey: string,
  store: Pick<Storage, 'hasPoster' | 'writePoster'>,
  onProgress?: (progress: PosterProgress) => void,
  deps: {
    resolveTmdb?: typeof resolveTmdbPosters;
    resolveSgdb?: typeof resolveSgdbPosters;
  } = {}
): Promise<PosterProgress[]> {
  const resolveTmdb = deps.resolveTmdb ?? resolveTmdbPosters;
  const resolveSgdb = deps.resolveSgdb ?? resolveSgdbPosters;

  const total = items.length;
  if (total === 0) return [];

  const tmdbItems = items.filter((item) => item.bucket !== 'games');
  const sgdbItems = items.filter((item) => item.bucket === 'games');
  const ordered: PosterProgress[] = [];
  let completed = 0;

  const emitProgress = (entry: Omit<PosterProgress, 'done' | 'total'>) => {
    completed += 1;
    const progress: PosterProgress = {
      done: completed,
      total,
      ...entry,
    };
    ordered.push(progress);
    onProgress?.(progress);
  };

  await Promise.all([
    tmdbItems.length > 0
      ? resolveTmdb(tmdbItems, tmdbKey, store, {
          concurrency: 6,
          onProgress: (_done, _subTotal, result) => {
            emitProgress({
              imdbId: result.imdbId,
              title: result.title,
              overview: result.overview,
              posterState: result.posterState,
              ...(result.tmdbIdentity ? { tmdbIdentity: result.tmdbIdentity } : {}),
            });
          },
        })
      : Promise.resolve([]),
    sgdbItems.length > 0
      ? resolveSgdb(sgdbItems, sgdbKey, store, {
          concurrency: 3,
          onProgress: (_done, _subTotal, result) => {
            emitProgress({
              imdbId: result.imdbId,
              title: result.title,
              posterState: result.posterState,
              ...(result.sgdbId ? { sgdbId: result.sgdbId } : {}),
            });
          },
        })
      : Promise.resolve([]),
  ]);

  return ordered;
}

export function registerPosterHandlers(
  storage: Storage,
  getTargetWindow: () => BrowserWindow | null
): void {
  const resolveWin = () => BrowserWindow.getFocusedWindow() ?? getTargetWindow();

  handleIpc('posters:resolve', async (event, rawItems, rawRequestId) => {
    const items = assertPosterResolveItems(rawItems);
    const requestId = assertOptionalString(rawRequestId, 'requestId', 128) ?? '';
    const [tmdbKey, sgdbKey] = await Promise.all([
      storage.readTmdbKey(),
      storage.readSgdbKey(),
    ]);

    return resolveMixedPosters(items, tmdbKey, sgdbKey, storage, (progress) => {
      sendToContents(event.sender, 'posters:progress', {
        requestId,
        ...progress,
      });
    });
  });

  handleIpc('posters:read', async (_event, rawImdbId) => {
    const imdbId = assertImdbId(rawImdbId);
    return storage.readPoster(imdbId);
  });

  handleIpc('posters:replace', async (_event, rawImdbId) => {
    const imdbId = assertImdbId(rawImdbId);
    const win = resolveWin();
    const opts = {
      title: 'Choose Replacement Poster Image',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
      properties: ['openFile' as const],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) {
      return { ok: false };
    }

    const filePath = res.filePaths[0];
    const stat = await fs.stat(filePath);
    if (stat.size > MAX_IMAGE_BYTES) {
      throw new IpcTaggedError(
        `Image exceeds ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB limit.`,
        IpcErrorCode.FILE_TOO_LARGE
      );
    }

    const buf = await fs.readFile(filePath);
    const bytes = new Uint8Array(buf);
    if (!isSupportedImageBytes(bytes)) {
      throw new IpcTaggedError(
        'Selected file is not a valid JPEG, PNG, or WebP image.',
        IpcErrorCode.VALIDATION_FAILED
      );
    }

    await storage.writePoster(imdbId, bytes);
    return { ok: true, bytes };
  });
}
