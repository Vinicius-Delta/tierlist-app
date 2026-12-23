import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EMPTY_LIBRARY, createStorage, extractLocalGalleryFilename, sanitizeImdbId } from '../electron/storage';

describe('electron storage', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  async function makeTempDir() {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tierlist-storage-'));
    tempDirs.push(dir);
    return dir;
  }

  it('writes library atomically and recovers cleanly from corrupt JSON', async () => {
    const dir = await makeTempDir();
    const storage = createStorage(dir);

    expect(await storage.loadLibrary()).toEqual(EMPTY_LIBRARY);

    await storage.saveLibrary({
      version: 1,
      lists: [{ id: 'l1' }],
      order: ['l1'],
      activeId: 'l1',
    });
    const loaded = await storage.loadLibrary();
    expect(loaded.activeId).toBe('l1');
    expect(loaded.lists).toHaveLength(1);

    // Corrupt library.json
    await fs.writeFile(storage.libraryPath, '{broken json', 'utf8');
    const recovered = await storage.loadLibrary();
    expect(recovered).toEqual(EMPTY_LIBRARY);

    const files = await fs.readdir(dir);
    expect(files.some((f) => f.startsWith('library.json.corrupt.'))).toBe(true);
  });

  it('encrypts TMDB and SteamGridDB keys independently via cipher and validates poster IDs against path traversal', async () => {
    const dir = await makeTempDir();
    const storage = createStorage(dir, {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8'),
      decrypt: (buf) => buf.toString('utf8').replace(/^enc:/, ''),
    });

    const summary = await storage.saveTmdbKey('secret-tmdb-key-9999');
    expect(summary).toEqual({
      hasTmdbKey: true,
      maskedTmdbKey: '••••••••9999',
      hasSgdbKey: false,
    });

    const withBoth = await storage.saveSettings({ sgdbKey: 'secret-sgdb-key-1234' });
    expect(withBoth).toEqual({
      hasTmdbKey: true,
      maskedTmdbKey: '••••••••9999',
      hasSgdbKey: true,
      maskedSgdbKey: '••••••••1234',
    });

    const raw = await fs.readFile(storage.settingsPath, 'utf8');
    expect(raw).not.toContain('secret-tmdb-key-9999');
    expect(raw).not.toContain('secret-sgdb-key-1234');
    expect(await storage.readTmdbKey()).toBe('secret-tmdb-key-9999');
    expect(await storage.readSgdbKey()).toBe('secret-sgdb-key-1234');

    // Clearing SteamGridDB key preserves TMDB key
    const clearedSgdb = await storage.saveSettings({ sgdbKey: '' });
    expect(clearedSgdb).toEqual({
      hasTmdbKey: true,
      maskedTmdbKey: '••••••••9999',
      hasSgdbKey: false,
    });
    expect(await storage.readTmdbKey()).toBe('secret-tmdb-key-9999');
    expect(await storage.readSgdbKey()).toBe('');

    // Re-saving SGDB and clearing TMDB preserves SGDB key
    await storage.saveSettings({ sgdbKey: 'sgdb-again-5678' });
    const clearedTmdb = await storage.saveSettings({ tmdbKey: '' });
    expect(clearedTmdb).toEqual({
      hasTmdbKey: false,
      hasSgdbKey: true,
      maskedSgdbKey: '••••••••5678',
    });
    expect(await storage.readTmdbKey()).toBe('');
    expect(await storage.readSgdbKey()).toBe('sgdb-again-5678');

    await storage.writePoster('tt0133093', new Uint8Array([9, 8, 7]));
    expect(await storage.hasPoster('tt0133093')).toBe(true);
    expect(await storage.readPoster('tt0133093')).toEqual(new Uint8Array([9, 8, 7]));

    expect(() => sanitizeImdbId('../evil')).toThrow();
    expect(() => sanitizeImdbId('tt0133093')).not.toThrow();
  });

  it('persists, lists, reads, removes local gallery images and rejects path traversal', async () => {
    const dir = await makeTempDir();
    const storage = createStorage(dir);

    expect(await storage.listLocalGalleryImages('tt0133093')).toEqual([]);

    const added1 = await storage.addLocalGalleryImage('tt0133093', 'png', new Uint8Array([1, 2, 3]));
    const added2 = await storage.addLocalGalleryImage('tt0133093', '.jpeg', new Uint8Array([4, 5, 6]));
    expect(added1.id).toMatch(/^local:.*\.png$/);
    expect(added2.id).toMatch(/^local:.*\.jpg$/);

    const listed = await storage.listLocalGalleryImages('tt0133093');
    expect(listed.map((x) => x.id).sort()).toEqual([added1.id, added2.id].sort());

    expect(await storage.readLocalGalleryImage('tt0133093', added1.id)).toEqual(
      new Uint8Array([1, 2, 3])
    );

    expect(await storage.removeLocalGalleryImage('tt0133093', added1.id)).toBe(true);
    expect(await storage.readLocalGalleryImage('tt0133093', added1.id)).toBeNull();
    expect(await storage.removeLocalGalleryImage('tt0133093', added1.id)).toBe(false);

    expect(() => extractLocalGalleryFilename('local:../evil.jpg')).toThrow();
    expect(() => extractLocalGalleryFilename('local:foo/bar.png')).toThrow();
    await expect(
      storage.addLocalGalleryImage('tt0133093', 'exe', new Uint8Array([1]))
    ).rejects.toThrow();
    await expect(storage.listLocalGalleryImages('../bad')).rejects.toThrow();
  });

  it('serializes concurrent saveLibrary writes in invocation order', async () => {
    const dir = await makeTempDir();
    const storage = createStorage(dir);

    await Promise.all([
      storage.saveLibrary({ version: 1, lists: [{ id: 'first' }], order: ['first'], activeId: 'first' }),
      storage.saveLibrary({ version: 1, lists: [{ id: 'second' }], order: ['second'], activeId: 'second' }),
      storage.saveLibrary({ version: 1, lists: [{ id: 'final' }], order: ['final'], activeId: 'final' }),
    ]);

    const loaded = await storage.loadLibrary();
    expect(loaded.activeId).toBe('final');
    expect(loaded.order).toEqual(['final']);
  });
});
