export const LAYOUT_PREFS_KEY = 'tierlist.workspacePrefs.v1';

export const DEFAULT_INSPECTOR_WIDTH = 352;
export const MIN_INSPECTOR_WIDTH = 280;
export const MAX_INSPECTOR_WIDTH = 560;

export const DEFAULT_POSTER_SCALE = 1;
export const MIN_POSTER_SCALE = 0.75;
export const MAX_POSTER_SCALE = 3;
export const POSTER_SCALE_STEP = 0.05;

export const BASE_POSTER_WIDTH = 52;
export const BASE_POSTER_HEIGHT = 78;

export interface LayoutPrefs {
  inspectorWidth: number;
  posterScale: number;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function resolveDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getMaxInspectorWidth(workspaceWidth?: number): number {
  if (typeof workspaceWidth === 'number' && Number.isFinite(workspaceWidth) && workspaceWidth > 0) {
    return Math.max(MIN_INSPECTOR_WIDTH, Math.min(MAX_INSPECTOR_WIDTH, Math.floor(workspaceWidth * 0.5)));
  }
  return MAX_INSPECTOR_WIDTH;
}

export function clampInspectorWidth(width: unknown, workspaceWidth?: number): number {
  const maxWidth = getMaxInspectorWidth(workspaceWidth);
  if (typeof width !== 'number' || !Number.isFinite(width)) {
    return Math.max(MIN_INSPECTOR_WIDTH, Math.min(maxWidth, DEFAULT_INSPECTOR_WIDTH));
  }
  const rounded = Math.round(width);
  return Math.max(MIN_INSPECTOR_WIDTH, Math.min(maxWidth, rounded));
}

export function computeResizedInspectorWidth(
  startWidth: number,
  startX: number,
  currentX: number,
  workspaceWidth?: number
): number {
  const deltaX = currentX - startX;
  return clampInspectorWidth(startWidth - deltaX, workspaceWidth);
}

export function clampPosterScale(scale: unknown): number {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) {
    return DEFAULT_POSTER_SCALE;
  }
  const clamped = Math.max(MIN_POSTER_SCALE, Math.min(MAX_POSTER_SCALE, scale));
  return Math.round(clamped * 100) / 100;
}

export function stepPosterScale(current: number, delta: number): number {
  return clampPosterScale(current + delta);
}

export function loadLayoutPrefs(
  storage: StorageLike | null | undefined = resolveDefaultStorage(),
  workspaceWidth?: number
): LayoutPrefs {
  const fallback: LayoutPrefs = {
    inspectorWidth: clampInspectorWidth(DEFAULT_INSPECTOR_WIDTH, workspaceWidth),
    posterScale: DEFAULT_POSTER_SCALE,
  };
  if (!storage) return fallback;

  try {
    const raw = storage.getItem(LAYOUT_PREFS_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fallback;
    }
    const record = parsed as Record<string, unknown>;
    return {
      inspectorWidth: clampInspectorWidth(record.inspectorWidth, workspaceWidth),
      posterScale: clampPosterScale(record.posterScale),
    };
  } catch {
    return fallback;
  }
}

export function saveLayoutPrefs(
  prefs: LayoutPrefs,
  storage: StorageLike | null | undefined = resolveDefaultStorage()
): void {
  if (!storage) return;
  try {
    const normalized: LayoutPrefs = {
      inspectorWidth: clampInspectorWidth(prefs.inspectorWidth),
      posterScale: clampPosterScale(prefs.posterScale),
    };
    storage.setItem(LAYOUT_PREFS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or restricted-context errors
  }
}
