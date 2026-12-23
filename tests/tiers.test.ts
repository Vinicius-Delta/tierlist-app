import { beforeEach, describe, expect, it } from 'vitest';
import { importImdbCsv } from '@/lib/importCsv';
import { MAX_TIERS, useLibraryStore } from '@/store/library';

const SAMPLE = [
  'Const,Title,Title Type,Genres',
  'tt1,One,movie,Drama',
  'tt2,Two,movie,Drama',
  'tt3,Three,movie,Drama',
].join('\n');

describe('tier editing actions', () => {
  let listId = '';

  beforeEach(() => {
    const { lists } = importImdbCsv(SAMPLE, 'Test.csv');
    listId = lists[0].id;
    useLibraryStore.setState({
      lists,
      order: [listId],
      activeId: listId,
      selectedItemId: 'tt1',
      hydrated: true,
      saveStatus: 'saved',
    });
  });

  const getList = () => useLibraryStore.getState().lists.find((l) => l.id === listId)!;

  it('renames label and subtitle with trimming, length caps, and empty label revert', () => {
    const store = useLibraryStore.getState();
    const tierId = getList().tiers[0].id;

    store.renameTier(
      listId,
      tierId,
      '  12345678901234567890  ',
      '  Subtitle that is definitely way over thirty-two chars  '
    );
    expect(getList().tiers[0].label).toBe('1234567890123456');
    expect(getList().tiers[0].subtitle).toHaveLength(32);

    // Empty label reverts to previous
    store.renameTier(listId, tierId, '   ', '   ');
    expect(getList().tiers[0].label).toBe('1234567890123456');
    expect(getList().tiers[0].subtitle).toBeUndefined();
  });

  it('adds tiers at start/middle/end and enforces max 12 tiers', () => {
    const store = useLibraryStore.getState();
    store.addTier(listId, 0, 'SS', 'All-time', '#ff0000');
    expect(getList().tiers[0].label).toBe('SS');

    store.addTier(listId, 3, 'MID', 'In between');
    expect(getList().tiers[3].label).toBe('MID');

    for (let i = 0; i < 10; i += 1) {
      store.addTier(listId, getList().tiers.length, `X${i}`);
    }
    expect(getList().tiers).toHaveLength(MAX_TIERS);
  });

  it('removes tier, moves its items to front of pool in order, and refuses removing last tier', () => {
    const store = useLibraryStore.getState();
    const sId = getList().tiers[0].id;
    store.moveItem(listId, 'tt1', sId);
    store.moveItem(listId, 'tt2', sId);
    expect(getList().pool).toEqual(['tt3']);

    store.removeTier(listId, sId);
    expect(getList().tiers).toHaveLength(5);
    expect(getList().pool).toEqual(['tt1', 'tt2', 'tt3']);

    // Remove down to 1 tier
    while (getList().tiers.length > 1) {
      store.removeTier(listId, getList().tiers[0].id);
    }
    expect(getList().tiers).toHaveLength(1);
    store.removeTier(listId, getList().tiers[0].id);
    expect(getList().tiers).toHaveLength(1);
  });

  it('reorders tiers, applies palette across N tiers, and resets to S-F defaults', () => {
    const store = useLibraryStore.getState();
    store.reorderTiers(listId, 0, 2);
    expect(getList().tiers[2].label).toBe('S');

    store.addTier(listId, 6, 'G');
    store.applyPalette(listId, 'verdict');
    expect(getList().paletteId).toBe('verdict');
    expect(getList().tiers[0].color).toBe('#0d8a55');
    expect(getList().tiers[6].color).toBe('#18181b');

    const extraTierId = getList().tiers[6].id;
    store.moveItem(listId, 'tt3', extraTierId);
    store.resetTiers(listId);
    expect(getList().tiers.map((t) => t.label)).toEqual(['S', 'A', 'B', 'C', 'D', 'F']);
    expect(getList().paletteId).toBe('editorial-pop');
    expect(getList().pool).toContain('tt3');
  });
});
