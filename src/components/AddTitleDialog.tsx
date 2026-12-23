import { useEffect, useRef, useState } from 'react';
import { api, formatIpcError } from '@/lib/api';
import { detectImageMime, ensurePosterLoaded, setPosterBytesInCache } from '@/lib/posterCache';
import { useLibraryStore } from '@/store/library';
import type { SgdbSearchResult, TierList, TmdbSearchResult } from '@/types';

export const ADD_TITLE_DEBOUNCE_MS = 300;

export function describeSearchResult(result: TmdbSearchResult): string {
  const type = result.mediaType === 'movie' ? 'Movie' : 'TV';
  return result.year ? `${type} · ${result.year}` : type;
}

export function describeSgdbSearchResult(result: SgdbSearchResult): string {
  return result.year ? `Game · ${result.year}` : 'Game';
}

export function emptyCardLabel(title: string): string {
  const trimmed = title.trim();
  return trimmed ? `Add "${trimmed}" as empty card` : 'Add as empty card';
}

interface PosterThumbProps {
  path?: string;
  sgdbUrl?: string;
}

const thumbCache = new Map<string, string>();

function ResultThumb({ path, sgdbUrl }: PosterThumbProps) {
  const cacheKey = sgdbUrl ? `sgdb:${sgdbUrl}` : path ? `tmdb:${path}` : null;
  const [url, setUrl] = useState<string | null>(() => (cacheKey ? thumbCache.get(cacheKey) ?? null : null));

  useEffect(() => {
    if (!cacheKey) {
      setUrl(null);
      return;
    }
    const cached = thumbCache.get(cacheKey);
    if (cached) {
      setUrl(cached);
      return;
    }
    let cancelled = false;
    const loader = sgdbUrl ? api.sgdb.thumbnail(sgdbUrl) : api.tmdb.thumbnail(path!);
    void loader
      .then((bytes) => {
        if (cancelled || !bytes) return;
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const objectUrl = URL.createObjectURL(
          new Blob([copy.buffer], { type: detectImageMime(copy) })
        );
        thumbCache.set(cacheKey, objectUrl);
        setUrl(objectUrl);
      })
      .catch(() => {
        // Keep placeholder when the thumbnail cannot load
      });
    return () => {
      cancelled = true;
    };
  }, [cacheKey, path, sgdbUrl]);

  if (!url) return <div className="add-title-thumb is-empty" aria-hidden="true" />;
  return <img className="add-title-thumb" src={url} alt="" draggable={false} />;
}

interface AddTitleDialogProps {
  list: TierList;
  onClose: () => void;
  onOpenSettings: () => void;
}

export function AddTitleDialog({ list, onClose, onOpenSettings }: AddTitleDialogProps) {
  const isGames = list.bucket === 'games';
  const addTmdbResult = useLibraryStore((s) => s.addTmdbResult);
  const addSgdbResult = useLibraryStore((s) => s.addSgdbResult);
  const addEmptyCard = useLibraryStore((s) => s.addEmptyCard);
  const restoreTrashedItem = useLibraryStore((s) => s.restoreTrashedItem);

  const [query, setQuery] = useState('');
  const [hasProviderKey, setHasProviderKey] = useState<boolean | null>(null);
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResult[]>([]);
  const [sgdbResults, setSgdbResults] = useState<SgdbSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [trashedId, setTrashedId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [addedCount, setAddedCount] = useState(0);
  const requestSeq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void api.settings
      .get()
      .then((s) => {
        if (!cancelled) setHasProviderKey(isGames ? s.hasSgdbKey : s.hasTmdbKey);
      })
      .catch(() => {
        if (!cancelled) setHasProviderKey(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isGames]);

  useEffect(() => {
    const trimmed = query.trim();
    requestSeq.current += 1;
    const seq = requestSeq.current;

    if (!trimmed || hasProviderKey === false) {
      setTmdbResults([]);
      setSgdbResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(() => {
      if (isGames) {
        void api.sgdb
          .search(trimmed)
          .then((res) => {
            if (seq !== requestSeq.current) return;
            if (!res.hasSgdbKey) setHasProviderKey(false);
            setSgdbResults(res.results);
          })
          .catch((err) => {
            if (seq !== requestSeq.current) return;
            setSgdbResults([]);
            setErrorMessage(formatIpcError(err, 'Search failed.'));
          })
          .finally(() => {
            if (seq === requestSeq.current) setSearching(false);
          });
      } else {
        void api.tmdb
          .search(trimmed)
          .then((res) => {
            if (seq !== requestSeq.current) return;
            if (!res.hasTmdbKey) setHasProviderKey(false);
            setTmdbResults(res.results);
          })
          .catch((err) => {
            if (seq !== requestSeq.current) return;
            setTmdbResults([]);
            setErrorMessage(formatIpcError(err, 'Search failed.'));
          })
          .finally(() => {
            if (seq === requestSeq.current) setSearching(false);
          });
      }
    }, ADD_TITLE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, hasProviderKey, isGames]);

  const resetMessages = () => {
    setNotice(null);
    setTrashedId(null);
    setErrorMessage(null);
  };

  const applyAddOutcome = (
    title: string,
    outcome: { status: 'added' | 'duplicate' | 'trashed'; itemId: string; posterBytes?: Uint8Array }
  ) => {
    if (outcome.status === 'added') {
      if (outcome.posterBytes) {
        setPosterBytesInCache(outcome.itemId, outcome.posterBytes);
      } else {
        void ensurePosterLoaded(outcome.itemId);
      }
      setAddedCount((n) => n + 1);
      setNotice(`Added "${title}" to the pool.`);
    } else if (outcome.status === 'duplicate') {
      setNotice(`"${title}" is already in this list.`);
    } else {
      setTrashedId(outcome.itemId);
      setNotice(`"${title}" is in this list's trash.`);
    }
  };

  const handlePickTmdb = async (result: TmdbSearchResult) => {
    if (busy) return;
    setBusy(true);
    resetMessages();
    try {
      const outcome = await addTmdbResult(list.id, result);
      applyAddOutcome(result.title, outcome);
    } catch (err) {
      setErrorMessage(formatIpcError(err, 'Could not add this title.'));
    } finally {
      setBusy(false);
    }
  };

  const handlePickSgdb = async (result: SgdbSearchResult) => {
    if (busy) return;
    setBusy(true);
    resetMessages();
    try {
      const outcome = await addSgdbResult(list.id, result);
      applyAddOutcome(result.title, outcome);
    } catch (err) {
      setErrorMessage(formatIpcError(err, 'Could not add this game.'));
    } finally {
      setBusy(false);
    }
  };

  const handleEmptyCard = () => {
    const trimmed = query.trim();
    if (!trimmed || busy) return;
    resetMessages();
    const outcome = addEmptyCard(list.id, trimmed);
    if (outcome.status === 'added') {
      setAddedCount((n) => n + 1);
      setNotice(`Added "${trimmed}" as an empty card.`);
    }
  };

  const handleRestore = () => {
    if (!trashedId) return;
    restoreTrashedItem(list.id, trashedId);
    setTrashedId(null);
    setNotice('Restored from trash.');
  };

  const blankTitle = query.trim().length === 0;
  const resultCount = isGames ? sgdbResults.length : tmdbResults.length;
  const providerLabel = isGames ? 'SteamGridDB' : 'TMDB';

  return (
    <div className="modal-backdrop" onClick={() => (!busy ? onClose() : undefined)}>
      <div className="modal-panel add-title-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{isGames ? 'Add game' : 'Add title'}</h3>
          <button type="button" className="btn outline" onClick={onClose} disabled={busy}>
            {addedCount > 0 ? 'Done' : 'Close'}
          </button>
        </div>

        <div className="modal-body">
          {hasProviderKey === false && (
            <div className="add-title-hint">
              <span>
                No {providerLabel} API key saved, so search is off. You can still add an empty
                card, or add a key in Settings.
              </span>
              <button
                type="button"
                className="btn outline"
                style={{ flex: 'none', padding: '4px 10px', fontSize: 12 }}
                onClick={onOpenSettings}
              >
                Settings
              </button>
            </div>
          )}

          <input
            type="text"
            className="add-title-input"
            value={query}
            autoFocus
            maxLength={200}
            placeholder={isGames ? 'Type a video game name…' : 'Type a movie or show name…'}
            aria-label="Title name"
            onChange={(e) => {
              setQuery(e.target.value);
              resetMessages();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && resultCount === 0 && !searching) handleEmptyCard();
            }}
          />

          <ul className="add-title-results" aria-label="Search results">
            {searching && <li className="add-title-status">Searching…</li>}
            {!searching && hasProviderKey !== false && !blankTitle && resultCount === 0 && (
              <li className="add-title-status">No matches on {providerLabel}.</li>
            )}
            {isGames
              ? sgdbResults.map((result) => (
                  <li key={`sgdb-${result.sgdbId}`}>
                    <button
                      type="button"
                      className="add-title-row"
                      disabled={busy}
                      onClick={() => void handlePickSgdb(result)}
                    >
                      <ResultThumb sgdbUrl={result.thumbUrl ?? result.gridUrl} />
                      <span className="add-title-row-text">
                        <strong>{result.title}</strong>
                        <span>{describeSgdbSearchResult(result)}</span>
                      </span>
                    </button>
                  </li>
                ))
              : tmdbResults.map((result) => (
                  <li key={`${result.mediaType}-${result.tmdbId}`}>
                    <button
                      type="button"
                      className="add-title-row"
                      disabled={busy}
                      onClick={() => void handlePickTmdb(result)}
                    >
                      <ResultThumb path={result.posterPath} />
                      <span className="add-title-row-text">
                        <strong>{result.title}</strong>
                        <span>{describeSearchResult(result)}</span>
                      </span>
                    </button>
                  </li>
                ))}
            <li>
              <button
                type="button"
                className="add-title-row add-title-row-empty"
                disabled={blankTitle || busy}
                onClick={handleEmptyCard}
              >
                <span className="add-title-thumb is-empty" aria-hidden="true" />
                <span className="add-title-row-text">
                  <strong>{emptyCardLabel(query)}</strong>
                  <span>No poster. You can attach your own image later.</span>
                </span>
              </button>
            </li>
          </ul>

          {notice && (
            <div className="add-title-notice" role="status">
              <span>{notice}</span>
              {trashedId && (
                <button
                  type="button"
                  className="btn outline"
                  style={{ flex: 'none', padding: '4px 10px', fontSize: 12 }}
                  onClick={handleRestore}
                >
                  Restore from trash
                </button>
              )}
            </div>
          )}

          {errorMessage && (
            <div role="alert" style={{ fontSize: 12.5, fontWeight: 600, color: '#dc2646' }}>
              {errorMessage}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
