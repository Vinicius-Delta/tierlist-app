import { useEffect, useRef, useState } from 'react';
import {
  ensureGalleryImageLoaded,
  getCachedGalleryImageUrl,
} from '@/lib/galleryCache';
import type { GalleryImage } from '@/types';

export type LightboxSlide =
  | {
      kind: 'board-poster';
      id: 'board-poster';
      source: 'board-poster';
      url: string;
    }
  | (GalleryImage & { source: 'tmdb' | 'sgdb' | 'local' });

export function getNextLightboxIndex(
  currentIndex: number,
  direction: -1 | 1,
  total: number
): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(total - 1, currentIndex + direction));
}

export function getIndexAfterDelete(deletedIndex: number, remainingCount: number): number | null {
  if (remainingCount <= 0) return null;
  return Math.min(deletedIndex, remainingCount - 1);
}

interface LightboxThumbProps {
  imdbId: string;
  slide: LightboxSlide;
  active: boolean;
  onSelect: () => void;
}

function LightboxThumb({ imdbId, slide, active, onSelect }: LightboxThumbProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState<string | null>(() =>
    slide.source === 'board-poster'
      ? slide.url
      : getCachedGalleryImageUrl(imdbId, slide.id, 'thumb')
  );
  const [visible, setVisible] = useState<boolean>(
    slide.source === 'board-poster' || typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    if (active && btnRef.current && typeof btnRef.current.scrollIntoView === 'function') {
      btnRef.current.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }, [active]);

  useEffect(() => {
    if (slide.source === 'board-poster') {
      setUrl(slide.url);
      return;
    }
    const cached = getCachedGalleryImageUrl(imdbId, slide.id, 'thumb');
    setUrl(cached);
    if (cached) return;

    const el = btnRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [imdbId, slide]);

  useEffect(() => {
    if (!visible || slide.source === 'board-poster') return;
    let cancelled = false;
    void ensureGalleryImageLoaded(imdbId, slide, 'thumb').then((loaded) => {
      if (!cancelled && loaded) setUrl(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, imdbId, slide]);

  return (
    <button
      ref={btnRef}
      type="button"
      className={`lightbox-strip-thumb${active ? ' active' : ''}`}
      onClick={onSelect}
      aria-label={
        slide.source === 'board-poster'
          ? 'Current board poster'
          : `View ${slide.kind} image`
      }
    >
      {url ? <img src={url} alt="" draggable={false} /> : <span className="lightbox-thumb-ph" />}
    </button>
  );
}

export interface LightboxProps {
  imdbId: string;
  title: string;
  year?: number;
  slides: LightboxSlide[];
  activeIndex: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onSetAsPoster: (slide: GalleryImage) => Promise<boolean>;
  onDeleteLocal: (slide: GalleryImage) => Promise<void>;
}

export function Lightbox({
  imdbId,
  title,
  year,
  slides,
  activeIndex,
  onIndexChange,
  onClose,
  onSetAsPoster,
  onDeleteLocal,
}: LightboxProps) {
  const safeIndex = Math.max(0, Math.min(slides.length - 1, activeIndex));
  const current = slides[safeIndex];

  const [fullUrl, setFullUrl] = useState<string | null>(null);
  const [fallbackThumbUrl, setFallbackThumbUrl] = useState<string | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [posterActionState, setPosterActionState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setPosterActionState('idle');
  }, [imdbId, safeIndex]);

  useEffect(() => {
    if (!current) return;
    if (current.source === 'board-poster') {
      setFullUrl(current.url);
      setFallbackThumbUrl(current.url);
      setLoadingFull(false);
    } else {
      const cachedFull = getCachedGalleryImageUrl(imdbId, current.id, 'full');
      const cachedThumb = getCachedGalleryImageUrl(imdbId, current.id, 'thumb');
      setFullUrl(cachedFull);
      setFallbackThumbUrl(cachedThumb);

      let cancelled = false;
      if (!cachedFull) {
        setLoadingFull(true);
        void ensureGalleryImageLoaded(imdbId, current, 'full').then((loaded) => {
          if (!cancelled) {
            setFullUrl(loaded);
            setLoadingFull(false);
          }
        });
      } else {
        setLoadingFull(false);
      }

      if (!cachedThumb && !cachedFull) {
        void ensureGalleryImageLoaded(imdbId, current, 'thumb').then((loaded) => {
          if (!cancelled && loaded) setFallbackThumbUrl(loaded);
        });
      }

      // Preload adjacent gallery slides into bounded full-res cache
      for (const offset of [-1, 1] as const) {
        const neighbor = slides[safeIndex + offset];
        if (neighbor && neighbor.source !== 'board-poster') {
          void ensureGalleryImageLoaded(imdbId, neighbor, 'full');
        }
      }

      return () => {
        cancelled = true;
      };
    }

    // Also preload slide 1 if starting on board-poster
    const nextSlide = slides[safeIndex + 1];
    if (nextSlide && nextSlide.source !== 'board-poster') {
      void ensureGalleryImageLoaded(imdbId, nextSlide, 'full');
    }
  }, [imdbId, current, safeIndex, slides]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        onIndexChange(getNextLightboxIndex(safeIndex, -1, slides.length));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        onIndexChange(getNextLightboxIndex(safeIndex, 1, slides.length));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, onIndexChange, safeIndex, slides.length]);

  if (!current) return null;

  const displayUrl = fullUrl ?? fallbackThumbUrl;
  const kindLabel =
    current.source === 'board-poster'
      ? 'Board poster'
      : current.kind === 'backdrop'
        ? 'Backdrop'
        : current.kind === 'still'
          ? 'Still'
          : current.kind === 'hero'
            ? 'Hero'
            : current.kind === 'grid'
              ? 'Grid'
              : current.kind === 'custom'
                ? 'Custom'
                : 'Poster';

  const handleSetAsPoster = async () => {
    if (current.source === 'board-poster' || posterActionState === 'saving') return;
    setPosterActionState('saving');
    const ok = await onSetAsPoster(current);
    setPosterActionState(ok ? 'saved' : 'error');
  };

  const handleDelete = async () => {
    if (current.source !== 'local' || deleting) return;
    setDeleting(true);
    try {
      await onDeleteLocal(current);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} image gallery lightbox`}
      onClick={onClose}
    >
      <div className="lightbox-shell" onClick={(e) => e.stopPropagation()}>
        <header className="lightbox-head">
          <div className="lightbox-meta">
            <span className="lightbox-counter">
              {safeIndex + 1} / {slides.length}
            </span>
            <span className="lightbox-title">
              {title}
              {year ? ` (${year})` : ''}
            </span>
            <span className="lightbox-kind">{kindLabel}</span>
          </div>

          <div className="lightbox-actions">
            {current.source === 'board-poster' ? (
              <span className="lightbox-current-badge">Current board poster</span>
            ) : (
              <button
                type="button"
                className="btn primary"
                disabled={posterActionState === 'saving'}
                onClick={handleSetAsPoster}
              >
                {posterActionState === 'saving'
                  ? 'Saving…'
                  : posterActionState === 'saved'
                    ? 'Set as poster ✓'
                    : posterActionState === 'error'
                      ? 'Failed — retry'
                      : 'Set as board poster'}
              </button>
            )}

            {current.source === 'local' && (
              <button
                type="button"
                className="btn dark-ghost danger"
                disabled={deleting}
                onClick={handleDelete}
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            )}

            <button
              type="button"
              className="btn dark-ghost"
              onClick={onClose}
              aria-label="Close lightbox"
            >
              Close
            </button>
          </div>
        </header>

        <div className="lightbox-stage">
          <button
            type="button"
            className="lightbox-nav prev"
            disabled={safeIndex <= 0}
            onClick={() => onIndexChange(getNextLightboxIndex(safeIndex, -1, slides.length))}
            aria-label="Previous image"
          >
            ‹
          </button>

          <div className="lightbox-media">
            {displayUrl ? (
              <img src={displayUrl} alt={`${title} ${kindLabel.toLowerCase()}`} draggable={false} />
            ) : (
              <div className="lightbox-empty">Loading image…</div>
            )}
            {loadingFull && displayUrl && (
              <div className="lightbox-loading-pill">Loading full resolution…</div>
            )}
          </div>

          <button
            type="button"
            className="lightbox-nav next"
            disabled={safeIndex >= slides.length - 1}
            onClick={() => onIndexChange(getNextLightboxIndex(safeIndex, 1, slides.length))}
            aria-label="Next image"
          >
            ›
          </button>
        </div>

        {slides.length > 1 && (
          <div className="lightbox-strip" aria-label="Gallery thumbnails">
            {slides.map((slide, idx) => (
              <LightboxThumb
                key={slide.id}
                imdbId={imdbId}
                slide={slide}
                active={idx === safeIndex}
                onSelect={() => onIndexChange(idx)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
