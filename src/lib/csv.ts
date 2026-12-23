export interface ParsedCsvRow {
  imdbId: string;
  title: string;
  year?: number;
  titleType: string;
  genres: string[];
  rating?: number;
  runtime?: number;
  directors?: string;
  overview?: string;
}

export interface CsvParseResult {
  rows: ParsedCsvRow[];
  totalDataRows: number;
  skippedMalformed: number;
}

/**
 * Parses RFC-4180 CSV text into raw string rows, supporting quoted commas,
 * doubled-quote escapes (""), multiline quoted values, BOM, and CRLF/LF.
 */
export function parseCsvRecords(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }

  // Drop trailing blank lines (e.g. final newline creating a single empty string row)
  return records.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

function parseOptionalInt(val: string | undefined): number | undefined {
  if (!val) return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const n = Number.parseInt(trimmed, 10);
  return Number.isFinite(n) ? n : undefined;
}

function parseOptionalFloat(val: string | undefined): number | undefined {
  if (!val) return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const n = Number.parseFloat(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Parses an IMDb CSV export (watchlist, custom list, or ratings export)
 * by case-insensitive header name.
 */
export function parseImdbCsv(csvText: string): CsvParseResult {
  const records = parseCsvRecords(csvText);
  if (records.length === 0) {
    return { rows: [], totalDataRows: 0, skippedMalformed: 0 };
  }

  const headers = records[0].map((h) => h.trim().toLowerCase());
  const colIndex = new Map<string, number>();
  headers.forEach((h, idx) => {
    if (h && !colIndex.has(h)) {
      colIndex.set(h, idx);
    }
  });

  const get = (record: string[], ...names: string[]): string => {
    for (const name of names) {
      const idx = colIndex.get(name);
      if (idx !== undefined && idx < record.length) {
        const val = record[idx]?.trim() ?? '';
        if (val !== '') return val;
      }
    }
    return '';
  };

  const rows: ParsedCsvRow[] = [];
  let skippedMalformed = 0;
  const dataRecords = records.slice(1);

  for (const record of dataRecords) {
    const imdbId = get(record, 'const', 'imdb id', 'imdbid');
    const title = get(record, 'title', 'original title');
    if (!imdbId || !title) {
      skippedMalformed += 1;
      continue;
    }

    const titleType = get(record, 'title type', 'titletype', 'type');
    const genresRaw = get(record, 'genres', 'genre');
    const genres = genresRaw
      ? genresRaw
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean)
      : [];

    const directors = get(record, 'directors', 'director') || undefined;
    const overview = get(record, 'description', 'overview', 'plot') || undefined;

    rows.push({
      imdbId,
      title,
      year: parseOptionalInt(get(record, 'year')),
      titleType,
      genres,
      rating: parseOptionalFloat(get(record, 'imdb rating', 'imdbrating', 'rating')),
      runtime: parseOptionalInt(get(record, 'runtime (mins)', 'runtime', 'runtime mins')),
      directors,
      overview,
    });
  }

  return {
    rows,
    totalDataRows: dataRecords.length,
    skippedMalformed,
  };
}
