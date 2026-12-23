import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INSPECTOR_WIDTH,
  DEFAULT_POSTER_SCALE,
  LAYOUT_PREFS_KEY,
  MAX_INSPECTOR_WIDTH,
  MAX_POSTER_SCALE,
  MIN_INSPECTOR_WIDTH,
  MIN_POSTER_SCALE,
  POSTER_SCALE_STEP,
  clampInspectorWidth,
  clampPosterScale,
  getMaxInspectorWidth,
  loadLayoutPrefs,
  saveLayoutPrefs,
  stepPosterScale,
  type StorageLike,
} from '@/lib/layoutPrefs';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>;
} {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('layoutPrefs', () => {
  it('returns defaults when storage is missing or empty', () => {
    expect(loadLayoutPrefs(null)).toEqual({
      inspectorWidth: DEFAULT_INSPECTOR_WIDTH,
      posterScale: DEFAULT_POSTER_SCALE,
    });

    const storage = createMemoryStorage();
    expect(loadLayoutPrefs(storage)).toEqual({
      inspectorWidth: DEFAULT_INSPECTOR_WIDTH,
      posterScale: DEFAULT_POSTER_SCALE,
    });
  });

  it('handles corrupt JSON or wrong types gracefully', () => {
    const corrupt = createMemoryStorage({ [LAYOUT_PREFS_KEY]: '{not-valid-json' });
    expect(loadLayoutPrefs(corrupt)).toEqual({
      inspectorWidth: DEFAULT_INSPECTOR_WIDTH,
      posterScale: DEFAULT_POSTER_SCALE,
    });

    const wrongShape = createMemoryStorage({
      [LAYOUT_PREFS_KEY]: JSON.stringify({ inspectorWidth: 'wide', posterScale: null }),
    });
    expect(loadLayoutPrefs(wrongShape)).toEqual({
      inspectorWidth: DEFAULT_INSPECTOR_WIDTH,
      posterScale: DEFAULT_POSTER_SCALE,
    });
  });

  it('clamps inspectorWidth to non-collapsible min and viewport-aware max', () => {
    expect(clampInspectorWidth(0)).toBe(MIN_INSPECTOR_WIDTH);
    expect(clampInspectorWidth(9999)).toBe(MAX_INSPECTOR_WIDTH);
    expect(clampInspectorWidth(NaN)).toBe(DEFAULT_INSPECTOR_WIDTH);

    // At 1024px min window width, 50% is 512px (< 560px)
    expect(getMaxInspectorWidth(1024)).toBe(512);
    expect(clampInspectorWidth(550, 1024)).toBe(512);
    expect(clampInspectorWidth(420, 1024)).toBe(420);

    // On wider viewports, capped at MAX_INSPECTOR_WIDTH (560px)
    expect(getMaxInspectorWidth(1440)).toBe(MAX_INSPECTOR_WIDTH);
    expect(clampInspectorWidth(700, 1440)).toBe(MAX_INSPECTOR_WIDTH);
  });

  it('clamps and rounds posterScale cleanly', () => {
    expect(clampPosterScale(0.2)).toBe(MIN_POSTER_SCALE);
    expect(clampPosterScale(3)).toBe(MAX_POSTER_SCALE);
    expect(clampPosterScale(3.5)).toBe(MAX_POSTER_SCALE);
    expect(clampPosterScale(Infinity)).toBe(DEFAULT_POSTER_SCALE);
    expect(stepPosterScale(1, POSTER_SCALE_STEP)).toBe(1.05);
    expect(stepPosterScale(1.05, POSTER_SCALE_STEP)).toBe(1.1);
    expect(stepPosterScale(MIN_POSTER_SCALE, -POSTER_SCALE_STEP)).toBe(MIN_POSTER_SCALE);
    expect(stepPosterScale(MAX_POSTER_SCALE, POSTER_SCALE_STEP)).toBe(MAX_POSTER_SCALE);
  });

  it('persists clamped preferences to storage and restores them', () => {
    const storage = createMemoryStorage();
    saveLayoutPrefs({ inspectorWidth: 444.6, posterScale: 1.35 }, storage);

    expect(loadLayoutPrefs(storage, 1440)).toEqual({
      inspectorWidth: 445,
      posterScale: 1.35,
    });

    // Re-clamps restored width if viewport shrinks later
    expect(loadLayoutPrefs(createMemoryStorage({
      [LAYOUT_PREFS_KEY]: JSON.stringify({ inspectorWidth: 550, posterScale: 1.5 }),
    }), 1024)).toEqual({
      inspectorWidth: 512,
      posterScale: 1.5,
    });
  });
});
