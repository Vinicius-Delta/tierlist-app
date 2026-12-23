import { BUCKET_LABELS } from './classify';
import type { Item, TierList } from '@/types';

export interface HotTakeInsight {
  item: Item;
  tierLabel: string;
  tierIndex: number;
  direction: 'below' | 'above';
  tierDelta: number;
  headline: string;
  subcopy: string;
}

export interface GenreCount {
  genre: string;
  count: number;
}

export interface TasteInsight {
  topGenres: GenreCount[];
  topGenre: string;
  topGenreCount: number;
  topGenreTopTiersCount: number;
  topTiersDescription: string;
  mostRankedYear: number | null;
  headline: string;
}

export interface WrappedStats {
  listName: string;
  bucketLabel: string;
  rankedCount: number;
  totalCount: number;
  topTierLabel: string;
  topTierCount: number;
  topTierItems: Item[];
  topTierAvgRating: number | null;
  hotTake: HotTakeInsight | null;
  taste: TasteInsight | null;
}

function tierGapWord(delta: number): string {
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];
  const n = Math.max(1, Math.round(delta));
  const word = words[n] ?? String(n);
  const cap = word.charAt(0).toUpperCase() + word.slice(1);
  return `${cap} ${n === 1 ? 'tier' : 'tiers'}`;
}

/**
 * Computes Wrapped story insights purely from the active TierList.
 * Stats cards (hot take & taste) require >= 8 ranked titles plus relevant metadata.
 */
export function computeWrappedStats(list: TierList): WrappedStats {
  const rankedPairs: Array<{ item: Item; tierIndex: number; tierLabel: string }> = [];

  list.tiers.forEach((tier, tierIndex) => {
    for (const id of tier.itemIds) {
      const item = list.items[id];
      if (item) {
        rankedPairs.push({ item, tierIndex, tierLabel: tier.label });
      }
    }
  });

  const rankedCount = rankedPairs.length;
  const totalCount = Object.keys(list.items).length;

  const firstTier = list.tiers[0];
  const topTierItems = firstTier
    ? firstTier.itemIds.map((id) => list.items[id]).filter((x): x is Item => Boolean(x))
    : [];

  const ratedTopItems = topTierItems.filter((item) => typeof item.rating === 'number');
  const topTierAvgRating =
    ratedTopItems.length > 0
      ? Math.round(
          (ratedTopItems.reduce((sum, item) => sum + (item.rating ?? 0), 0) / ratedTopItems.length) *
            10
        ) / 10
      : null;

  // Hot take: requires >= 8 ranked items, >= 2 tiers, and at least 1 rated item
  let hotTake: HotTakeInsight | null = null;
  if (rankedCount >= 8 && list.tiers.length >= 2) {
    const rated = rankedPairs.filter((p) => typeof p.item.rating === 'number');
    if (rated.length >= 3) {
      const maxTierIdx = list.tiers.length - 1;
      let bestScore = -1;
      let best: {
        item: Item;
        tierLabel: string;
        tierIndex: number;
        diff: number;
      } | null = null;

      for (const entry of rated) {
        const rating = entry.item.rating ?? 0;
        // Map IMDb rating 9.0 -> tier 0, 5.0 -> maxTierIdx
        const norm = Math.max(0, Math.min(1, (8.6 - rating) / 3.6));
        const expectedTier = norm * maxTierIdx;
        const diff = entry.tierIndex - expectedTier;
        const absDiff = Math.abs(diff);

        if (absDiff > bestScore) {
          bestScore = absDiff;
          best = {
            item: entry.item,
            tierLabel: entry.tierLabel,
            tierIndex: entry.tierIndex,
            diff,
          };
        }
      }

      if (best && bestScore >= 0.9) {
        const tierDelta = Math.max(1, Math.round(Math.abs(best.diff)));
        const direction = best.diff > 0 ? 'below' : 'above';
        const isShortLabel = best.tierLabel.length <= 2;
        const anLetters = new Set(['A', 'E', 'F', 'H', 'I', 'L', 'M', 'N', 'O', 'R', 'S', 'X']);
        const firstChar = best.tierLabel.trim().charAt(0).toUpperCase();
        const article =
          best.tierLabel.length === 1 && anLetters.has(firstChar)
            ? 'an'
            : /^[AEIOU]/i.test(best.tierLabel.trim())
              ? 'an'
              : 'a';
        const headline = isShortLabel
          ? `${best.item.title} is ${article} ${best.tierLabel}.`
          : `${best.item.title} in ${best.tierLabel}.`;
        const subcopy =
          direction === 'below'
            ? `${tierGapWord(tierDelta)} below the crowd. You are not afraid of being wrong.`
            : `${tierGapWord(tierDelta)} above the crowd. You see what others missed.`;

        hotTake = {
          item: best.item,
          tierLabel: best.tierLabel,
          tierIndex: best.tierIndex,
          direction,
          tierDelta,
          headline,
          subcopy,
        };
      }
    }
  }

  // Taste stats: requires >= 8 ranked items and genres present
  let taste: TasteInsight | null = null;
  if (rankedCount >= 8) {
    const genreMap = new Map<string, { total: number; topTiers: number }>();
    const yearMap = new Map<number, number>();
    const topTierCutoff = list.tiers.length >= 2 ? 1 : 0;

    for (const { item, tierIndex } of rankedPairs) {
      for (const genre of item.genres) {
        const clean = genre.trim();
        if (!clean) continue;
        const cur = genreMap.get(clean) ?? { total: 0, topTiers: 0 };
        cur.total += 1;
        if (tierIndex <= topTierCutoff) {
          cur.topTiers += 1;
        }
        genreMap.set(clean, cur);
      }

      if (typeof item.year === 'number' && item.year > 1800) {
        yearMap.set(item.year, (yearMap.get(item.year) ?? 0) + 1);
      }
    }

    if (genreMap.size > 0) {
      const sortedGenres = [...genreMap.entries()]
        .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
        .slice(0, 4);

      const [topGenre, topGenreCounts] = sortedGenres[0];

      let mostRankedYear: number | null = null;
      let mostYearCount = 0;
      for (const [year, count] of yearMap.entries()) {
        if (count > mostYearCount || (count === mostYearCount && year > (mostRankedYear ?? 0))) {
          mostRankedYear = year;
          mostYearCount = count;
        }
      }

      const topTiersDescription =
        list.tiers.length >= 2
          ? `${list.tiers[0].label} or ${list.tiers[1].label}`
          : list.tiers[0]?.label ?? 'Top';

      taste = {
        topGenres: sortedGenres.map(([genre, c]) => ({ genre, count: c.total })),
        topGenre,
        topGenreCount: topGenreCounts.total,
        topGenreTopTiersCount: topGenreCounts.topTiers,
        topTiersDescription,
        mostRankedYear,
        headline: `${topGenre}\nperson.`,
      };
    }
  }

  return {
    listName: list.name,
    bucketLabel: BUCKET_LABELS[list.bucket],
    rankedCount,
    totalCount,
    topTierLabel: firstTier?.label ?? 'S',
    topTierCount: topTierItems.length,
    topTierItems,
    topTierAvgRating,
    hotTake,
    taste,
  };
}
