import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
}));

import { IpcErrorCode } from '../shared/ipc';
import { classifyIpcError, IpcTaggedError } from '../electron/ipc/typed';
import {
  assertGalleryVariant,
  assertOptionalGalleryKind,
  assertOptionalGalleryListOptions,
  assertOptionalSgdbImageUrl,
  assertOptionalTmdbFilePath,
  assertOptionalTmdbIdentity,
  assertPosterResolveItems,
  assertSaveJpgSetFiles,
  assertSettingsInput,
  assertStoredLibrary,
  assertValidBackupLibrary,
  isSupportedImageBytes,
  MAX_BACKUP_BYTES,
} from '../electron/ipc/validation';

describe('IPC validation and error classification', () => {
  it('validates stored library shape and rejects malformed payloads', () => {
    expect(() => assertStoredLibrary(null)).toThrow(IpcTaggedError);
    expect(() => assertStoredLibrary({ version: 2, lists: [], order: [], activeId: null })).toThrow();
    expect(() => assertStoredLibrary({ version: 1, lists: [], order: [123], activeId: null })).toThrow();

    const valid = assertStoredLibrary({ version: 1, lists: [], order: [], activeId: null });
    expect(valid.version).toBe(1);

    const withAndWithoutTrash = assertStoredLibrary({
      version: 1,
      lists: [
        { id: 'l1', name: 'Legacy', bucket: 'movies', items: {}, tiers: [], pool: [], updatedAt: 1 },
        {
          id: 'l2',
          name: 'With Trash',
          bucket: 'movies',
          items: {},
          tiers: [],
          pool: [],
          trash: [{ item: { imdbId: 'tt1', title: 'Alpha', titleType: 'movie', genres: [], posterState: 'missing' }, removedAt: 10 }],
          updatedAt: 2,
        },
      ],
      order: ['l1', 'l2'],
      activeId: 'l1',
    });
    expect(withAndWithoutTrash.lists).toHaveLength(2);
    expect(MAX_BACKUP_BYTES).toBe(25 * 1024 * 1024);

    // Valid shapes (including minimal legacy list and trash) pass deep backup validation
    expect(assertValidBackupLibrary(withAndWithoutTrash).lists).toHaveLength(2);

    // Malformed nested backup payloads fail with VALIDATION_FAILED
    expect(() =>
      assertValidBackupLibrary({
        version: 1,
        lists: [{ id: 'bad', name: 'Bad', bucket: 'invalid', items: {}, tiers: [], pool: [], updatedAt: 1 }],
        order: ['bad'],
        activeId: 'bad',
      })
    ).toThrow(IpcTaggedError);
    try {
      assertValidBackupLibrary({
        version: 1,
        lists: [{ id: 'bad', name: 'Bad', bucket: 'movies', items: {}, tiers: [{ id: 't1', label: 'S', color: '#fff', itemIds: 'nope' }], pool: [], updatedAt: 1 }],
        order: ['bad'],
        activeId: 'bad',
      });
      expect.unreachable('expected validation failure');
    } catch (err) {
      expect(err).toBeInstanceOf(IpcTaggedError);
      expect((err as IpcTaggedError).code).toBe(IpcErrorCode.VALIDATION_FAILED);
    }
  });

  it('validates settings, TMDB identity, gallery arguments, and poster batches', () => {
    expect(assertSettingsInput({ tmdbKey: 'abc' })).toEqual({ tmdbKey: 'abc' });
    expect(assertSettingsInput({ sgdbKey: 'xyz' })).toEqual({ sgdbKey: 'xyz' });
    expect(assertSettingsInput({ tmdbKey: 'a', sgdbKey: '' })).toEqual({
      tmdbKey: 'a',
      sgdbKey: '',
    });
    expect(() => assertSettingsInput({ tmdbKey: 123 })).toThrow();
    expect(() => assertSettingsInput({ sgdbKey: 456 })).toThrow();

    expect(assertOptionalGalleryKind('grid')).toBe('grid');
    expect(assertOptionalGalleryKind('hero')).toBe('hero');
    expect(() => assertOptionalGalleryKind('banner')).toThrow();

    expect(
      assertOptionalGalleryListOptions({ provider: 'sgdb', sgdbId: 42, title: 'Hades', year: 2020 })
    ).toEqual({ provider: 'sgdb', sgdbId: 42, title: 'Hades', year: 2020 });
    expect(() => assertOptionalGalleryListOptions({ provider: 'igdb' })).toThrow();
    expect(() => assertOptionalGalleryListOptions({ sgdbId: -1 })).toThrow();

    expect(assertOptionalSgdbImageUrl('https://cdn2.steamgriddb.com/grid/1.png')).toBe(
      'https://cdn2.steamgriddb.com/grid/1.png'
    );
    expect(() => assertOptionalSgdbImageUrl('https://evil.example.com/1.png')).toThrow();

    expect(
      assertPosterResolveItems([
        { imdbId: 'tt0133093', title: 'The Matrix', bucket: 'movies', year: 1999 },
        { imdbId: 'tt1234567', title: 'Hades', bucket: 'games', year: 2020 },
      ])
    ).toEqual([
      { imdbId: 'tt0133093', title: 'The Matrix', bucket: 'movies', year: 1999 },
      { imdbId: 'tt1234567', title: 'Hades', bucket: 'games', year: 2020 },
    ]);
    expect(() =>
      assertPosterResolveItems([{ imdbId: 'tt1', title: 'X', bucket: 'invalid' }])
    ).toThrow();

    expect(assertOptionalTmdbIdentity({ tmdbId: 603, tmdbMediaType: 'movie' })).toEqual({
      tmdbId: 603,
      tmdbMediaType: 'movie',
    });
    expect(() =>
      assertOptionalTmdbIdentity({ tmdbId: '603/../evil', tmdbMediaType: 'movie' })
    ).toThrow();
    expect(() =>
      assertOptionalTmdbIdentity({ tmdbId: 603, tmdbMediaType: 'invalid' })
    ).toThrow();

    expect(assertGalleryVariant('thumb')).toBe('thumb');
    expect(() => assertGalleryVariant('original')).toThrow();

    expect(assertOptionalTmdbFilePath('/abc123.jpg')).toBe('/abc123.jpg');
    expect(() => assertOptionalTmdbFilePath('/../secret.jpg')).toThrow();

    expect(assertPosterResolveItems([{ imdbId: 'tt0133093', title: 'The Matrix' }])).toHaveLength(1);
    expect(() => assertPosterResolveItems([{ imdbId: '../bad', title: 'Bad' }])).toThrow();

    expect(() => assertSaveJpgSetFiles([])).toThrow();
    expect(
      assertSaveJpgSetFiles([{ filename: 'card.jpg', bytes: new Uint8Array([1, 2, 3]) }])
    ).toHaveLength(1);
  });

  it('validates JPEG, PNG, and WebP magic bytes', () => {
    expect(isSupportedImageBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(
      true
    );
    expect(
      isSupportedImageBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))
    ).toBe(true);
    expect(
      isSupportedImageBytes(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
      )
    ).toBe(true);
    expect(isSupportedImageBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(
      false
    );
  });

  it('classifies tagged and Node errno errors into structured IPC codes', () => {
    const tagged = classifyIpcError(new IpcTaggedError('bad input', IpcErrorCode.VALIDATION_FAILED));
    expect(tagged).toEqual({
      ok: false,
      error: { code: IpcErrorCode.VALIDATION_FAILED, message: 'bad input', details: undefined },
    });

    const enoent = Object.assign(new Error('missing file'), { code: 'ENOENT' });
    expect(classifyIpcError(enoent)).toEqual({
      ok: false,
      error: { code: IpcErrorCode.FILE_NOT_FOUND, message: 'missing file', details: undefined },
    });

    const enospc = Object.assign(new Error('no space'), { code: 'ENOSPC' });
    expect(classifyIpcError(enospc)).toEqual({
      ok: false,
      error: { code: IpcErrorCode.DISK_FULL, message: 'no space', details: undefined },
    });
  });
});
