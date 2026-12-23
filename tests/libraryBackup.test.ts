import { describe, expect, it } from 'vitest';
import {
  MAX_BACKUP_BYTES,
  MAX_BACKUP_LISTS,
  formatBackupFilename,
  parseLibraryBackupJson,
  validateLibraryBackup,
} from '../shared/libraryBackup';

function makeValidBackup() {
  return {
    version: 1 as const,
    lists: [
      {
        id: 'list-1',
        name: 'Movies 2026',
        bucket: 'movies' as const,
        paletteId: 'editorial-pop',
        items: {
          tt0133093: {
            imdbId: 'tt0133093',
            title: 'Sample Film',
            year: 1999,
            titleType: 'movie',
            genres: ['Sci-Fi', 'Action'],
            rating: 8.7,
            runtime: 136,
            directors: 'Sample Director',
            overview: 'A sample overview.',
            posterState: 'ok' as const,
            tmdbId: 603,
            tmdbMediaType: 'movie' as const,
          },
        },
        tiers: [
          {
            id: 'tier-s',
            label: 'S',
            subtitle: 'Masterpiece',
            color: '#ff5c1a',
            itemIds: ['tt0133093'],
          },
        ],
        pool: [],
        trash: [
          {
            item: {
              imdbId: 'tt0000001',
              title: 'Removed Film',
              titleType: 'movie',
              genres: [],
              posterState: 'missing' as const,
            },
            removedAt: 1700000000000,
            fromTierId: 'tier-s',
          },
        ],
        updatedAt: 1700000000123,
      },
    ],
    order: ['list-1'],
    activeId: 'list-1',
  };
}

describe('libraryBackup helpers', () => {
  it('formats backup filenames with local YYYY-MM-DD', () => {
    expect(formatBackupFilename(new Date(2026, 0, 5))).toBe('tierlist-backup-2026-01-05.json');
    expect(formatBackupFilename(new Date(2026, 11, 21))).toBe('tierlist-backup-2026-12-21.json');
  });

  it('accepts valid full and minimal legacy backups', () => {
    const full = makeValidBackup();
    expect(validateLibraryBackup(full)).toEqual({ ok: true, data: full });

    const parsed = parseLibraryBackupJson(JSON.stringify(full));
    expect(parsed.ok).toBe(true);

    const minimal = {
      version: 1,
      lists: [
        {
          id: 'l1',
          name: 'Legacy',
          bucket: 'tv',
          items: {},
          tiers: [],
          pool: [],
          updatedAt: 1,
        },
      ],
      order: ['l1'],
      activeId: null,
    };
    expect(validateLibraryBackup(minimal)).toEqual({ ok: true, data: minimal });
  });

  it('strips unexpected top-level properties from validated output', () => {
    const payload = { ...makeValidBackup(), extraSecret: 'should-not-stick' };
    const result = validateLibraryBackup(payload);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect('extraSecret' in result.data).toBe(false);
    }
  });

  it('rejects invalid JSON and oversized payloads', () => {
    expect(parseLibraryBackupJson('{not valid json')).toEqual({
      ok: false,
      error: 'Backup file is not valid JSON.',
    });

    const oversized = 'x'.repeat(MAX_BACKUP_BYTES + 1);
    const res = parseLibraryBackupJson(oversized);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('25 MB');
    }
  });

  it('rejects unsupported versions and malformed nested structures', () => {
    expect(validateLibraryBackup(null).ok).toBe(false);
    expect(validateLibraryBackup([]).ok).toBe(false);
    expect(validateLibraryBackup({ ...makeValidBackup(), version: 2 }).ok).toBe(false);
    expect(validateLibraryBackup({ ...makeValidBackup(), order: [1] }).ok).toBe(false);
    expect(validateLibraryBackup({ ...makeValidBackup(), activeId: 123 }).ok).toBe(false);

    const tooManyLists = Array.from({ length: MAX_BACKUP_LISTS + 1 }, (_, i) => ({
      id: `l-${i}`,
      name: `List ${i}`,
      bucket: 'movies',
      items: {},
      tiers: [],
      pool: [],
      updatedAt: 1,
    }));
    expect(validateLibraryBackup({ version: 1, lists: tooManyLists, order: [], activeId: null }).ok).toBe(false);

    const badBucket = makeValidBackup();
    (badBucket.lists[0] as { bucket: string }).bucket = 'podcasts';
    expect(validateLibraryBackup(badBucket).ok).toBe(false);

    const badPosterState = makeValidBackup();
    (badPosterState.lists[0].items.tt0133093 as { posterState: string }).posterState = 'broken';
    expect(validateLibraryBackup(badPosterState).ok).toBe(false);

    const badTier = makeValidBackup();
    (badTier.lists[0].tiers[0] as unknown as { itemIds: string }).itemIds = 'tt1';
    expect(validateLibraryBackup(badTier).ok).toBe(false);

    const badTrash = makeValidBackup();
    (badTrash.lists[0].trash[0] as { removedAt: number }).removedAt = Number.NaN;
    expect(validateLibraryBackup(badTrash).ok).toBe(false);

    const badItemTmdbId = makeValidBackup();
    badItemTmdbId.lists[0].items.tt0133093.tmdbId = -5;
    expect(validateLibraryBackup(badItemTmdbId).ok).toBe(false);

    const badItemsArray = makeValidBackup();
    (badItemsArray.lists[0] as unknown as { items: unknown[] }).items = [];
    expect(validateLibraryBackup(badItemsArray).ok).toBe(false);
  });
});
