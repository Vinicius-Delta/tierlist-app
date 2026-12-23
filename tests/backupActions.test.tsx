import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LoadBackupConfirmDialog } from '@/components/LoadBackupConfirmDialog';
import { runLoadBackup, runSaveBackup } from '@/lib/backupActions';
import type { Library, TierList } from '@/types';

function makeList(id: string, name: string): TierList {
  return {
    id,
    name,
    bucket: 'movies',
    paletteId: 'editorial-pop',
    items: {
      tt1: {
        imdbId: 'tt1',
        title: 'Example Title',
        titleType: 'movie',
        genres: ['Drama'],
        posterState: 'ok',
      },
    },
    tiers: [
      {
        id: 't-s',
        label: 'S',
        color: '#ff5c1a',
        itemIds: ['tt1'],
      },
    ],
    pool: [],
    updatedAt: 1700000000000,
  };
}

function makeLibrary(lists: TierList[]): Library {
  return {
    version: 1,
    lists,
    order: lists.map((l) => l.id),
    activeId: lists[0]?.id ?? null,
  };
}

describe('library backup renderer flows', () => {
  it('guards save when zero tabs are open without calling save dialog', async () => {
    const saveJson = vi.fn();
    const res = await runSaveBackup({
      getLibrary: () => makeLibrary([]),
      saveJson,
    });
    expect(res).toEqual({ status: 'empty' });
    expect(saveJson).not.toHaveBeenCalled();
  });

  it('saves only the library snapshot with dated filename and handles cancel/errors', async () => {
    const lib = makeLibrary([makeList('l1', 'Movies'), makeList('l2', 'TV')]);
    const saveJson = vi.fn().mockResolvedValueOnce({ savedPath: 'C:\\docs\\backup.json' });
    const saved = await runSaveBackup({
      getLibrary: () =>
        ({
          ...lib,
          tmdbKey: 'must-not-be-exported',
        }) as Library,
      saveJson,
      now: new Date(2026, 11, 21),
    });

    expect(saved).toEqual({
      status: 'saved',
      savedPath: 'C:\\docs\\backup.json',
      tabCount: 2,
    });
    expect(saveJson).toHaveBeenCalledTimes(1);
    const [payload, suggestedName] = saveJson.mock.calls[0];
    expect(suggestedName).toBe('tierlist-backup-2026-12-21.json');
    expect(payload).toEqual(lib);
    expect('tmdbKey' in payload).toBe(false);

    saveJson.mockResolvedValueOnce({ savedPath: null });
    expect(
      await runSaveBackup({
        getLibrary: () => lib,
        saveJson,
      })
    ).toEqual({ status: 'canceled' });

    saveJson.mockRejectedValueOnce(new Error('Disk full'));
    expect(
      await runSaveBackup({
        getLibrary: () => lib,
        saveJson,
      })
    ).toEqual({ status: 'error', message: 'Disk full' });
  });

  it('restores immediately when workspace is empty', async () => {
    const backup = makeLibrary([makeList('b1', 'Restored Movies')]);
    const hydrate = vi.fn();
    const res = await runLoadBackup({
      openJson: async () => ({ name: 'backup.json', content: JSON.stringify(backup) }),
      getCurrentTabCount: () => 0,
      hydrate,
    });

    expect(res).toEqual({ status: 'hydrated', fileName: 'backup.json', tabCount: 1 });
    expect(hydrate).toHaveBeenCalledTimes(1);
    expect(hydrate).toHaveBeenCalledWith(backup);
  });

  it('requests confirmation without hydrating when tabs are already open', async () => {
    const backup = makeLibrary([makeList('b1', 'One'), makeList('b2', 'Two')]);
    const hydrate = vi.fn();
    const res = await runLoadBackup({
      openJson: async () => ({ name: 'old-backup.json', content: JSON.stringify(backup) }),
      getCurrentTabCount: () => 3,
      hydrate,
    });

    expect(hydrate).not.toHaveBeenCalled();
    expect(res).toEqual({
      status: 'confirm',
      pending: { fileName: 'old-backup.json', library: backup },
      currentTabCount: 3,
    });

    const markup = renderToStaticMarkup(
      <LoadBackupConfirmDialog
        fileName="old-backup.json"
        currentTabCount={3}
        incomingTabCount={2}
        onCancel={() => {}}
        onConfirm={() => {}}
      />
    );
    expect(markup).toContain('Replace open tabs?');
    expect(markup).toContain('3 tabs');
    expect(markup).toContain('2 tabs');
    expect(markup).toContain('old-backup.json');
    expect(markup).toContain('Replace tabs');
  });

  it('handles single-tab pluralization in confirmation dialog', () => {
    const markup = renderToStaticMarkup(
      <LoadBackupConfirmDialog
        fileName="single.json"
        currentTabCount={1}
        incomingTabCount={1}
        onCancel={() => {}}
        onConfirm={() => {}}
      />
    );
    expect(markup).toContain('1 tab');
    expect(markup).not.toContain('1 tabs');
  });

  it('preserves open tabs on cancel, read error, and invalid backup JSON', async () => {
    const hydrate = vi.fn();

    expect(
      await runLoadBackup({
        openJson: async () => null,
        getCurrentTabCount: () => 2,
        hydrate,
      })
    ).toEqual({ status: 'canceled' });

    expect(
      await runLoadBackup({
        openJson: async () => {
          throw new Error('Backup file exceeds 25 MB limit.');
        },
        getCurrentTabCount: () => 2,
        hydrate,
      })
    ).toEqual({ status: 'error', message: 'Backup file exceeds 25 MB limit.' });

    const invalidJson = await runLoadBackup({
      openJson: async () => ({ name: 'bad.json', content: '{broken' }),
      getCurrentTabCount: () => 2,
      hydrate,
    });
    expect(invalidJson).toEqual({ status: 'error', message: 'Backup file is not valid JSON.' });

    const badSchema = await runLoadBackup({
      openJson: async () => ({
        name: 'wrong.json',
        content: JSON.stringify({ version: 99, lists: [], order: [], activeId: null }),
      }),
      getCurrentTabCount: () => 2,
      hydrate,
    });
    expect(badSchema.status).toBe('error');
    expect(hydrate).not.toHaveBeenCalled();
  });
});
