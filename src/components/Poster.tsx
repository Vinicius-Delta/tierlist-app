import { useEffect, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { posterHue } from '@/lib/exportJpg';
import {
  ensurePosterLoaded,
  getCachedPosterUrl,
  subscribePosterCache,
} from '@/lib/posterCache';
import type { Item } from '@/types';

export function usePosterUrl(imdbId: string, posterState: Item['posterState']): string | null {
  const [url, setUrl] = useState<string | null>(() => getCachedPosterUrl(imdbId));

  useEffect(() => {
    setUrl(getCachedPosterUrl(imdbId));
    if (posterState === 'ok') {
      void ensurePosterLoaded(imdbId).then((loaded) => {
        if (loaded) setUrl(loaded);
      });
    }
    return subscribePosterCache((updatedId) => {
      if (updatedId === imdbId) {
        setUrl(getCachedPosterUrl(imdbId));
      }
    });
  }, [imdbId, posterState]);

  return url;
}

interface PosterVisualProps {
  item: Item;
  selected?: boolean;
  isDragging?: boolean;
  isOverlay?: boolean;
}

export function PosterVisual({
  item,
  selected = false,
  isDragging = false,
  isOverlay = false,
}: PosterVisualProps) {
  const posterUrl = usePosterUrl(item.imdbId, item.posterState);
  const hue = posterHue(item.imdbId);
  const hasImage = Boolean(posterUrl);

  const classes = [
    'poster-tile',
    selected ? 'selected' : '',
    isDragging ? 'dragging' : '',
    isOverlay ? 'overlay' : '',
    hasImage ? '' : 'no-img',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} title={`${item.title}${item.year ? ` (${item.year})` : ''}`}>
      {hasImage ? (
        <img src={posterUrl!} alt={item.title} draggable={false} />
      ) : (
        <div
          className="poster-fallback-bg"
          style={{
            background: `linear-gradient(165deg, hsl(${hue} 52% 42%), hsl(${
              (hue + 38) % 360
            } 58% 15%))`,
          }}
        />
      )}
      <span className="poster-title-overlay">{item.title}</span>
    </div>
  );
}

interface SortablePosterProps {
  item: Item;
  containerId: string;
  selected: boolean;
  onSelect: (imdbId: string) => void;
}

export function SortablePoster({ item, containerId, selected, onSelect }: SortablePosterProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.imdbId,
    data: { type: 'item', containerId },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(item.imdbId);
      }}
      onFocus={() => onSelect(item.imdbId)}
    >
      <PosterVisual item={item} selected={selected} isDragging={isDragging} />
    </div>
  );
}
