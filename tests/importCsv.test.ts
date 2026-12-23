import { describe, expect, it } from 'vitest';
import {
  finalizeImdbImport,
  importImdbCsv,
  prepareImdbImport,
  type OutlierAssignment,
} from '@/lib/importCsv';

describe('importImdbCsv', () => {
  it('splits a CSV with spaced IMDb types, video games, duplicates, and outliers into expected buckets', () => {
    const rows: string[] = [
      'Const,Title,Title Type,Genres,Year,IMDb Rating,Runtime (mins),Directors',
    ];

    // 9 movies + 1 TV Movie -> 10 movies
    for (let i = 1; i <= 9; i += 1) {
      rows.push(`tt10000${i},Movie ${i},Movie,"Drama, Thriller",2020,7.5,120,Dir ${i}`);
    }
    rows.push('tt100010,Tour de Pharmacy,TV Movie,"Comedy, Sport",2017,7.1,41,Jake Szymanski');

    // 5 animated (3 movies, 2 TV Series)
    for (let i = 1; i <= 3; i += 1) {
      rows.push(`tt20000${i},Anim Film ${i},Movie,"Animation, Family",2021,8.0,95,Anim ${i}`);
    }
    for (let i = 4; i <= 5; i += 1) {
      rows.push(`tt20000${i},Anim Show ${i},TV Series,"Animation, Sci-Fi",2022,8.4,24,Anim ${i}`);
    }

    // 6 TV shows using spaced IMDb labels
    for (let i = 1; i <= 6; i += 1) {
      const type = i % 2 === 0 ? 'TV Mini Series' : 'TV Series';
      rows.push(`tt30000${i},Show ${i},${type},"Mystery, Crime",2019,8.1,50,TV ${i}`);
    }

    // 2 Video Games (including one with Animation genre)
    rows.push('tt400001,Game One,Video Game,"Action, RPG",2023,9.0,,Studio A');
    rows.push('tt400002,Game Two,videoGame,"Animation, Adventure",2024,8.6,,Studio B');

    // 2 duplicates
    rows.push('tt100001,Movie 1 Duplicate,movie,"Drama, Thriller",2020,7.5,120,Dir 1');
    rows.push('tt300002,Show 2 Duplicate,tvMiniSeries,"Mystery, Crime",2019,8.1,50,TV 2');

    // 2 outliers (including animated outlier)
    rows.push('tt500001,Podcast One,Podcast Series,Comedy,2024,7.2,45,Host B');
    rows.push('tt500002,Music Vid One,Music Video,"Animation, Music",2024,7.9,4,Dir M');

    const { lists, summary } = importImdbCsv(rows.join('\n'), 'Weekend Watchlist.csv');

    expect(summary.totalRows).toBe(27);
    expect(summary.duplicatesSkipped).toBe(2);
    expect(summary.counts).toEqual({
      movies: 10,
      animations: 5,
      tv: 6,
      games: 2,
    });
    expect(summary.skipped).toHaveLength(2);
    expect(summary.skipped.map((s) => s.imdbId)).toEqual(['tt500001', 'tt500002']);

    expect(lists.map((l) => l.name)).toEqual([
      'Weekend Watchlist · Movies',
      'Weekend Watchlist · Animations',
      'Weekend Watchlist · TV Shows',
      'Weekend Watchlist · Video Games',
    ]);
    expect(lists[0].items.tt100010.titleType).toBe('TV Movie');
    expect(lists[0].pool).toHaveLength(10);
    expect(lists[1].pool).toHaveLength(5);
    expect(lists[2].pool).toHaveLength(6);
    expect(lists[3].pool).toHaveLength(2);
  });

  it('omits empty buckets when creating tabs', () => {
    const csv = ['Const,Title,Title Type,Genres', 'tt1,Only Movie,movie,Drama'].join('\n');

    const { lists, summary } = importImdbCsv(csv, 'Solo.csv');
    expect(summary.counts).toEqual({ movies: 1, animations: 0, tv: 0, games: 0 });
    expect(lists).toHaveLength(1);
    expect(lists[0].bucket).toBe('movies');
  });

  it('stages outliers in prepareImdbImport and applies individual and bulk assignments in finalizeImdbImport', () => {
    const csv = [
      'Const,Title,Title Type,Genres',
      'tt1,The Wire,TV Series,"Crime, Drama"',
      'tt2,Pod A,Podcast Series,Comedy',
      'tt3,Pod B,Podcast Series,News',
      'tt4,Clip A,Music Video,"Animation, Music"',
    ].join('\n');

    const prepared = prepareImdbImport(csv, 'Mixed.csv');
    expect(prepared.outliers.map((o) => [o.imdbId, o.normalizedType])).toEqual([
      ['tt2', 'podcastseries'],
      ['tt3', 'podcastseries'],
      ['tt4', 'musicvideo'],
    ]);

    // Default skips all outliers
    const defaultResult = finalizeImdbImport(prepared);
    expect(defaultResult.summary.counts).toEqual({ movies: 0, animations: 0, tv: 1, games: 0 });
    expect(defaultResult.summary.skipped).toHaveLength(3);

    // Assign Podcast Series in bulk to 'tv', and Clip A individually to 'animations'
    const assignments: Record<string, OutlierAssignment> = {};
    for (const outlier of prepared.outliers) {
      if (outlier.normalizedType === 'podcastseries') {
        assignments[outlier.imdbId] = 'tv';
      }
    }
    assignments.tt4 = 'animations';

    const assignedResult = finalizeImdbImport(prepared, assignments);
    expect(assignedResult.summary.counts).toEqual({ movies: 0, animations: 1, tv: 3, games: 0 });
    expect(assignedResult.summary.skipped).toHaveLength(0);
    expect(assignedResult.lists.map((l) => l.bucket)).toEqual(['animations', 'tv']);
    expect(assignedResult.lists[1].pool).toEqual(['tt1', 'tt2', 'tt3']);
  });
});
