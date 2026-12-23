import type { StoredLibrary } from './ipc';

export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
export const MAX_BACKUP_LISTS = 200;

const VALID_BUCKETS = new Set(['movies', 'animations', 'tv', 'games']);
const VALID_POSTER_STATES = new Set(['pending', 'ok', 'missing']);
const VALID_TMDB_MEDIA_TYPES = new Set(['movie', 'tv', 'tv_episode']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value));
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function validateItem(value: unknown, path: string): string | null {
  if (!isPlainObject(value)) return `${path} must be an object.`;
  if (typeof value.imdbId !== 'string' || !value.imdbId.trim()) {
    return `${path}.imdbId must be a non-empty string.`;
  }
  if (typeof value.title !== 'string') {
    return `${path}.title must be a string.`;
  }
  if (typeof value.titleType !== 'string') {
    return `${path}.titleType must be a string.`;
  }
  if (!isStringArray(value.genres)) {
    return `${path}.genres must be an array of strings.`;
  }
  if (typeof value.posterState !== 'string' || !VALID_POSTER_STATES.has(value.posterState)) {
    return `${path}.posterState is invalid.`;
  }
  if (!isOptionalFiniteNumber(value.year)) return `${path}.year must be a finite number.`;
  if (!isOptionalFiniteNumber(value.rating)) return `${path}.rating must be a finite number.`;
  if (!isOptionalFiniteNumber(value.runtime)) return `${path}.runtime must be a finite number.`;
  if (!isOptionalString(value.directors)) return `${path}.directors must be a string.`;
  if (!isOptionalString(value.overview)) return `${path}.overview must be a string.`;
  if (value.tmdbId !== undefined && (typeof value.tmdbId !== 'number' || !Number.isInteger(value.tmdbId) || value.tmdbId <= 0)) {
    return `${path}.tmdbId must be a positive integer.`;
  }
  if (value.tmdbMediaType !== undefined && (typeof value.tmdbMediaType !== 'string' || !VALID_TMDB_MEDIA_TYPES.has(value.tmdbMediaType))) {
    return `${path}.tmdbMediaType is invalid.`;
  }
  if (value.tmdbSeason !== undefined && (typeof value.tmdbSeason !== 'number' || !Number.isInteger(value.tmdbSeason) || value.tmdbSeason < 0)) {
    return `${path}.tmdbSeason must be a non-negative integer.`;
  }
  if (value.tmdbEpisode !== undefined && (typeof value.tmdbEpisode !== 'number' || !Number.isInteger(value.tmdbEpisode) || value.tmdbEpisode < 0)) {
    return `${path}.tmdbEpisode must be a non-negative integer.`;
  }
  return null;
}

function validateTier(value: unknown, path: string): string | null {
  if (!isPlainObject(value)) return `${path} must be an object.`;
  if (typeof value.id !== 'string' || !value.id.trim()) {
    return `${path}.id must be a non-empty string.`;
  }
  if (typeof value.label !== 'string') {
    return `${path}.label must be a string.`;
  }
  if (!isOptionalString(value.subtitle)) {
    return `${path}.subtitle must be a string.`;
  }
  if (typeof value.color !== 'string') {
    return `${path}.color must be a string.`;
  }
  if (!isStringArray(value.itemIds)) {
    return `${path}.itemIds must be an array of strings.`;
  }
  return null;
}

function validateTrashEntry(value: unknown, path: string): string | null {
  if (!isPlainObject(value)) return `${path} must be an object.`;
  const itemError = validateItem(value.item, `${path}.item`);
  if (itemError) return itemError;
  if (typeof value.removedAt !== 'number' || !Number.isFinite(value.removedAt)) {
    return `${path}.removedAt must be a finite number.`;
  }
  if (!isOptionalString(value.fromTierId)) {
    return `${path}.fromTierId must be a string.`;
  }
  return null;
}

function validateTierList(value: unknown, index: number): string | null {
  const path = `lists[${index}]`;
  if (!isPlainObject(value)) return `${path} must be an object.`;
  if (typeof value.id !== 'string' || !value.id.trim()) {
    return `${path}.id must be a non-empty string.`;
  }
  if (typeof value.name !== 'string') {
    return `${path}.name must be a string.`;
  }
  if (typeof value.bucket !== 'string' || !VALID_BUCKETS.has(value.bucket)) {
    return `${path}.bucket is invalid.`;
  }
  if (!isOptionalString(value.paletteId)) {
    return `${path}.paletteId must be a string.`;
  }
  if (!isPlainObject(value.items)) {
    return `${path}.items must be an object.`;
  }
  for (const [key, item] of Object.entries(value.items)) {
    const itemError = validateItem(item, `${path}.items.${key}`);
    if (itemError) return itemError;
  }
  if (!Array.isArray(value.tiers)) {
    return `${path}.tiers must be an array.`;
  }
  for (let t = 0; t < value.tiers.length; t += 1) {
    const tierError = validateTier(value.tiers[t], `${path}.tiers[${t}]`);
    if (tierError) return tierError;
  }
  if (!isStringArray(value.pool)) {
    return `${path}.pool must be an array of strings.`;
  }
  if (value.trash !== undefined) {
    if (!Array.isArray(value.trash)) {
      return `${path}.trash must be an array.`;
    }
    for (let k = 0; k < value.trash.length; k += 1) {
      const trashError = validateTrashEntry(value.trash[k], `${path}.trash[${k}]`);
      if (trashError) return trashError;
    }
  }
  if (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt)) {
    return `${path}.updatedAt must be a finite number.`;
  }
  return null;
}

export type LibraryBackupValidationResult =
  | { ok: true; data: StoredLibrary }
  | { ok: false; error: string };

export function validateLibraryBackup(value: unknown): LibraryBackupValidationResult {
  if (!isPlainObject(value)) {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }
  if (value.version !== 1) {
    return { ok: false, error: `Unsupported backup version: ${String(value.version)}.` };
  }
  if (!Array.isArray(value.lists)) {
    return { ok: false, error: 'Backup lists must be an array.' };
  }
  if (value.lists.length > MAX_BACKUP_LISTS) {
    return { ok: false, error: `Backup exceeds maximum of ${MAX_BACKUP_LISTS} tabs.` };
  }
  if (!isStringArray(value.order)) {
    return { ok: false, error: 'Backup order must be an array of strings.' };
  }
  if (value.activeId !== null && typeof value.activeId !== 'string') {
    return { ok: false, error: 'Backup activeId must be a string or null.' };
  }
  for (let i = 0; i < value.lists.length; i += 1) {
    const listError = validateTierList(value.lists[i], i);
    if (listError) return { ok: false, error: listError };
  }
  return {
    ok: true,
    data: {
      version: 1,
      lists: value.lists,
      order: value.order,
      activeId: value.activeId,
    },
  };
}

export function parseLibraryBackupJson(raw: string): LibraryBackupValidationResult {
  if (raw.length > MAX_BACKUP_BYTES || new TextEncoder().encode(raw).byteLength > MAX_BACKUP_BYTES) {
    return {
      ok: false,
      error: `Backup file exceeds ${Math.round(MAX_BACKUP_BYTES / (1024 * 1024))} MB limit.`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' };
  }
  return validateLibraryBackup(parsed);
}

/**
 * Formats the default dated backup filename using the user's local calendar date.
 */
export function formatBackupFilename(date: Date = new Date()): string {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `tierlist-backup-${year}-${month}-${day}.json`;
}
