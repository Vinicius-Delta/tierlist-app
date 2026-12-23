import { useEffect, useMemo, useRef, useState } from 'react';
import { api, formatIpcError } from '@/lib/api';
import { posterHue } from '@/lib/exportJpg';
import {
  ensureGalleryImageLoaded,
  getCachedGalleryImageUrl,
  getCachedGalleryList,
  loadGalleryList,
  prependLocalGalleryImage,
  removeGalleryImageFromCache,
} from '@/lib/galleryCache';
import { pickContrastInk } from '@/lib/palettes';
import { setPosterBytesInCache } from '@/lib/posterCache';
import { useLibraryStore } from '@/store/library';
import type { GalleryImage, TierList, TmdbIdentity } from '@/types';
import { Lightbox, getIndexAfterDelete, type LightboxSlide } from './Lightbox';
import { usePosterUrl } from './Poster';

export const MAX_INLINE_GALLERY_SLOTS = 6;

export function buildInlineGalleryPreview(
  items: GalleryImage[],
  maxSlots: number = MAX_INLINE_GALLERY_SLOTS
): { visible: GalleryImage[]; overflowCount: number } {
  if (items.length <= maxSlots) {
    return { visible: items, overflowCount: 0 };
  }
  const visibleCount = Math.max(1, maxSlots - 1);
  return {
    visible: items.slice(0, visibleCount),
    overflowCount: items.length - visibleCount,
  };
}

interface GalleryThumbProps {
  imdbId: string;
  image: GalleryImage;
  onClick: () => void;
}

function GalleryThumb({ imdbId, image, onClick }: GalleryThumbProps) {
  const [url, setUrl] = useState<string | null>(() =>
    getCachedGalleryImageUrl(imdbId, image.id, 'thumb')
  );

  useEffect(() => {
    const cached = getCachedGalleryImageUrl(imdbId, image.id, 'thumb');
    setUrl(cached);
    if (cached) return;

    let cancelled = false;
    void ensureGalleryImageLoaded(imdbId, image, 'thumb').then((loaded) => {
      if (!cancelled && loaded) setUrl(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [imdbId, image]);

  return (
    <button
      type="button"
      className="inspector-gallery-thumb"
      onClick={onClick}
      title={
        image.kind === 'custom'
          ? 'Custom image — click to open'
          : `${image.kind} — click to open`
      }
    >
      {url ? (
        <img src={url} alt="" draggable={false} />
      ) : (
        <span className="inspector-gallery-ph" aria-hidden="true" />
      )}
    </button>
  );
}

interface ItemDetailProps {
  list: TierList;
}

export function ItemDetail({ list }: ItemDetailProps) {
  const isGamesList = list.bucket === 'games';
  const lists = useLibraryStore((s) => s.lists);
  const selectedItemId = useLibraryStore((s) => s.selectedItemId);
  const moveItem = useLibraryStore((s) => s.moveItem);
  const moveItemToList = useLibraryStore((s) => s.moveItemToList);
  const trashItem = useLibraryStore((s) => s.trashItem);
  const applyPosterUpdate = useLibraryStore((s) => s.applyPosterUpdate);
  const applyTmdbIdentity = useLibraryStore((s) => s.applyTmdbIdentity);
  const applySgdbId = useLibraryStore((s) => s.applySgdbId);

  const [moveTabOpen, setMoveTabOpen] = useState(false);
  const [galleryItems, setGalleryItems] = useState<GalleryImage[]>([]);
  const [hasTmdbKey, setHasTmdbKey] = useState<boolean>(true);
  const [hasSgdbKey, setHasSgdbKey] = useState<boolean>(true);
  const [galleryLoading, setGalleryLoading] = useState<boolean>(false);
  const [addingLocal, setAddingLocal] = useState<boolean>(false);
  const [reloadingPoster, setReloadingPoster] = useState<boolean>(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const allIds = [...list.tiers.flatMap((t) => t.itemIds), ...list.pool];
  const item = selectedItemId ? list.items[selectedItemId] : undefined;
  const posterUrl = usePosterUrl(item?.imdbId ?? '', item?.posterState ?? 'pending');

  const itemImdbId = item?.imdbId;
  const activeImdbIdRef = useRef<string | undefined>(itemImdbId);
  activeImdbIdRef.current = itemImdbId;
  const itemTitle = item?.title;
  const itemYear = item?.year;
  const itemSgdbId = item?.sgdbId;
  const itemTmdbId = item?.tmdbId;
  const itemTmdbMediaType = item?.tmdbMediaType;
  const itemTmdbSeason = item?.tmdbSeason;
  const itemTmdbEpisode = item?.tmdbEpisode;

  useEffect(() => {
    setLightboxIndex(null);
    setActionError(null);
    if (!itemImdbId) {
      setGalleryItems([]);
      setGalleryLoading(false);
      return;
    }

    const expectedProvider = isGamesList ? 'sgdb' : 'tmdb';
    const cached = getCachedGalleryList(itemImdbId);
    if (cached && (cached.galleryProvider ?? 'tmdb') === expectedProvider) {
      setGalleryItems(cached.items);
      setHasTmdbKey(cached.hasTmdbKey);
      setHasSgdbKey(cached.hasSgdbKey ?? true);
      setGalleryLoading(false);
      return;
    }

    let cancelled = false;
    setGalleryItems([]);
    setGalleryLoading(true);

    const existingIdentity: TmdbIdentity | undefined =
      !isGamesList && typeof itemTmdbId === 'number' && itemTmdbMediaType
        ? {
            tmdbId: itemTmdbId,
            tmdbMediaType: itemTmdbMediaType,
            tmdbSeason: itemTmdbSeason,
            tmdbEpisode: itemTmdbEpisode,
          }
        : undefined;

    const options = isGamesList
      ? {
          provider: 'sgdb' as const,
          sgdbId: itemSgdbId,
          title: itemTitle,
          year: itemYear,
        }
      : undefined;

    void loadGalleryList(itemImdbId, existingIdentity, options)
      .then((res) => {
        if (cancelled) return;
        setGalleryItems(res.items);
        setHasTmdbKey(res.hasTmdbKey);
        setHasSgdbKey(res.hasSgdbKey ?? true);
        setGalleryLoading(false);
        if (isGamesList && res.sgdbId && !itemSgdbId) {
          applySgdbId?.(itemImdbId, res.sgdbId);
        } else if (!isGamesList && res.tmdbIdentity && !existingIdentity) {
          applyTmdbIdentity?.(itemImdbId, res.tmdbIdentity);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setGalleryLoading(false);
        setActionError(formatIpcError(err, 'Failed to load gallery images.'));
      });

    return () => {
      cancelled = true;
    };
  }, [
    isGamesList,
    itemImdbId,
    itemTitle,
    itemYear,
    itemSgdbId,
    itemTmdbId,
    itemTmdbMediaType,
    itemTmdbSeason,
    itemTmdbEpisode,
    applyTmdbIdentity,
    applySgdbId,
  ]);

  const slides: LightboxSlide[] = useMemo(() => {
    const out: LightboxSlide[] = [];
    if (posterUrl) {
      out.push({
        id: 'board-poster',
        source: 'board-poster',
        kind: 'board-poster',
        url: posterUrl,
      });
    }
    for (const g of galleryItems) {
      out.push(g);
    }
    return out;
  }, [posterUrl, galleryItems]);

  if (!item) {
    return (
      <aside className="inspector">
        <div className="inspector-kicker">Inspector</div>
        <p style={{ color: 'var(--ink-muted)', marginTop: 12 }}>
          Select a poster from the board or unranked pool to inspect its metadata, change tiers, or
          replace its artwork.
        </p>
      </aside>
    );
  }

  const itemIndex = Math.max(0, allIds.indexOf(item.imdbId)) + 1;
  const currentTier = list.tiers.find((t) => t.itemIds.includes(item.imdbId)) ?? null;
  const otherLists = lists.filter((l) => l.id !== list.id);

  const metaParts = [
    item.year ? String(item.year) : null,
    item.titleType || null,
    item.runtime ? `${item.runtime}m` : null,
    typeof item.rating === 'number' ? `IMDb ${item.rating.toFixed(1)}` : null,
  ].filter(Boolean);

  const hasLongTierLabel = list.tiers.some((t) => t.label.trim().length > 6);
  const useWideGrid =
    list.tiers.length > 6 || list.tiers.some((t) => t.label.trim().length > 2);

  const hue = posterHue(item.imdbId);
  const posterOffset = posterUrl ? 1 : 0;
  const { visible: inlineThumbs, overflowCount } = buildInlineGalleryPreview(galleryItems);

  const handleReplacePoster = async () => {
    setActionError(null);
    try {
      const res = await api.posters.replace(item.imdbId);
      if (res.ok && res.bytes) {
        setPosterBytesInCache(item.imdbId, res.bytes);
        applyPosterUpdate(item.imdbId, undefined, 'ok');
      }
    } catch (err) {
      setActionError(formatIpcError(err, 'Could not replace poster image.'));
    }
  };

  const handleReloadPoster = async () => {
    if (reloadingPoster) return;
    const targetId = item.imdbId;
    setReloadingPoster(true);
    setActionError(null);
    try {
      const settings = await api.settings.get();
      if (activeImdbIdRef.current !== targetId) return;
      const missingKey = isGamesList ? !settings.hasSgdbKey : !settings.hasTmdbKey;
      if (missingKey) {
        setActionError(
          isGamesList
            ? 'Add a SteamGridDB key in Settings to reload game covers.'
            : 'Add a TMDB key in Settings to reload posters.'
        );
        return;
      }

      const [result] = await api.posters.resolve(
        [
          {
            imdbId: targetId,
            title: item.title,
            bucket: list.bucket,
            ...(typeof item.year === 'number' ? { year: item.year } : {}),
            force: true,
          },
        ],
        () => {}
      );

      if (!result) return;
      applyPosterUpdate(
        targetId,
        result.overview,
        result.posterState,
        result.tmdbIdentity,
        result.sgdbId
      );

      if (result.posterState === 'ok') {
        const bytes = await api.posters.read(targetId);
        if (bytes && bytes.byteLength > 0) {
          setPosterBytesInCache(targetId, bytes);
        }
      } else if (activeImdbIdRef.current === targetId) {
        setActionError(
          isGamesList
            ? 'No cover found on SteamGridDB.'
            : 'No poster found on TMDB.'
        );
      }
    } catch (err) {
      if (activeImdbIdRef.current === targetId) {
        setActionError(formatIpcError(err, 'Could not reload poster image.'));
      }
    } finally {
      setReloadingPoster(false);
    }
  };

  const handleAddLocalImage = async () => {
    if (addingLocal) return;
    setAddingLocal(true);
    setActionError(null);
    try {
      const targetImdbId = item.imdbId;
      const res = await api.gallery.addLocal(targetImdbId);
      if (res.ok && res.image) {
        prependLocalGalleryImage(targetImdbId, res.image, res.bytes);
        setGalleryItems((prev) => [
          res.image!,
          ...prev.filter((existing) => existing.id !== res.image!.id),
        ]);
      }
    } catch (err) {
      setActionError(formatIpcError(err, 'Could not add gallery image.'));
    } finally {
      setAddingLocal(false);
    }
  };

  const handleSetAsPoster = async (slide: GalleryImage): Promise<boolean> => {
    setActionError(null);
    try {
      const hadPoster = Boolean(posterUrl);
      const res = await api.gallery.setAsPoster(
        item.imdbId,
        slide.id,
        slide.filePath,
        slide.source === 'sgdb' ? slide.url : undefined
      );
      if (res.ok && res.bytes) {
        setPosterBytesInCache(item.imdbId, res.bytes);
        applyPosterUpdate(item.imdbId, undefined, 'ok');
        if (!hadPoster) {
          setLightboxIndex((idx) => (idx === null ? null : idx + 1));
        }
        return true;
      }
      return false;
    } catch (err) {
      setActionError(formatIpcError(err, 'Could not update poster image.'));
      return false;
    }
  };

  const handleDeleteLocal = async (slide: GalleryImage): Promise<void> => {
    setActionError(null);
    try {
      const targetImdbId = item.imdbId;
      const res = await api.gallery.removeLocal(targetImdbId, slide.id);
      if (!res.ok) return;
      removeGalleryImageFromCache(targetImdbId, slide.id);
      const remainingGallery = galleryItems.filter((g) => g.id !== slide.id);
      setGalleryItems(remainingGallery);
      const remainingSlideCount = posterOffset + remainingGallery.length;
      setLightboxIndex((prev) =>
        prev === null ? null : getIndexAfterDelete(prev, remainingSlideCount)
      );
    } catch (err) {
      setActionError(formatIpcError(err, 'Could not remove local gallery image.'));
    }
  };

  return (
    <aside className="inspector">
      <div className="inspector-kicker">
        Selected title · {itemIndex} / {allIds.length}
      </div>

      <div className="inspector-media-row">
        <button
          type="button"
          className="inspector-poster"
          disabled={slides.length === 0}
          onClick={() => {
            if (slides.length > 0) setLightboxIndex(0);
          }}
          title={slides.length > 0 ? 'Click to open lightbox' : item.title}
          style={{
            background: `linear-gradient(165deg, hsl(${hue} 56% 42%), hsl(${
              (hue + 38) % 360
            } 60% 14%))`,
          }}
        >
          {posterUrl ? (
            <img src={posterUrl} alt={item.title} />
          ) : (
            <span className="inspector-poster-title">{item.title}</span>
          )}
        </button>

        <div className="inspector-gallery" aria-label="Title image gallery">
          <div className="inspector-gallery-head">
            <span className="inspector-gallery-lbl">
              Gallery{galleryItems.length > 0 ? ` (${galleryItems.length})` : ''}
            </span>
            <button
              type="button"
              className="inspector-gallery-add"
              onClick={handleAddLocalImage}
              disabled={addingLocal}
              title="Add custom image from disk"
            >
              {addingLocal ? '…' : '+ Add'}
            </button>
          </div>

          {galleryItems.length > 0 ? (
            <div className="inspector-gallery-grid">
              {inlineThumbs.map((g, idx) => (
                <GalleryThumb
                  key={g.id}
                  imdbId={item.imdbId}
                  image={g}
                  onClick={() => setLightboxIndex(posterOffset + idx)}
                />
              ))}
              {overflowCount > 0 && (
                <button
                  type="button"
                  className="inspector-gallery-more"
                  onClick={() => setLightboxIndex(posterOffset + inlineThumbs.length)}
                  title={`View all ${galleryItems.length} gallery images`}
                >
                  +{overflowCount}
                </button>
              )}
            </div>
          ) : galleryLoading ? (
            <div className="inspector-gallery-empty">Loading images…</div>
          ) : isGamesList ? (
            !hasSgdbKey ? (
              <div className="inspector-gallery-empty">
                Add a SteamGridDB key in Settings for grids &amp; heroes, or add your own.
              </div>
            ) : (
              <div className="inspector-gallery-empty">
                No SteamGridDB images found. Use + Add for local images.
              </div>
            )
          ) : !hasTmdbKey ? (
            <div className="inspector-gallery-empty">
              Add a TMDB key in Settings for stills &amp; posters, or add your own.
            </div>
          ) : (
            <div className="inspector-gallery-empty">
              No TMDB images found. Use + Add for local images.
            </div>
          )}
        </div>
      </div>

      <h2>{item.title}</h2>
      {metaParts.length > 0 && <div className="inspector-meta">{metaParts.join(' · ')}</div>}

      {item.genres.length > 0 && (
        <div className="genre-chips">
          {item.genres.map((g) => (
            <span key={g}>{g}</span>
          ))}
        </div>
      )}

      {item.overview && <p className="inspector-overview">{item.overview}</p>}
      {item.directors && <div className="inspector-meta">Dir. {item.directors}</div>}

      <div className="inspector-section-lbl">
        Move to tier
        {currentTier?.subtitle
          ? ` · ${currentTier.subtitle}`
          : currentTier
            ? ` · ${currentTier.label}`
            : ' · Unranked'}
      </div>

      <div
        className={`tier-pick-grid${
          hasLongTierLabel ? ' two-col' : useWideGrid ? ' wide' : ''
        }`}
      >
        {list.tiers.map((tier) => {
          const isCurrent = currentTier?.id === tier.id;
          const ink = pickContrastInk(tier.color);
          return (
            <button
              key={tier.id}
              type="button"
              className={`tier-pick-btn${
                hasLongTierLabel ? ' wrap-text' : useWideGrid ? ' wide-text' : ''
              }${isCurrent ? ' current' : ''}`}
              style={{ background: tier.color, color: ink }}
              title={tier.subtitle ? `${tier.label} · ${tier.subtitle}` : tier.label}
              onClick={() => {
                if (isCurrent) {
                  moveItem(list.id, item.imdbId, 'pool');
                } else {
                  moveItem(list.id, item.imdbId, tier.id);
                }
              }}
            >
              {tier.label}
            </button>
          );
        })}
      </div>

      {currentTier && (
        <button
          type="button"
          className="btn outline"
          style={{ padding: '5px 10px', fontSize: 11.5 }}
          onClick={() => moveItem(list.id, item.imdbId, 'pool')}
        >
          Return to unranked pool
        </button>
      )}

      <div className="inspector-actions">
        <button
          type="button"
          className="btn outline"
          disabled={otherLists.length === 0}
          onClick={() => setMoveTabOpen((p) => !p)}
          title={otherLists.length === 0 ? 'Open another tab to move titles between tabs' : ''}
        >
          Move to tab
        </button>
        <button
          type="button"
          className="btn outline"
          disabled={reloadingPoster}
          onClick={handleReloadPoster}
          title={
            isGamesList
              ? 'Re-fetch cover from SteamGridDB'
              : 'Re-fetch poster from TMDB'
          }
        >
          {reloadingPoster ? 'Reloading…' : 'Reload poster'}
        </button>
        <button type="button" className="btn outline" onClick={handleReplacePoster}>
          Replace poster
        </button>
        <button
          type="button"
          className="btn danger-outline"
          onClick={() => trashItem(list.id, item.imdbId)}
          title="Move title to trash (Delete)"
        >
          Remove
        </button>
      </div>

      {actionError && (
        <div role="alert" style={{ fontSize: 12, fontWeight: 600, color: '#dc2646' }}>
          {actionError}
        </div>
      )}

      {moveTabOpen && otherLists.length > 0 && (
        <div className="move-tab-menu">
          {otherLists.map((target) => (
            <button
              key={target.id}
              type="button"
              onClick={() => {
                moveItemToList(list.id, item.imdbId, target.id);
                setMoveTabOpen(false);
              }}
            >
              → {target.name}
            </button>
          ))}
        </div>
      )}

      {lightboxIndex !== null && slides.length > 0 && (
        <Lightbox
          imdbId={item.imdbId}
          title={item.title}
          year={item.year}
          slides={slides}
          activeIndex={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onSetAsPoster={handleSetAsPoster}
          onDeleteLocal={handleDeleteLocal}
        />
      )}
    </aside>
  );
}
