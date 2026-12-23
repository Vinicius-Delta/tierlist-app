import { useEffect, useMemo, useState } from 'react';
import { api, formatIpcError } from '@/lib/api';
import { BUCKET_LABELS } from '@/lib/classify';
import {
  finalizeImdbImport,
  ORDERED_BUCKETS,
  prepareImdbImport,
  type OutlierAssignment,
  type OutlierEntry,
  type PreparedImport,
} from '@/lib/importCsv';
import { ensurePosterLoaded } from '@/lib/posterCache';
import { SAMPLE_IMDB_CSV } from '@/lib/sampleCsv';
import { useLibraryStore } from '@/store/library';

export interface OutlierTypeGroup {
  normalizedType: string;
  displayType: string;
  outliers: OutlierEntry[];
}

export function groupOutliersByType(outliers: readonly OutlierEntry[]): OutlierTypeGroup[] {
  const groups = new Map<string, OutlierTypeGroup>();
  for (const outlier of outliers) {
    const existing = groups.get(outlier.normalizedType);
    if (existing) {
      existing.outliers.push(outlier);
    } else {
      groups.set(outlier.normalizedType, {
        normalizedType: outlier.normalizedType,
        displayType: outlier.titleType,
        outliers: [outlier],
      });
    }
  }
  return Array.from(groups.values());
}

export function resolveBulkAssignmentValue(
  group: OutlierTypeGroup,
  assignments: Record<string, OutlierAssignment>
): OutlierAssignment | 'mixed' {
  const first = assignments[group.outliers[0]?.imdbId] ?? 'skip';
  for (let i = 1; i < group.outliers.length; i += 1) {
    const val = assignments[group.outliers[i].imdbId] ?? 'skip';
    if (val !== first) return 'mixed';
  }
  return first;
}

export function applyBulkOutlierAssignment(
  prev: Record<string, OutlierAssignment>,
  outliers: readonly OutlierEntry[],
  normalizedType: string,
  target: OutlierAssignment
): Record<string, OutlierAssignment> {
  const next = { ...prev };
  for (const outlier of outliers) {
    if (outlier.normalizedType === normalizedType) {
      next[outlier.imdbId] = target;
    }
  }
  return next;
}

export function getMissingKeyNotices(
  lists: ReadonlyArray<{ bucket: string; items: Record<string, unknown> }>,
  hasTmdbKey: boolean,
  hasSgdbKey: boolean
): { showTmdbNotice: boolean; showSgdbNotice: boolean } {
  const hasGames = lists.some((l) => l.bucket === 'games' && Object.keys(l.items).length > 0);
  const hasNonGames = lists.some((l) => l.bucket !== 'games' && Object.keys(l.items).length > 0);
  return {
    showTmdbNotice: hasNonGames && !hasTmdbKey,
    showSgdbNotice: hasGames && !hasSgdbKey,
  };
}

interface ImportDialogProps {
  onClose: () => void;
  onOpenSettings: () => void;
}

export function ImportDialog({ onClose, onOpenSettings }: ImportDialogProps) {
  const importLists = useLibraryStore((s) => s.importLists);
  const applyPosterUpdate = useLibraryStore((s) => s.applyPosterUpdate);

  const [dragActive, setDragActive] = useState(false);
  const [prepared, setPrepared] = useState<PreparedImport | null>(null);
  const [outlierAssignments, setOutlierAssignments] = useState<Record<string, OutlierAssignment>>(
    {}
  );
  const [hasTmdbKey, setHasTmdbKey] = useState<boolean>(true);
  const [hasSgdbKey, setHasSgdbKey] = useState<boolean>(true);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; title?: string } | null>(
    null
  );
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.settings
      .get()
      .then((s) => {
        if (!cancelled) {
          setHasTmdbKey(s.hasTmdbKey);
          setHasSgdbKey(s.hasSgdbKey);
        }
      })
      .catch(() => {
        // Keep optimistic default if settings lookup fails
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const preview = useMemo(
    () => (prepared ? finalizeImdbImport(prepared, outlierAssignments) : null),
    [prepared, outlierAssignments]
  );

  const bulkTypeGroups = useMemo(
    () => (prepared ? groupOutliersByType(prepared.outliers).filter((g) => g.outliers.length > 1) : []),
    [prepared]
  );

  const handleCsvText = (name: string, text: string) => {
    const nextPrepared = prepareImdbImport(text, name);
    setPrepared(nextPrepared);
    setOutlierAssignments({});
    setDoneMessage(null);
    setErrorMessage(null);
    setProgress(null);
  };

  const handleBrowse = async () => {
    setErrorMessage(null);
    try {
      const picked = await api.dialog.openCsv();
      if (picked) {
        handleCsvText(picked.name, picked.content);
      }
    } catch (err) {
      setErrorMessage(formatIpcError(err, 'Failed to read CSV file.'));
    }
  };

  const handleImportConfirm = async () => {
    if (!preview || preview.lists.length === 0 || importing) return;
    setImporting(true);
    setErrorMessage(null);
    importLists(preview.lists);

    const itemsToResolve = preview.lists.flatMap((list) =>
      Object.values(list.items).map((item) => ({
        imdbId: item.imdbId,
        title: item.title,
        bucket: list.bucket,
        ...(typeof item.year === 'number' ? { year: item.year } : {}),
      }))
    );

    const { showTmdbNotice, showSgdbNotice } = getMissingKeyNotices(
      preview.lists,
      hasTmdbKey,
      hasSgdbKey
    );

    setProgress({ done: 0, total: itemsToResolve.length });

    try {
      await api.posters.resolve(itemsToResolve, (p) => {
        setProgress({ done: p.done, total: p.total, title: p.title });
        applyPosterUpdate(p.imdbId, p.overview, p.posterState, p.tmdbIdentity, p.sgdbId);
        if (p.posterState === 'ok') {
          void ensurePosterLoaded(p.imdbId);
        }
      });
      if (showTmdbNotice && showSgdbNotice) {
        setDoneMessage(
          `Imported ${itemsToResolve.length} titles with text placeholders (no TMDB or SteamGridDB keys configured).`
        );
      } else if (showTmdbNotice) {
        setDoneMessage(
          `Imported ${itemsToResolve.length} titles (no TMDB key configured for movies/shows).`
        );
      } else if (showSgdbNotice) {
        setDoneMessage(
          `Imported ${itemsToResolve.length} titles (no SteamGridDB key configured for video games).`
        );
      } else {
        setDoneMessage(`Imported ${itemsToResolve.length} titles and finished poster lookups.`);
      }
    } catch (err) {
      setErrorMessage(
        formatIpcError(err, 'Titles were imported, but poster lookups encountered an error.')
      );
    } finally {
      setImporting(false);
    }
  };

  const totalImportable = preview
    ? ORDERED_BUCKETS.reduce((sum, bucket) => sum + preview.summary.counts[bucket], 0)
    : 0;

  const { showTmdbNotice, showSgdbNotice } = preview
    ? getMissingKeyNotices(preview.lists, hasTmdbKey, hasSgdbKey)
    : { showTmdbNotice: !hasTmdbKey, showSgdbNotice: false };

  const lockOutlierControls = importing || Boolean(doneMessage);

  return (
    <div className="modal-backdrop" onClick={() => (!importing ? onClose() : undefined)}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>Import IMDb CSV</h3>
          <button type="button" className="btn outline" onClick={onClose} disabled={importing}>
            Close
          </button>
        </div>

        <div className="modal-body">
          {showTmdbNotice && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 6,
                background: '#fff5eb',
                border: '1px solid #f4c392',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>
                No TMDB API key saved. Movies, Animations, and TV Shows will import with text
                placeholders until you add one.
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

          {showSgdbNotice && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 6,
                background: '#eef6ff',
                border: '1px solid #9ec5fe',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>
                No SteamGridDB API key saved. Video Games will import with text placeholders until
                you add one.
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

          <div
            className={`dropzone${dragActive ? ' active' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={async (e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file) {
                try {
                  const text = await file.text();
                  handleCsvText(file.name, text);
                } catch (err) {
                  setErrorMessage(formatIpcError(err, 'Failed to read dropped CSV file.'));
                }
              }
            }}
          >
            <p style={{ fontWeight: 600 }}>Drop an IMDb CSV export here</p>
            <p style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              Works with IMDb Watchlist, Custom Lists, or Ratings CSV exports.
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="btn primary"
                onClick={handleBrowse}
                disabled={importing}
              >
                Browse CSV…
              </button>
              <button
                type="button"
                className="btn outline"
                onClick={() => handleCsvText('Synthetic Watchlist.csv', SAMPLE_IMDB_CSV)}
                disabled={importing}
              >
                Load synthetic sample
              </button>
            </div>
          </div>

          {prepared && preview && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                Preview · {preview.summary.sourceName} ({preview.summary.totalRows} rows)
              </div>

              <div className="summary-pills">
                {ORDERED_BUCKETS.map((bucket) => (
                  <span key={bucket} className="summary-pill">
                    {preview.summary.counts[bucket]} {BUCKET_LABELS[bucket]}
                  </span>
                ))}
                <span className="summary-pill">{preview.summary.skipped.length} skipped</span>
                {preview.summary.duplicatesSkipped > 0 && (
                  <span className="summary-pill">
                    {preview.summary.duplicatesSkipped} duplicate
                  </span>
                )}
              </div>

              {prepared.outliers.length > 0 && (
                <div className="outlier-panel">
                  <div className="outlier-panel-head">
                    {prepared.outliers.length}{' '}
                    {prepared.outliers.length === 1
                      ? 'title has an unrecognized type'
                      : 'titles have unrecognized types'}{' '}
                    — choose where to put {prepared.outliers.length === 1 ? 'it' : 'them'} (defaults
                    to Skip):
                  </div>

                  {bulkTypeGroups.length > 0 && (
                    <div className="outlier-bulk-list">
                      {bulkTypeGroups.map((group) => {
                        const bulkValue = resolveBulkAssignmentValue(group, outlierAssignments);
                        return (
                          <div key={group.normalizedType} className="outlier-row">
                            <span className="outlier-meta">
                              Apply to all &ldquo;{group.displayType}&rdquo; ({group.outliers.length})
                            </span>
                            <select
                              className="outlier-select"
                              aria-label={`Apply to all ${group.displayType}`}
                              value={bulkValue}
                              disabled={lockOutlierControls}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === 'mixed') return;
                                setOutlierAssignments((prev) =>
                                  applyBulkOutlierAssignment(
                                    prev,
                                    prepared.outliers,
                                    group.normalizedType,
                                    val as OutlierAssignment
                                  )
                                );
                              }}
                            >
                              {bulkValue === 'mixed' && <option value="mixed">Mixed</option>}
                              <option value="skip">Skip</option>
                              {ORDERED_BUCKETS.map((bucket) => (
                                <option key={bucket} value={bucket}>
                                  {BUCKET_LABELS[bucket]}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="outlier-list">
                    {prepared.outliers.map((outlier) => {
                      const value = outlierAssignments[outlier.imdbId] ?? 'skip';
                      return (
                        <div key={outlier.imdbId} className="outlier-row">
                          <span className="outlier-meta" title={`${outlier.title} (${outlier.titleType})`}>
                            {outlier.title}{' '}
                            <span className="outlier-type">
                              ({outlier.titleType}
                              {outlier.year ? ` · ${outlier.year}` : ''})
                            </span>
                          </span>
                          <select
                            className="outlier-select"
                            aria-label={`Assign ${outlier.title}`}
                            value={value}
                            disabled={lockOutlierControls}
                            onChange={(e) => {
                              const nextVal = e.target.value as OutlierAssignment;
                              setOutlierAssignments((prev) => ({
                                ...prev,
                                [outlier.imdbId]: nextVal,
                              }));
                            }}
                          >
                            <option value="skip">Skip</option>
                            {ORDERED_BUCKETS.map((bucket) => (
                              <option key={bucket} value={bucket}>
                                {BUCKET_LABELS[bucket]}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {progress && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <span>{progress.title ? `Resolving: ${progress.title}` : 'Resolving posters…'}</span>
                <span>
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 100}%`,
                  }}
                />
              </div>
            </div>
          )}

          {doneMessage && (
            <div style={{ fontSize: 12.5, fontWeight: 600, color: '#0d8a55' }}>{doneMessage}</div>
          )}

          {errorMessage && (
            <div role="alert" style={{ fontSize: 12.5, fontWeight: 600, color: '#dc2646' }}>
              {errorMessage}
            </div>
          )}
        </div>

        <div className="modal-foot">
          {doneMessage ? (
            <button type="button" className="btn primary" onClick={onClose}>
              Done
            </button>
          ) : (
            <>
              <button type="button" className="btn outline" onClick={onClose} disabled={importing}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={!preview || totalImportable === 0 || importing}
                onClick={handleImportConfirm}
              >
                {importing
                  ? 'Importing…'
                  : `Import ${totalImportable} ${totalImportable === 1 ? 'title' : 'titles'}`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
