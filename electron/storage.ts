import fs from 'node:fs/promises';
import path from 'node:path';

export interface StoredLibrary {
  version: 1;
  lists: unknown[];
  order: string[];
  activeId: string | null;
}

export interface SecretCipher {
  isAvailable: () => boolean;
  encrypt: (plain: string) => Buffer;
  decrypt: (encrypted: Buffer) => string;
}

interface RawSettingsFile {
  version: 1;
  encryptedTmdbKey?: string;
  plainTmdbKey?: string;
  encryptedSgdbKey?: string;
  plainSgdbKey?: string;
}

export const EMPTY_LIBRARY: StoredLibrary = {
  version: 1,
  lists: [],
  order: [],
  activeId: null,
};

export function sanitizeImdbId(imdbId: string): string {
  const cleaned = imdbId.trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleaned)) {
    throw new Error(`Invalid IMDb ID: "${imdbId}"`);
  }
  return cleaned;
}

const ALLOWED_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

export function normalizeGalleryExt(extOrName: string): string {
  const cleaned = extOrName.trim().replace(/^\./, '').toLowerCase();
  if (!ALLOWED_IMAGE_EXTS.has(cleaned)) {
    throw new Error(`Unsupported gallery image extension: "${extOrName}"`);
  }
  return cleaned === 'jpeg' ? 'jpg' : cleaned;
}

export function extractLocalGalleryFilename(imageId: string): string {
  const raw = imageId.startsWith('local:') ? imageId.slice('local:'.length) : imageId;
  const cleaned = raw.trim();
  if (!/^[a-zA-Z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$/i.test(cleaned)) {
    throw new Error(`Invalid local gallery image ID: "${imageId}"`);
  }
  return cleaned;
}

export async function atomicWriteFile(filePath: string, data: string | Uint8Array): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  await fs.writeFile(tmpPath, data);

  const maxRenameAttempts = 3;
  for (let attempt = 0; attempt < maxRenameAttempts; attempt += 1) {
    try {
      await fs.rename(tmpPath, filePath);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      const isTransientLock = (code === 'EBUSY' || code === 'EPERM') && attempt < maxRenameAttempts - 1;
      if (isTransientLock) {
        await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
        continue;
      }
      try {
        await fs.unlink(tmpPath);
      } catch {
        // Ignore cleanup errors
      }
      throw err;
    }
  }
}

export async function atomicWriteJson(filePath: string, value: unknown): Promise<void> {
  await atomicWriteFile(filePath, JSON.stringify(value, null, 2));
}

export async function readJsonWithRecovery<T>(
  filePath: string,
  fallback: T,
  validate?: (parsed: unknown) => parsed is T
): Promise<T> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return fallback;
    }
    throw err;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (validate && !validate(parsed)) {
      throw new Error('Invalid JSON schema');
    }
    return parsed as T;
  } catch {
    // Preserve corrupt file for forensics and recover cleanly
    const corruptPath = `${filePath}.corrupt.${Date.now()}`;
    try {
      await fs.rename(filePath, corruptPath);
    } catch {
      // Ignore rename failures during recovery
    }
    return fallback;
  }
}

function isValidLibrary(value: unknown): value is StoredLibrary {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.version === 1 &&
    Array.isArray(obj.lists) &&
    Array.isArray(obj.order) &&
    (obj.activeId === null || typeof obj.activeId === 'string')
  );
}

export function maskSecret(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `••••••••${trimmed.slice(-4)}`;
}

export function createStorage(userDataDir: string, cipher?: SecretCipher) {
  const libraryPath = path.join(userDataDir, 'library.json');
  const settingsPath = path.join(userDataDir, 'settings.json');
  const postersDir = path.join(userDataDir, 'posters');
  const galleryDir = path.join(userDataDir, 'gallery');

  let libraryWriteQueue: Promise<void> = Promise.resolve();

  async function loadLibrary(): Promise<StoredLibrary> {
    await libraryWriteQueue.catch(() => {});
    return readJsonWithRecovery<StoredLibrary>(libraryPath, EMPTY_LIBRARY, isValidLibrary);
  }

  async function saveLibrary(library: StoredLibrary): Promise<void> {
    const nextWrite = libraryWriteQueue.catch(() => {}).then(() => atomicWriteJson(libraryPath, library));
    libraryWriteQueue = nextWrite;
    return nextWrite;
  }

  function decodeSecret(encrypted?: string, plain?: string): string {
    if (encrypted && cipher?.isAvailable()) {
      try {
        return cipher.decrypt(Buffer.from(encrypted, 'base64'));
      } catch {
        return '';
      }
    }
    return plain ?? '';
  }

  function applySecret(
    target: { encrypted?: string; plain?: string },
    rawValue: string
  ): { encrypted?: string; plain?: string } {
    const trimmed = rawValue.trim();
    if (!trimmed) return {};
    if (cipher?.isAvailable()) {
      return { encrypted: cipher.encrypt(trimmed).toString('base64') };
    }
    return { plain: trimmed };
  }

  async function readTmdbKey(): Promise<string> {
    const raw = await readJsonWithRecovery<RawSettingsFile>(settingsPath, { version: 1 });
    return decodeSecret(raw.encryptedTmdbKey, raw.plainTmdbKey);
  }

  async function readSgdbKey(): Promise<string> {
    const raw = await readJsonWithRecovery<RawSettingsFile>(settingsPath, { version: 1 });
    return decodeSecret(raw.encryptedSgdbKey, raw.plainSgdbKey);
  }

  function summarizeSettings(tmdbKey: string, sgdbKey: string): {
    hasTmdbKey: boolean;
    maskedTmdbKey?: string;
    hasSgdbKey: boolean;
    maskedSgdbKey?: string;
  } {
    const tmdb = tmdbKey.trim();
    const sgdb = sgdbKey.trim();
    return {
      hasTmdbKey: Boolean(tmdb),
      ...(tmdb ? { maskedTmdbKey: maskSecret(tmdb) } : {}),
      hasSgdbKey: Boolean(sgdb),
      ...(sgdb ? { maskedSgdbKey: maskSecret(sgdb) } : {}),
    };
  }

  async function getSettingsSummary(): Promise<{
    hasTmdbKey: boolean;
    maskedTmdbKey?: string;
    hasSgdbKey: boolean;
    maskedSgdbKey?: string;
  }> {
    const raw = await readJsonWithRecovery<RawSettingsFile>(settingsPath, { version: 1 });
    return summarizeSettings(
      decodeSecret(raw.encryptedTmdbKey, raw.plainTmdbKey),
      decodeSecret(raw.encryptedSgdbKey, raw.plainSgdbKey)
    );
  }

  async function saveSettings(input: { tmdbKey?: string; sgdbKey?: string }): Promise<{
    hasTmdbKey: boolean;
    maskedTmdbKey?: string;
    hasSgdbKey: boolean;
    maskedSgdbKey?: string;
  }> {
    const raw = await readJsonWithRecovery<RawSettingsFile>(settingsPath, { version: 1 });
    const payload: RawSettingsFile = {
      version: 1,
      ...(raw.encryptedTmdbKey ? { encryptedTmdbKey: raw.encryptedTmdbKey } : {}),
      ...(raw.plainTmdbKey ? { plainTmdbKey: raw.plainTmdbKey } : {}),
      ...(raw.encryptedSgdbKey ? { encryptedSgdbKey: raw.encryptedSgdbKey } : {}),
      ...(raw.plainSgdbKey ? { plainSgdbKey: raw.plainSgdbKey } : {}),
    };

    if (input.tmdbKey !== undefined) {
      delete payload.encryptedTmdbKey;
      delete payload.plainTmdbKey;
      const next = applySecret({}, input.tmdbKey);
      if (next.encrypted) payload.encryptedTmdbKey = next.encrypted;
      if (next.plain) payload.plainTmdbKey = next.plain;
    }

    if (input.sgdbKey !== undefined) {
      delete payload.encryptedSgdbKey;
      delete payload.plainSgdbKey;
      const next = applySecret({}, input.sgdbKey);
      if (next.encrypted) payload.encryptedSgdbKey = next.encrypted;
      if (next.plain) payload.plainSgdbKey = next.plain;
    }

    await atomicWriteJson(settingsPath, payload);
    return summarizeSettings(
      input.tmdbKey !== undefined ? input.tmdbKey : decodeSecret(payload.encryptedTmdbKey, payload.plainTmdbKey),
      input.sgdbKey !== undefined ? input.sgdbKey : decodeSecret(payload.encryptedSgdbKey, payload.plainSgdbKey)
    );
  }

  async function saveTmdbKey(tmdbKey: string) {
    return saveSettings({ tmdbKey });
  }

  async function saveSgdbKey(sgdbKey: string) {
    return saveSettings({ sgdbKey });
  }

  function posterPath(imdbId: string): string {
    return path.join(postersDir, `${sanitizeImdbId(imdbId)}.jpg`);
  }

  async function hasPoster(imdbId: string): Promise<boolean> {
    try {
      await fs.access(posterPath(imdbId));
      return true;
    } catch {
      return false;
    }
  }

  async function readPoster(imdbId: string): Promise<Uint8Array | null> {
    try {
      const buf = await fs.readFile(posterPath(imdbId));
      return new Uint8Array(buf);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  async function writePoster(imdbId: string, bytes: Uint8Array): Promise<void> {
    await atomicWriteFile(posterPath(imdbId), bytes);
  }

  function itemGalleryDir(imdbId: string): string {
    return path.join(galleryDir, sanitizeImdbId(imdbId));
  }

  function localGalleryImagePath(imdbId: string, imageId: string): string {
    return path.join(itemGalleryDir(imdbId), extractLocalGalleryFilename(imageId));
  }

  async function listLocalGalleryImages(
    imdbId: string
  ): Promise<Array<{ id: string; source: 'local'; kind: 'custom' }>> {
    const dir = itemGalleryDir(imdbId);
    let entries: string[];
    try {
      entries = await fs.readdir(dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw err;
    }

    return entries
      .filter((name) => /^[a-zA-Z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$/i.test(name))
      .sort((a, b) => b.localeCompare(a))
      .map((name) => ({
        id: `local:${name}`,
        source: 'local' as const,
        kind: 'custom' as const,
      }));
  }

  async function addLocalGalleryImage(
    imdbId: string,
    ext: string,
    bytes: Uint8Array
  ): Promise<{ id: string; source: 'local'; kind: 'custom' }> {
    const normExt = normalizeGalleryExt(ext);
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${normExt}`;
    const fullPath = path.join(itemGalleryDir(imdbId), filename);
    await atomicWriteFile(fullPath, bytes);
    return {
      id: `local:${filename}`,
      source: 'local',
      kind: 'custom',
    };
  }

  async function readLocalGalleryImage(imdbId: string, imageId: string): Promise<Uint8Array | null> {
    try {
      const buf = await fs.readFile(localGalleryImagePath(imdbId, imageId));
      return new Uint8Array(buf);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  async function removeLocalGalleryImage(imdbId: string, imageId: string): Promise<boolean> {
    try {
      await fs.unlink(localGalleryImagePath(imdbId, imageId));
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return false;
      }
      throw err;
    }
  }

  return {
    libraryPath,
    settingsPath,
    postersDir,
    galleryDir,
    loadLibrary,
    saveLibrary,
    readTmdbKey,
    readSgdbKey,
    getSettingsSummary,
    saveSettings,
    saveTmdbKey,
    saveSgdbKey,
    posterPath,
    hasPoster,
    readPoster,
    writePoster,
    listLocalGalleryImages,
    addLocalGalleryImage,
    readLocalGalleryImage,
    removeLocalGalleryImage,
  };
}

export type Storage = ReturnType<typeof createStorage>;
