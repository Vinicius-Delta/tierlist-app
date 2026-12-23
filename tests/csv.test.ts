import { describe, expect, it } from 'vitest';
import { parseCsvRecords, parseImdbCsv } from '@/lib/csv';

describe('csv parser', () => {
  it('handles quoted commas, escaped quotes, BOM, and CRLF line endings', () => {
    const csv =
      '\uFEFFConst,Title,Title Type,Genres,Year,IMDb Rating,Runtime (mins),Directors,Description\r\n' +
      'tt0000001,"Hello, ""World""",movie,"Drama, Sci-Fi",2020,8.1,125,"Jane Doe, John Smith","Line one,\r\nline two"\r\n' +
      'tt0000002,Plain Title,tvSeries,Comedy,2021,7.5,30,,\r\n';

    const records = parseCsvRecords(csv);
    expect(records).toHaveLength(3);

    const parsed = parseImdbCsv(csv);
    expect(parsed.totalDataRows).toBe(2);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual({
      imdbId: 'tt0000001',
      title: 'Hello, "World"',
      titleType: 'movie',
      genres: ['Drama', 'Sci-Fi'],
      year: 2020,
      rating: 8.1,
      runtime: 125,
      directors: 'Jane Doe, John Smith',
      overview: 'Line one,\r\nline two',
    });
    expect(parsed.rows[1].overview).toBeUndefined();
    expect(parsed.rows[1].directors).toBeUndefined();
  });

  it('supports case-insensitive header variants and missing optional columns', () => {
    const csv = [
      'const,Original Title,title type,GENRES,Extra Col',
      'tt1234567,Fallback Title,movie,"Action, Thriller",ignored',
      ',Missing ID,movie,Drama,ignored',
    ].join('\n');

    const parsed = parseImdbCsv(csv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.skippedMalformed).toBe(1);
    expect(parsed.rows[0]).toEqual({
      imdbId: 'tt1234567',
      title: 'Fallback Title',
      titleType: 'movie',
      genres: ['Action', 'Thriller'],
      year: undefined,
      rating: undefined,
      runtime: undefined,
      directors: undefined,
      overview: undefined,
    });
  });
});
