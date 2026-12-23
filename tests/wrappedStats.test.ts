import { describe, expect, it } from 'vitest';
import { createDefaultTiers } from '@/lib/palettes';
import { computeWrappedStats } from '@/lib/wrappedStats';
import type { Item, TierList } from '@/types';

function makeItem(id: string, rating: number | undefined, genres: string[], year?: number): Item {
  return {
    imdbId: id,
    title: `Title ${id}`,
    titleType: 'movie',
    genres,
    rating,
    year,
    posterState: 'missing',
  };
}

function makeList(count: number, withMetadata = true): TierList {
  const tiers = createDefaultTiers('t');
  const items: Record<string, Item> = {};

  for (let i = 0; i < count; i += 1) {
    const id = `tt${i}`;
    // Put most high-rated Sci-Fi in S/A, and put one 8.9 rated movie in F for hot take
    const isHotTake = i === count - 1;
    const tierIdx = isHotTake ? 5 : i < 2 ? 0 : i < 5 ? 1 : 2;
    const rating = withMetadata ? (isHotTake ? 8.9 : 8.5 - tierIdx * 0.4) : undefined;
    const genres = withMetadata ? (i % 2 === 0 ? ['Sci-Fi', 'Drama'] : ['Sci-Fi', 'Thriller']) : [];
    const year = withMetadata ? (i < 4 ? 2022 : 2019) : undefined;

    items[id] = makeItem(id, rating, genres, year);
    tiers[tierIdx].itemIds.push(id);
  }

  return {
    id: 'l1',
    name: 'Test · Movies',
    bucket: 'movies',
    items,
    tiers,
    pool: [],
    updatedAt: Date.now(),
  };
}

describe('computeWrappedStats', () => {
  it('skips hot take and taste cards when under 8 ranked titles', () => {
    const stats = computeWrappedStats(makeList(6, true));
    expect(stats.rankedCount).toBe(6);
    expect(stats.topTierCount).toBe(2);
    expect(stats.hotTake).toBeNull();
    expect(stats.taste).toBeNull();
  });

  it('skips hot take and taste cards when metadata is missing', () => {
    const stats = computeWrappedStats(makeList(10, false));
    expect(stats.rankedCount).toBe(10);
    expect(stats.topTierAvgRating).toBeNull();
    expect(stats.hotTake).toBeNull();
    expect(stats.taste).toBeNull();
  });

  it('detects hot take, top genres, hit rate, and most-ranked year when >= 8 items have metadata', () => {
    const stats = computeWrappedStats(makeList(10, true));
    expect(stats.topTierCount).toBe(2);
    expect(stats.topTierAvgRating).toBe(8.5);
    expect(stats.hotTake).not.toBeNull();
    expect(stats.hotTake?.item.imdbId).toBe('tt9');
    expect(stats.hotTake?.direction).toBe('below');
    expect(stats.taste).not.toBeNull();
    expect(stats.taste?.topGenre).toBe('Sci-Fi');
    expect(stats.taste?.topGenreCount).toBe(10);
    expect(stats.taste?.topGenreTopTiersCount).toBe(5);
    expect(stats.taste?.mostRankedYear).toBe(2019);
  });
});
