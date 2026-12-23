import { useCallback, useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy } from '@dnd-kit/sortable';
import {
  DEFAULT_POSTER_SCALE,
  MAX_POSTER_SCALE,
  MIN_POSTER_SCALE,
  POSTER_SCALE_STEP,
  stepPosterScale,
} from '@/lib/layoutPrefs';
import type { Item } from '@/types';
import { SortablePoster } from './Poster';

export interface PoolWheelTarget {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

export type PoolWheelEventLike = Pick<
  WheelEvent,
  'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'preventDefault'
>;

export function normalizeWheelDelta(delta: number, deltaMode: number, pageWidth: number): number {
  if (deltaMode === 1) return delta * 16;
  if (deltaMode === 2) return delta * Math.max(1, pageWidth);
  return delta;
}

/**
 * Translates vertical mouse-wheel movement over the pool panel into horizontal scrolling
 * on the pool strip when it overflows, preserving Ctrl+wheel zoom and native deltaX gestures.
 */
export function applyPoolPanelWheel(e: PoolWheelEventLike, strip: PoolWheelTarget): boolean {
  if (e.ctrlKey) return false;
  if (strip.scrollWidth <= strip.clientWidth) return false;

  const dx = normalizeWheelDelta(e.deltaX, e.deltaMode, strip.clientWidth);
  const dy = normalizeWheelDelta(e.deltaY, e.deltaMode, strip.clientWidth);

  if (Math.abs(dy) > Math.abs(dx) && dy !== 0) {
    strip.scrollLeft += dy;
    e.preventDefault();
    return true;
  }

  return false;
}

interface PoolProps {
  poolIds: string[];
  itemsMap: Record<string, Item>;
  selectedItemId: string | null;
  onSelectItem: (id: string) => void;
  posterScale?: number;
  onPosterScaleChange?: (scale: number | ((prev: number) => number)) => void;
  trashCount?: number;
  onOpenTrash?: () => void;
  onAddTitle?: () => void;
}

export function Pool({
  poolIds,
  itemsMap,
  selectedItemId,
  onSelectItem,
  posterScale = DEFAULT_POSTER_SCALE,
  onPosterScaleChange,
  trashCount = 0,
  onOpenTrash,
  onAddTitle,
}: PoolProps) {
  const [query, setQuery] = useState('');
  const panelRef = useRef<HTMLElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);

  const { setNodeRef, isOver } = useDroppable({
    id: 'pool',
    data: { type: 'container', containerId: 'pool' },
  });

  const { setNodeRef: setTrashRef, isOver: isOverTrash } = useDroppable({
    id: 'trash',
    data: { type: 'trash', containerId: 'trash' },
  });

  const setPanelRefs = useCallback(
    (node: HTMLElement | null) => {
      panelRef.current = node;
      setNodeRef(node);
    },
    [setNodeRef]
  );

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const onWheel = (e: WheelEvent) => {
      const strip = stripRef.current;
      if (!strip) return;
      applyPoolPanelWheel(e, strip);
    };

    panel.addEventListener('wheel', onWheel, { passive: false });
    return () => panel.removeEventListener('wheel', onWheel);
  }, []);

  const normalized = query.trim().toLowerCase();
  const visibleIds = normalized
    ? poolIds.filter((id) => {
        const item = itemsMap[id];
        if (!item) return false;
        const hay = [
          item.title,
          item.year ? String(item.year) : '',
          item.directors ?? '',
          ...item.genres,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(normalized);
      })
    : poolIds;

  const scalePercent = Math.round(posterScale * 100);

  return (
    <section ref={setPanelRefs} className={`pool-panel${isOver && !isOverTrash ? ' is-over' : ''}`}>
      <div className="pool-header">
        <span>Unranked pool</span>
        <em>{poolIds.length}</em>
        {normalized && (
          <span style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>
            Showing {visibleIds.length}
          </span>
        )}
        <div className="pool-header-right">
          {onPosterScaleChange && (
            <div className="pool-scale-control" role="group" aria-label="Poster size">
              <button
                type="button"
                className="pool-scale-btn"
                aria-label="Decrease poster size"
                title="Smaller posters"
                disabled={posterScale <= MIN_POSTER_SCALE}
                onClick={() =>
                  onPosterScaleChange((prev) => stepPosterScale(prev, -POSTER_SCALE_STEP))
                }
              >
                -
              </button>
              <input
                type="range"
                className="pool-scale-slider"
                min={MIN_POSTER_SCALE}
                max={MAX_POSTER_SCALE}
                step={POSTER_SCALE_STEP}
                value={posterScale}
                aria-label="Poster scale"
                onChange={(e) => onPosterScaleChange(Number.parseFloat(e.target.value))}
              />
              <button
                type="button"
                className="pool-scale-btn"
                aria-label="Increase poster size"
                title="Larger posters"
                disabled={posterScale >= MAX_POSTER_SCALE}
                onClick={() =>
                  onPosterScaleChange((prev) => stepPosterScale(prev, POSTER_SCALE_STEP))
                }
              >
                +
              </button>
              <button
                type="button"
                className="pool-scale-reset"
                aria-label="Reset poster size to 100%"
                title="Reset poster size to 100%"
                disabled={posterScale === DEFAULT_POSTER_SCALE}
                onClick={() => onPosterScaleChange(DEFAULT_POSTER_SCALE)}
              >
                {scalePercent}%
              </button>
            </div>
          )}
          <input
            type="search"
            className="pool-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter titles…"
            aria-label="Filter unranked titles"
          />
          {onAddTitle && (
            <button
              type="button"
              className="pool-add-btn"
              onClick={onAddTitle}
              title="Search for a title by name and add it to the pool"
            >
              + Add title
            </button>
          )}
          {onOpenTrash && (
            <button
              ref={setTrashRef}
              type="button"
              className={`pool-trash-btn${isOverTrash ? ' is-over' : ''}${
                trashCount > 0 ? ' has-items' : ''
              }`}
              onClick={onOpenTrash}
              aria-label={`Trash bin (${trashCount})`}
              title="Open trash bin or drop a title here to remove"
            >
              <span>Trash</span>
              <em>{trashCount}</em>
            </button>
          )}
        </div>
      </div>

      <div ref={stripRef} className="pool-strip">
        <SortableContext items={visibleIds} strategy={horizontalListSortingStrategy}>
          {visibleIds.map((id) => {
            const item = itemsMap[id];
            if (!item) return null;
            return (
              <SortablePoster
                key={id}
                item={item}
                containerId="pool"
                selected={selectedItemId === id}
                onSelect={onSelectItem}
              />
            );
          })}
        </SortableContext>
        {poolIds.length === 0 && (
          <span className="tier-empty-hint">All titles in this list are ranked.</span>
        )}
        {poolIds.length > 0 && visibleIds.length === 0 && (
          <span className="tier-empty-hint">No unranked titles match "{query}".</span>
        )}
      </div>
    </section>
  );
}
