import { describe, expect, it } from 'vitest';
import { classifyTitle } from '@/lib/classify';

describe('classifyTitle', () => {
  it('routes animated series and animated movies to animations (Animation genre takes precedence)', () => {
    expect(classifyTitle('tvSeries', ['Animation', 'Action'])).toBe('animations');
    expect(classifyTitle('TV Series', ['Animation', 'Action'])).toBe('animations');
    expect(classifyTitle('tvMiniSeries', ['Comedy', 'animation'])).toBe('animations');
    expect(classifyTitle('TV Mini Series', ['Comedy', 'animation'])).toBe('animations');
    expect(classifyTitle('movie', ['Animation', 'Adventure'])).toBe('animations');
    expect(classifyTitle('Movie', ['Animation', 'Adventure'])).toBe('animations');
    expect(classifyTitle('short', ['Animation'])).toBe('animations');
  });

  it('routes live-action TV types (camelCase, spaced, and hyphenated) to tv', () => {
    expect(classifyTitle('tvSeries', ['Drama', 'Crime'])).toBe('tv');
    expect(classifyTitle('TV Series', ['Drama', 'Crime'])).toBe('tv');
    expect(classifyTitle('tvMiniSeries', ['Drama'])).toBe('tv');
    expect(classifyTitle('TV Mini Series', ['Drama'])).toBe('tv');
    expect(classifyTitle('TV Mini-Series', ['Drama'])).toBe('tv');
    expect(classifyTitle('tvEpisode', ['Comedy'])).toBe('tv');
    expect(classifyTitle('TV Episode', ['Comedy'])).toBe('tv');
    expect(classifyTitle('tvSpecial', ['Documentary'])).toBe('tv');
    expect(classifyTitle('TV Special', ['Documentary'])).toBe('tv');
  });

  it('routes movie-like types (camelCase and spaced) to movies', () => {
    expect(classifyTitle('movie', ['Sci-Fi', 'Thriller'])).toBe('movies');
    expect(classifyTitle('Movie', ['Sci-Fi', 'Thriller'])).toBe('movies');
    expect(classifyTitle('tvMovie', ['Drama'])).toBe('movies');
    expect(classifyTitle('TV Movie', ['Drama'])).toBe('movies');
    expect(classifyTitle('short', ['Horror'])).toBe('movies');
    expect(classifyTitle('tvShort', ['Comedy'])).toBe('movies');
    expect(classifyTitle('TV Short', ['Comedy'])).toBe('movies');
    expect(classifyTitle('video', ['Music'])).toBe('movies');
  });

  it('routes video games to games even when Animation genre is present', () => {
    expect(classifyTitle('videoGame', ['Action', 'RPG'])).toBe('games');
    expect(classifyTitle('Video Game', ['Action', 'Adventure'])).toBe('games');
    expect(classifyTitle('Video Game', ['Animation', 'Action'])).toBe('games');
  });

  it('returns null for unsupported outlier types even with Animation genre', () => {
    expect(classifyTitle('podcastSeries', ['News'])).toBeNull();
    expect(classifyTitle('Podcast Series', ['Animation', 'Comedy'])).toBeNull();
    expect(classifyTitle('Music Video', ['Animation', 'Music'])).toBeNull();
    expect(classifyTitle('', ['Drama'])).toBeNull();
  });
});
