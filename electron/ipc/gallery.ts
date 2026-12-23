import fs from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog } from 'electron';
import { IpcErrorCode } from '../../shared/ipc';
import { tmdbImageSizeForVariant } from '../../shared/tmdb';
import { fetchSgdbImageBytes, resolveSgdbGallery } from '../sgdb';
import type { Storage } from '../storage';
import { fetchTmdbImageBytes, resolveTmdbGallery } from '../tmdb';
import { handleIpc, IpcTaggedError } from './typed';
import {
  assertGalleryVariant,
  assertImdbId,
  assertNonEmptyString,
  assertOptionalGalleryKind,
  assertOptionalGalleryListOptions,
  assertOptionalSgdbImageUrl,
  assertOptionalTmdbFilePath,
  assertOptionalTmdbIdentity,
  isSupportedImageBytes,
  MAX_IMAGE_BYTES,
} from './validation';

export function registerGalleryHandlers(
  storage: Storage,
  getTargetWindow: () => BrowserWindow | null
): void {
  const resolveWin = () => BrowserWindow.getFocusedWindow() ?? getTargetWindow();

  handleIpc('gallery:list', async (_event, rawImdbId, rawIdentity, rawOptions) => {
    const imdbId = assertImdbId(rawImdbId);
    const identity = assertOptionalTmdbIdentity(rawIdentity);
    const options = assertOptionalGalleryListOptions(rawOptions);
    const localItems = await storage.listLocalGalleryImages(imdbId);

    if (options?.provider === 'sgdb') {
      const [tmdbKey, sgdbKey] = await Promise.all([
        storage.readTmdbKey(),
        storage.readSgdbKey(),
      ]);
      const sgdbRes = await resolveSgdbGallery(
        options.title ?? '',
        sgdbKey,
        options.sgdbId,
        options.year
      );
      return {
        items: [...localItems, ...sgdbRes.items],
        hasTmdbKey: Boolean(tmdbKey.trim()),
        hasSgdbKey: sgdbRes.hasSgdbKey,
        galleryProvider: 'sgdb',
        ...(sgdbRes.sgdbId ? { sgdbId: sgdbRes.sgdbId } : {}),
      };
    }

    const apiKey = await storage.readTmdbKey();
    const tmdbRes = await resolveTmdbGallery(imdbId, apiKey, identity);
    return {
      items: [...localItems, ...tmdbRes.items],
      hasTmdbKey: tmdbRes.hasTmdbKey,
      galleryProvider: 'tmdb',
      ...(tmdbRes.tmdbIdentity ? { tmdbIdentity: tmdbRes.tmdbIdentity } : {}),
    };
  });

  handleIpc(
    'gallery:readImage',
    async (_event, rawImdbId, rawImageId, rawVariant, rawFilePath, rawKind, rawUrl) => {
      const imdbId = assertImdbId(rawImdbId);
      const imageId = assertNonEmptyString(rawImageId, 'imageId', 255);
      const variant = assertGalleryVariant(rawVariant);
      const filePath = assertOptionalTmdbFilePath(rawFilePath);
      const kind = assertOptionalGalleryKind(rawKind);
      const sgdbUrl = assertOptionalSgdbImageUrl(rawUrl);

      if (imageId.startsWith('local:')) {
        return storage.readLocalGalleryImage(imdbId, imageId);
      }
      if (imageId.startsWith('sgdb:')) {
        if (!sgdbUrl) return null;
        return fetchSgdbImageBytes(sgdbUrl);
      }
      if (!filePath) return null;
      return fetchTmdbImageBytes(filePath, tmdbImageSizeForVariant(variant, kind));
    }
  );

  handleIpc('gallery:addLocal', async (_event, rawImdbId) => {
    const imdbId = assertImdbId(rawImdbId);
    const win = resolveWin();
    const opts = {
      title: 'Add Gallery Image',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
      properties: ['openFile' as const],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) {
      return { ok: false };
    }

    const chosenPath = res.filePaths[0];
    const stat = await fs.stat(chosenPath);
    if (stat.size > MAX_IMAGE_BYTES) {
      throw new IpcTaggedError(
        `Image exceeds ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB limit.`,
        IpcErrorCode.FILE_TOO_LARGE
      );
    }

    const ext = path.extname(chosenPath).replace(/^\./, '').toLowerCase() || 'jpg';
    const bytes = new Uint8Array(await fs.readFile(chosenPath));
    if (!isSupportedImageBytes(bytes)) {
      throw new IpcTaggedError(
        'Selected file is not a valid JPEG, PNG, or WebP image.',
        IpcErrorCode.VALIDATION_FAILED
      );
    }

    const image = await storage.addLocalGalleryImage(imdbId, ext, bytes);
    return { ok: true, image, bytes };
  });

  handleIpc('gallery:removeLocal', async (_event, rawImdbId, rawImageId) => {
    const imdbId = assertImdbId(rawImdbId);
    const imageId = assertNonEmptyString(rawImageId, 'imageId', 255);
    const removed = await storage.removeLocalGalleryImage(imdbId, imageId);
    return { ok: removed };
  });

  handleIpc('gallery:setAsPoster', async (_event, rawImdbId, rawImageId, rawFilePath, rawUrl) => {
    const imdbId = assertImdbId(rawImdbId);
    const imageId = assertNonEmptyString(rawImageId, 'imageId', 255);
    const filePath = assertOptionalTmdbFilePath(rawFilePath);
    const sgdbUrl = assertOptionalSgdbImageUrl(rawUrl);

    let bytes: Uint8Array | null = null;
    if (imageId.startsWith('local:')) {
      bytes = await storage.readLocalGalleryImage(imdbId, imageId);
    } else if (imageId.startsWith('sgdb:')) {
      if (sgdbUrl) {
        bytes = await fetchSgdbImageBytes(sgdbUrl);
      }
    } else if (filePath) {
      bytes = await fetchTmdbImageBytes(filePath, 'w500');
    }
    if (!bytes || bytes.byteLength === 0) {
      return { ok: false };
    }
    await storage.writePoster(imdbId, bytes);
    return { ok: true, bytes };
  });
}
