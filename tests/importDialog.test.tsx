import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ImportDialog,
  applyBulkOutlierAssignment,
  getMissingKeyNotices,
  groupOutliersByType,
  resolveBulkAssignmentValue,
} from '@/components/ImportDialog';
import { prepareImdbImport } from '@/lib/importCsv';

describe('ImportDialog outlier helpers & markup', () => {
  it('groups outliers by normalized type and tracks bulk vs mixed assignments', () => {
    const csv = [
      'Const,Title,Title Type,Genres',
      'tt1,Pod A,Podcast Series,Comedy',
      'tt2,Pod B,podcastSeries,News',
      'tt3,Clip A,Music Video,Music',
    ].join('\n');

    const prepared = prepareImdbImport(csv, 'Outliers.csv');
    const groups = groupOutliersByType(prepared.outliers);
    expect(groups.map((g) => [g.normalizedType, g.outliers.length])).toEqual([
      ['podcastseries', 2],
      ['musicvideo', 1],
    ]);

    expect(resolveBulkAssignmentValue(groups[0], {})).toBe('skip');

    const bulkAssigned = applyBulkOutlierAssignment({}, prepared.outliers, 'podcastseries', 'tv');
    expect(bulkAssigned).toEqual({ tt1: 'tv', tt2: 'tv' });
    expect(resolveBulkAssignmentValue(groups[0], bulkAssigned)).toBe('tv');

    const mixed = { ...bulkAssigned, tt2: 'movies' as const };
    expect(resolveBulkAssignmentValue(groups[0], mixed)).toBe('mixed');
  });

  it('renders ImportDialog cleanly', () => {
    const html = renderToStaticMarkup(
      <ImportDialog onClose={() => {}} onOpenSettings={() => {}} />
    );
    expect(html).toContain('Import IMDb CSV');
    expect(html).toContain('Load synthetic sample');
  });

  it('scopes missing-key notices to buckets present in preview', () => {
    const moviesOnly = [{ bucket: 'movies', items: { tt1: {} } }];
    const gamesOnly = [{ bucket: 'games', items: { tt2: {} } }];
    const mixed = [...moviesOnly, ...gamesOnly];

    expect(getMissingKeyNotices(moviesOnly, false, false)).toEqual({
      showTmdbNotice: true,
      showSgdbNotice: false,
    });
    expect(getMissingKeyNotices(gamesOnly, false, false)).toEqual({
      showTmdbNotice: false,
      showSgdbNotice: true,
    });
    expect(getMissingKeyNotices(mixed, true, false)).toEqual({
      showTmdbNotice: false,
      showSgdbNotice: true,
    });
    expect(getMissingKeyNotices(mixed, false, true)).toEqual({
      showTmdbNotice: true,
      showSgdbNotice: false,
    });
    expect(getMissingKeyNotices(mixed, true, true)).toEqual({
      showTmdbNotice: false,
      showSgdbNotice: false,
    });
  });
});
