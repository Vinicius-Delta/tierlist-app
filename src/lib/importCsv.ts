import { BUCKET_LABELS, classifyTitle, normalizeTitleType } from './classify';
import { parseImdbCsv } from './csv';
import { createDefaultTiers } from './palettes';
import type { Bucket, ImportSummary, Item, TierList } from '@/types';

export const ORDERED_BUCKETS: readonly Bucket[] = ['movies', 'animations', 'tv', 'games'];

export type OutlierAssignment = Bucket | 'skip';

export interface OutlierEntry {
  imdbId: string;
  title: string;
  year?: number;
  titleType: string;
  normalizedType: string;
  genres: string[];
  reason: string;
}

interface PreparedRowEntry {
  item: Item;
  autoBucket: Bucket | null;
  outlier?: OutlierEntry;
}

export interface PreparedImport {
  sourceName: string;
  totalRows: number;
  duplicatesSkipped: number;
  entries: PreparedRowEntry[];
  outliers: OutlierEntry[];
}

export interface ImportResult {
  lists: TierList[];
  summary: ImportSummary;
}

function stripCsvExtension(filename: string): string {
  const cleaned = filename.trim().replace(/\.csv$/i, '');
  return cleaned || 'IMDb Import';
}

function makeListId(bucket: Bucket): string {
  return `list-${bucket}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Parses an IMDb CSV export, deduplicates by imdbId, and classifies known types
 * while staging unrecognized outlier rows for interactive assignment.
 */
export function prepareImdbImport(csvText: string, sourceFilename: string): PreparedImport {
  const baseName = stripCsvExtension(sourceFilename);
  const { rows, totalDataRows } = parseImdbCsv(csvText);

  const seenIds = new Set<string>();
  let duplicatesSkipped = 0;
  const entries: PreparedRowEntry[] = [];
  const outliers: OutlierEntry[] = [];

  for (const row of rows) {
    if (seenIds.has(row.imdbId)) {
      duplicatesSkipped += 1;
      continue;
    }
    seenIds.add(row.imdbId);

    const item: Item = {
      imdbId: row.imdbId,
      title: row.title,
      year: row.year,
      titleType: row.titleType,
      genres: row.genres,
      rating: row.rating,
      runtime: row.runtime,
      directors: row.directors,
      overview: row.overview,
      posterState: 'pending',
    };

    const autoBucket = classifyTitle(row.titleType, row.genres);
    if (autoBucket) {
      entries.push({ item, autoBucket });
      continue;
    }

    const displayType = row.titleType || 'unknown';
    const outlier: OutlierEntry = {
      imdbId: row.imdbId,
      title: row.title,
      year: row.year,
      titleType: displayType,
      normalizedType: normalizeTitleType(row.titleType) || 'unknown',
      genres: row.genres,
      reason: `Unsupported title type "${displayType}"`,
    };
    entries.push({ item, autoBucket: null, outlier });
    outliers.push(outlier);
  }

  return {
    sourceName: baseName,
    totalRows: totalDataRows,
    duplicatesSkipped,
    entries,
    outliers,
  };
}

/**
 * Applies user outlier assignments (defaulting unassigned outliers to 'skip')
 * and creates a TierList per non-empty media bucket.
 */
export function finalizeImdbImport(
  prepared: PreparedImport,
  outlierAssignments: Record<string, OutlierAssignment> = {}
): ImportResult {
  const bucketItems: Record<Bucket, Record<string, Item>> = {
    movies: {},
    animations: {},
    tv: {},
    games: {},
  };
  const bucketPool: Record<Bucket, string[]> = {
    movies: [],
    animations: [],
    tv: [],
    games: [],
  };
  const skipped: ImportSummary['skipped'] = [];

  for (const entry of prepared.entries) {
    let targetBucket = entry.autoBucket;

    if (!targetBucket && entry.outlier) {
      const assigned = outlierAssignments[entry.item.imdbId] ?? 'skip';
      if (assigned === 'skip') {
        skipped.push({
          imdbId: entry.outlier.imdbId,
          title: entry.outlier.title,
          titleType: entry.outlier.titleType,
          reason: entry.outlier.reason,
        });
        continue;
      }
      targetBucket = assigned;
    }

    if (!targetBucket) continue;
    bucketItems[targetBucket][entry.item.imdbId] = entry.item;
    bucketPool[targetBucket].push(entry.item.imdbId);
  }

  const now = Date.now();
  const lists: TierList[] = [];

  for (const bucket of ORDERED_BUCKETS) {
    const pool = bucketPool[bucket];
    if (pool.length === 0) continue;

    lists.push({
      id: makeListId(bucket),
      name: `${prepared.sourceName} · ${BUCKET_LABELS[bucket]}`,
      bucket,
      paletteId: 'editorial-pop',
      items: bucketItems[bucket],
      tiers: createDefaultTiers(bucket),
      pool,
      updatedAt: now,
    });
  }

  const summary: ImportSummary = {
    sourceName: prepared.sourceName,
    totalRows: prepared.totalRows,
    duplicatesSkipped: prepared.duplicatesSkipped,
    counts: {
      movies: bucketPool.movies.length,
      animations: bucketPool.animations.length,
      tv: bucketPool.tv.length,
      games: bucketPool.games.length,
    },
    skipped,
  };

  return { lists, summary };
}

/**
 * Parses an IMDb CSV export, deduplicates by imdbId, classifies into
 * Movies / Animations / TV Shows / Video Games, skipping unrecognized types by default.
 */
export function importImdbCsv(csvText: string, sourceFilename: string): ImportResult {
  return finalizeImdbImport(prepareImdbImport(csvText, sourceFilename));
}
