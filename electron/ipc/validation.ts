import {
  IpcErrorCode,
  type Bucket,
  type GalleryImageKind,
  type GalleryImageVariant,
  type GalleryListOptions,
  type PosterResolveInput,
  type SettingsUpdateInput,
  type StoredLibrary,
  type TmdbIdentity,
} from '../../shared/ipc';
import {
  MAX_BACKUP_BYTES,
  MAX_BACKUP_LISTS,
  validateLibraryBackup,
} from '../../shared/libraryBackup';
import { sanitizeSgdbImageUrl } from '../../shared/sgdb';
import { sanitizeTmdbFilePath } from '../../shared/tmdb';
import { sanitizeImdbId } from '../storage';
import { IpcTaggedError } from './typed';

export { MAX_BACKUP_BYTES };
export const MAX_CSV_BYTES = 25 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_EXPORT_FILES = 24;
export const MAX_POSTER_RESOLVE_BATCH = 5000;
export const MAX_LIBRARY_LISTS = MAX_BACKUP_LISTS;

function failValidation(message: string, details?: unknown): never {
  throw new IpcTaggedError(message, IpcErrorCode.VALIDATION_FAILED, details);
}

export function assertNonEmptyString(
  value: unknown,
  field: string,
  maxLength = 512
): string {
  if (typeof value !== 'string') {
    failValidation(`${field} must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    failValidation(`${field} must not be empty.`);
  }
  if (trimmed.length > maxLength) {
    failValidation(`${field} exceeds maximum length (${maxLength}).`);
  }
  return trimmed;
}

export function assertOptionalString(
  value: unknown,
  field: string,
  maxLength = 2048
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    failValidation(`${field} must be a string.`);
  }
  if (value.length > maxLength) {
    failValidation(`${field} exceeds maximum length (${maxLength}).`);
  }
  return value;
}

export function assertImdbId(value: unknown): string {
  if (typeof value !== 'string') {
    failValidation('imdbId must be a string.');
  }
  try {
    return sanitizeImdbId(value);
  } catch (err) {
    failValidation((err as Error).message);
  }
}

export function assertUint8Array(
  value: unknown,
  field: string,
  maxBytes = MAX_IMAGE_BYTES
): Uint8Array {
  if (!(value instanceof Uint8Array)) {
    failValidation(`${field} must be a Uint8Array.`);
  }
  if (value.byteLength === 0) {
    failValidation(`${field} must not be empty.`);
  }
  if (value.byteLength > maxBytes) {
    throw new IpcTaggedError(
      `${field} exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
      IpcErrorCode.FILE_TOO_LARGE
    );
  }
  return value;
}

export function assertStoredLibrary(value: unknown): StoredLibrary {
  if (!value || typeof value !== 'object') {
    failValidation('Library payload must be an object.');
  }
  const obj = value as Record<string, unknown>;
  if (obj.version !== 1) {
    failValidation('Unsupported library version.');
  }
  if (!Array.isArray(obj.lists) || obj.lists.length > MAX_LIBRARY_LISTS) {
    failValidation('Library lists must be a bounded array.');
  }
  if (!Array.isArray(obj.order) || !obj.order.every((id) => typeof id === 'string')) {
    failValidation('Library order must be an array of strings.');
  }
  if (obj.activeId !== null && typeof obj.activeId !== 'string') {
    failValidation('Library activeId must be a string or null.');
  }
  return value as StoredLibrary;
}

export function assertValidBackupLibrary(value: unknown): StoredLibrary {
  const result = validateLibraryBackup(value);
  if (!result.ok) {
    failValidation(result.error);
  }
  return result.data;
}

export function assertSettingsInput(value: unknown): SettingsUpdateInput {
  if (!value || typeof value !== 'object') {
    failValidation('Settings payload must be an object.');
  }
  const obj = value as Record<string, unknown>;
  const out: SettingsUpdateInput = {};
  if (obj.tmdbKey !== undefined) {
    if (typeof obj.tmdbKey !== 'string') {
      failValidation('tmdbKey must be a string.');
    }
    if (obj.tmdbKey.length > 2048) {
      failValidation('tmdbKey exceeds maximum length.');
    }
    out.tmdbKey = obj.tmdbKey;
  }
  if (obj.sgdbKey !== undefined) {
    if (typeof obj.sgdbKey !== 'string') {
      failValidation('sgdbKey must be a string.');
    }
    if (obj.sgdbKey.length > 2048) {
      failValidation('sgdbKey exceeds maximum length.');
    }
    out.sgdbKey = obj.sgdbKey;
  }
  return out;
}

const VALID_BUCKETS = new Set<Bucket>(['movies', 'animations', 'tv', 'games']);

export function assertPosterResolveItems(value: unknown): PosterResolveInput[] {
  if (!Array.isArray(value)) {
    failValidation('items must be an array.');
  }
  if (value.length > MAX_POSTER_RESOLVE_BATCH) {
    failValidation(`Cannot resolve more than ${MAX_POSTER_RESOLVE_BATCH} items at once.`);
  }
  return value.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      failValidation(`items[${idx}] must be an object.`);
    }
    const obj = entry as Record<string, unknown>;
    const imdbId = assertImdbId(obj.imdbId);
    const title = typeof obj.title === 'string' ? obj.title.slice(0, 500) : '';
    const out: PosterResolveInput = { imdbId, title };
    if (obj.bucket !== undefined) {
      if (typeof obj.bucket !== 'string' || !VALID_BUCKETS.has(obj.bucket as Bucket)) {
        failValidation(`items[${idx}].bucket is invalid.`);
      }
      out.bucket = obj.bucket as Bucket;
    }
    if (obj.year !== undefined) {
      if (typeof obj.year !== 'number' || !Number.isInteger(obj.year) || obj.year < 1800 || obj.year > 2200) {
        failValidation(`items[${idx}].year must be a valid integer year.`);
      }
      out.year = obj.year;
    }
    if (obj.force !== undefined) {
      if (typeof obj.force !== 'boolean') {
        failValidation(`items[${idx}].force must be a boolean.`);
      }
      out.force = obj.force;
    }
    return out;
  });
}

export function assertOptionalTmdbIdentity(value: unknown): TmdbIdentity | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object') {
    failValidation('tmdbIdentity must be an object.');
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj.tmdbId !== 'number' || !Number.isInteger(obj.tmdbId) || obj.tmdbId <= 0) {
    failValidation('tmdbIdentity.tmdbId must be a positive integer.');
  }
  if (
    obj.tmdbMediaType !== 'movie' &&
    obj.tmdbMediaType !== 'tv' &&
    obj.tmdbMediaType !== 'tv_episode'
  ) {
    failValidation('tmdbIdentity.tmdbMediaType is invalid.');
  }
  const out: TmdbIdentity = {
    tmdbId: obj.tmdbId,
    tmdbMediaType: obj.tmdbMediaType,
  };
  if (obj.tmdbSeason !== undefined) {
    if (typeof obj.tmdbSeason !== 'number' || !Number.isInteger(obj.tmdbSeason) || obj.tmdbSeason < 0) {
      failValidation('tmdbIdentity.tmdbSeason must be a non-negative integer.');
    }
    out.tmdbSeason = obj.tmdbSeason;
  }
  if (obj.tmdbEpisode !== undefined) {
    if (
      typeof obj.tmdbEpisode !== 'number' ||
      !Number.isInteger(obj.tmdbEpisode) ||
      obj.tmdbEpisode < 0
    ) {
      failValidation('tmdbIdentity.tmdbEpisode must be a non-negative integer.');
    }
    out.tmdbEpisode = obj.tmdbEpisode;
  }
  return out;
}

export function assertGalleryVariant(value: unknown): GalleryImageVariant {
  if (value !== 'thumb' && value !== 'full') {
    failValidation('variant must be "thumb" or "full".');
  }
  return value;
}

export function assertOptionalGalleryKind(value: unknown): GalleryImageKind | undefined {
  if (value === undefined) return undefined;
  if (
    value !== 'backdrop' &&
    value !== 'poster' &&
    value !== 'still' &&
    value !== 'grid' &&
    value !== 'hero' &&
    value !== 'custom'
  ) {
    failValidation('Invalid gallery image kind.');
  }
  return value;
}

export function assertOptionalGalleryListOptions(
  value: unknown
): GalleryListOptions | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object') {
    failValidation('gallery options must be an object.');
  }
  const obj = value as Record<string, unknown>;
  const out: GalleryListOptions = {};
  if (obj.provider !== undefined) {
    if (obj.provider !== 'tmdb' && obj.provider !== 'sgdb') {
      failValidation('gallery options.provider must be "tmdb" or "sgdb".');
    }
    out.provider = obj.provider;
  }
  if (obj.sgdbId !== undefined) {
    if (typeof obj.sgdbId !== 'number' || !Number.isInteger(obj.sgdbId) || obj.sgdbId <= 0) {
      failValidation('gallery options.sgdbId must be a positive integer.');
    }
    out.sgdbId = obj.sgdbId;
  }
  if (obj.title !== undefined) {
    if (typeof obj.title !== 'string') {
      failValidation('gallery options.title must be a string.');
    }
    out.title = obj.title.slice(0, 500);
  }
  if (obj.year !== undefined) {
    if (
      typeof obj.year !== 'number' ||
      !Number.isInteger(obj.year) ||
      obj.year < 1800 ||
      obj.year > 2200
    ) {
      failValidation('gallery options.year must be a valid integer year.');
    }
    out.year = obj.year;
  }
  return out;
}

export function assertSgdbImageUrl(value: unknown): string {
  if (typeof value !== 'string') {
    failValidation('url must be a string.');
  }
  try {
    return sanitizeSgdbImageUrl(value);
  } catch (err) {
    failValidation((err as Error).message);
  }
}

export function assertOptionalSgdbImageUrl(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  return assertSgdbImageUrl(value);
}

export function assertOptionalTmdbFilePath(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    failValidation('filePath must be a string.');
  }
  try {
    return sanitizeTmdbFilePath(value);
  } catch (err) {
    failValidation((err as Error).message);
  }
}

export function assertSaveJpgSetFiles(
  value: unknown
): Array<{ filename: string; bytes: Uint8Array }> {
  if (!Array.isArray(value)) {
    failValidation('files must be an array.');
  }
  if (value.length === 0 || value.length > MAX_EXPORT_FILES) {
    failValidation(`files count must be between 1 and ${MAX_EXPORT_FILES}.`);
  }
  return value.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      failValidation(`files[${idx}] must be an object.`);
    }
    const obj = entry as Record<string, unknown>;
    const filename = assertNonEmptyString(obj.filename, `files[${idx}].filename`, 255);
    const bytes = assertUint8Array(obj.bytes, `files[${idx}].bytes`, MAX_IMAGE_BYTES);
    return { filename, bytes };
  });
}

export function isSupportedImageBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true;
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}
