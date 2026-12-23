import { useCallback, useEffect, useRef, useState } from 'react';
import { api, formatIpcError } from '@/lib/api';
import {
  runLoadBackup,
  runSaveBackup,
  type PendingBackupLoad,
} from '@/lib/backupActions';
import { importImdbCsv } from '@/lib/importCsv';
import {
  DEFAULT_INSPECTOR_WIDTH,
  MIN_INSPECTOR_WIDTH,
  clampInspectorWidth,
  clampPosterScale,
  computeResizedInspectorWidth,
  getMaxInspectorWidth,
  loadLayoutPrefs,
  saveLayoutPrefs,
  type LayoutPrefs,
} from '@/lib/layoutPrefs';
import { getPaletteById } from '@/lib/palettes';
import { SAMPLE_IMDB_CSV } from '@/lib/sampleCsv';
import { initLibraryAutosave, useLibraryStore } from '@/store/library';
import { Board } from './components/Board';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExportDialog } from './components/ExportDialog';
import { AddTitleDialog } from './components/AddTitleDialog';
import { ImportDialog } from './components/ImportDialog';
import { ItemDetail } from './components/ItemDetail';
import { LoadBackupConfirmDialog } from './components/LoadBackupConfirmDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { TabBar } from './components/TabBar';
import { TrashDialog } from './components/TrashDialog';
import { WrappedPreview } from './components/WrappedPreview';

type ModalKind =
  | null
  | 'import'
  | 'settings'
  | 'export-wrapped'
  | 'export-board'
  | 'trash'
  | 'add-title'
  | 'confirm-load-backup';

interface BackupNotice {
  kind: 'success' | 'info' | 'error';
  message: string;
}

function formatTabCountLabel(count: number): string {
  return `${count} tab${count === 1 ? '' : 's'}`;
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  if (!el) return false;
  return Boolean(
    el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable
  );
}

export function shouldTriggerDeleteShortcut(params: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target: EventTarget | null;
  modalOpen: boolean;
  lightboxOpen: boolean;
  viewMode: 'board' | 'wrapped';
  activeId: string | null;
  selectedItemId: string | null;
}): boolean {
  if (params.key !== 'Delete') return false;
  if (params.ctrlKey || params.metaKey || params.altKey) return false;
  if (params.modalOpen || params.lightboxOpen) return false;
  if (params.viewMode !== 'board') return false;
  if (!params.activeId || !params.selectedItemId) return false;
  if (isEditableEventTarget(params.target)) return false;
  return true;
}

export function App() {
  const lists = useLibraryStore((s) => s.lists);
  const order = useLibraryStore((s) => s.order);
  const activeId = useLibraryStore((s) => s.activeId);
  const selectedItemId = useLibraryStore((s) => s.selectedItemId);
  const hydrated = useLibraryStore((s) => s.hydrated);
  const hydrate = useLibraryStore((s) => s.hydrate);
  const setActive = useLibraryStore((s) => s.setActive);
  const closeList = useLibraryStore((s) => s.closeList);
  const addList = useLibraryStore((s) => s.addList);
  const importLists = useLibraryStore((s) => s.importLists);
  const trashItem = useLibraryStore((s) => s.trashItem);

  const [viewMode, setViewMode] = useState<'board' | 'wrapped'>('board');
  const [modal, setModal] = useState<ModalKind>(null);
  const [pendingBackup, setPendingBackup] = useState<PendingBackupLoad | null>(null);
  const [backupNotice, setBackupNotice] = useState<BackupNotice | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [layoutPrefs, setLayoutPrefs] = useState<LayoutPrefs>(() =>
    loadLayoutPrefs(undefined, typeof window !== 'undefined' ? window.innerWidth : undefined)
  );
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const workspaceRef = useRef<HTMLElement>(null);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showBackupNotice = useCallback((notice: BackupNotice) => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setBackupNotice(notice);
    if (notice.kind !== 'error') {
      noticeTimerRef.current = setTimeout(() => {
        setBackupNotice(null);
        noticeTimerRef.current = null;
      }, 4000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const closeModal = useCallback(() => {
    setModal(null);
    setPendingBackup(null);
  }, []);

  const handleSaveBackup = useCallback(async () => {
    const result = await runSaveBackup({
      getLibrary: () => useLibraryStore.getState(),
      saveJson: (library, suggestedName) => api.dialog.saveJson(library, suggestedName),
    });
    if (result.status === 'empty') {
      showBackupNotice({ kind: 'info', message: 'No open tabs to save.' });
    } else if (result.status === 'saved') {
      showBackupNotice({
        kind: 'success',
        message: `Backup saved (${formatTabCountLabel(result.tabCount)}).`,
      });
    } else if (result.status === 'error') {
      showBackupNotice({ kind: 'error', message: result.message });
    }
  }, [showBackupNotice]);

  const handleLoadBackup = useCallback(async () => {
    const result = await runLoadBackup({
      openJson: () => api.dialog.openJson(),
      getCurrentTabCount: () => useLibraryStore.getState().lists.length,
      hydrate,
    });
    if (result.status === 'hydrated') {
      showBackupNotice({
        kind: 'success',
        message: `Loaded ${formatTabCountLabel(result.tabCount)} from ${result.fileName}.`,
      });
    } else if (result.status === 'confirm') {
      setPendingBackup(result.pending);
      setModal('confirm-load-backup');
    } else if (result.status === 'error') {
      showBackupNotice({ kind: 'error', message: result.message });
    }
  }, [hydrate, showBackupNotice]);

  const handleConfirmLoadBackup = useCallback(() => {
    if (!pendingBackup) return;
    const { fileName, library } = pendingBackup;
    hydrate(library);
    setPendingBackup(null);
    setModal(null);
    showBackupNotice({
      kind: 'success',
      message: `Loaded ${formatTabCountLabel(library.lists.length)} from ${fileName}.`,
    });
  }, [hydrate, pendingBackup, showBackupNotice]);

  const getWorkspaceWidth = useCallback(() => {
    const measured = workspaceRef.current?.clientWidth;
    if (measured && measured > 0) return measured;
    return typeof window !== 'undefined' ? window.innerWidth : undefined;
  }, []);

  useEffect(() => {
    saveLayoutPrefs(layoutPrefs);
  }, [layoutPrefs]);

  useEffect(() => {
    const onResize = () => {
      const wsWidth = getWorkspaceWidth();
      setLayoutPrefs((prev) => {
        const clamped = clampInspectorWidth(prev.inspectorWidth, wsWidth);
        return clamped === prev.inspectorWidth ? prev : { ...prev, inspectorWidth: clamped };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [getWorkspaceWidth]);

  const handleSplitterPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const splitter = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startWidth = layoutPrefs.inspectorWidth;

    try {
      splitter.setPointerCapture?.(pointerId);
    } catch {
      // Ignore synthetic events without active pointer
    }
    setIsResizingSplit(true);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const nextWidth = computeResizedInspectorWidth(
        startWidth,
        startX,
        moveEvent.clientX,
        getWorkspaceWidth()
      );
      setLayoutPrefs((prev) =>
        prev.inspectorWidth === nextWidth ? prev : { ...prev, inspectorWidth: nextWidth }
      );
    };

    const stopResizing = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stopResizing);
      window.removeEventListener('pointercancel', stopResizing);
      try {
        if (splitter.hasPointerCapture?.(pointerId)) {
          splitter.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore if already released
      }
      setIsResizingSplit(false);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopResizing);
    window.addEventListener('pointercancel', stopResizing);
  };

  const handleSplitterDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const resetWidth = clampInspectorWidth(DEFAULT_INSPECTOR_WIDTH, getWorkspaceWidth());
    setLayoutPrefs((prev) =>
      prev.inspectorWidth === resetWidth ? prev : { ...prev, inspectorWidth: resetWidth }
    );
  };

  const handleSplitterKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setLayoutPrefs((prev) => ({
        ...prev,
        inspectorWidth: clampInspectorWidth(prev.inspectorWidth + step, getWorkspaceWidth()),
      }));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setLayoutPrefs((prev) => ({
        ...prev,
        inspectorWidth: clampInspectorWidth(prev.inspectorWidth - step, getWorkspaceWidth()),
      }));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setLayoutPrefs((prev) => ({
        ...prev,
        inspectorWidth: clampInspectorWidth(DEFAULT_INSPECTOR_WIDTH, getWorkspaceWidth()),
      }));
    }
  };

  const loadLibrary = useCallback(() => {
    let cancelled = false;
    setLoadError(null);
    void api.library
      .load()
      .then((lib) => {
        if (!cancelled) {
          hydrate(lib);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(formatIpcError(err, 'Failed to load saved library.'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hydrate]);

  useEffect(() => {
    const stopAutosave = initLibraryAutosave();
    const cancelLoad = loadLibrary();
    return () => {
      cancelLoad();
      stopAutosave();
    };
  }, [loadLibrary]);

  useEffect(() => {
    if (!api.onMenuAction) return;
    return api.onMenuAction((action) => {
      if (action === 'settings') setModal('settings');
      if (action === 'import') setModal('import');
      if (action === 'export') {
        if (useLibraryStore.getState().activeId) {
          setModal(viewModeRef.current === 'wrapped' ? 'export-wrapped' : 'export-board');
        }
      }
      if (action === 'save-backup') {
        void handleSaveBackup();
      }
      if (action === 'load-backup') {
        void handleLoadBackup();
      }
    });
  }, [handleSaveBackup, handleLoadBackup]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isEditingText = isEditableEventTarget(e.target);

      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault();
        if (order.length <= 1 || !activeId) return;
        const cur = order.indexOf(activeId);
        const dir = e.shiftKey ? -1 : 1;
        const nextIdx = (cur + dir + order.length) % order.length;
        setActive(order[nextIdx]);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (activeId) closeList(activeId);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        if (activeId) {
          setModal(viewMode === 'wrapped' ? 'export-wrapped' : 'export-board');
        }
      } else if (e.key === 'Escape' && !isEditingText && modal) {
        closeModal();
      } else if (
        shouldTriggerDeleteShortcut({
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          target: e.target,
          modalOpen: Boolean(modal),
          lightboxOpen:
            typeof document !== 'undefined' && Boolean(document.querySelector('.lightbox-backdrop')),
          viewMode,
          activeId,
          selectedItemId,
        })
      ) {
        e.preventDefault();
        if (activeId && selectedItemId) {
          trashItem(activeId, selectedItemId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, activeId, selectedItemId, setActive, closeList, trashItem, viewMode, modal, closeModal]);

  const handlePosterScaleChange = useCallback(
    (next: number | ((prev: number) => number)) => {
      setLayoutPrefs((prev) => {
        const raw = typeof next === 'function' ? next(prev.posterScale) : next;
        const clamped = clampPosterScale(raw);
        return prev.posterScale === clamped ? prev : { ...prev, posterScale: clamped };
      });
    },
    []
  );

  const activeList = lists.find((l) => l.id === activeId) ?? null;
  const activePalette = getPaletteById(activeList?.paletteId);
  const headerSwatches = activeList
    ? activeList.tiers.slice(0, 6).map((t) => t.color)
    : activePalette.colors;

  return (
    <div
      className="app-shell"
      style={
        {
          '--accent': activePalette.accent,
          '--accent-ink':
            activePalette.id === 'heat' || activePalette.id === 'verdict' ? '#ffffff' : '#0e0e0e',
          '--poster-scale': layoutPrefs.posterScale,
        } as React.CSSProperties
      }
    >
      <header className="app-header">
        <div className="brand">
          <span>Tierlist</span>
          <span className="brand-swatches">
            {headerSwatches.map((hex, i) => (
              <i key={`${hex}-${i}`} style={{ background: hex }} />
            ))}
          </span>
        </div>

        <nav className="mode-nav" aria-label="Workspace view">
          <button
            type="button"
            className={viewMode === 'board' ? 'active' : ''}
            onClick={() => setViewMode('board')}
          >
            Tier board
          </button>
          <button
            type="button"
            className={viewMode === 'wrapped' ? 'active' : ''}
            onClick={() => setViewMode('wrapped')}
          >
            Wrapped preview
          </button>
        </nav>

        <div className="header-spacer" />

        <div className="header-actions">
          <button type="button" className="btn dark-ghost" onClick={() => setModal('settings')}>
            Settings
          </button>
          <button type="button" className="btn dark-ghost" onClick={() => setModal('import')}>
            Import CSV
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!activeList}
            onClick={() => setModal(viewMode === 'wrapped' ? 'export-wrapped' : 'export-board')}
          >
            Export JPG
          </button>
        </div>
      </header>

      <TabBar />

      {!hydrated ? (
        <div className="empty-workspace">
          {loadError ? (
            <div className="empty-card">
              <h1>Could not load your library.</h1>
              <p style={{ color: '#dc2646' }}>{loadError}</p>
              <div className="empty-actions">
                <button type="button" className="btn primary" onClick={() => void loadLibrary()}>
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <p style={{ color: 'var(--ink-soft)' }}>Loading library…</p>
          )}
        </div>
      ) : !activeList ? (
        <div className="empty-workspace">
          <div className="empty-card">
            <h1>Import an IMDb list to begin.</h1>
            <p>
              Drop in an official IMDb CSV export (Watchlist, List, or Ratings). Titles split
              automatically into <strong>Movies</strong>, <strong>Animations</strong>,{' '}
              <strong>TV Shows</strong>, and <strong>Video Games</strong> tabs, posters load from
              TMDB, and everything autosaves locally.
            </p>
            <div className="empty-actions">
              <button type="button" className="btn primary" onClick={() => setModal('import')}>
                Import IMDb CSV
              </button>
              <button type="button" className="btn outline" onClick={() => addList('My Tier List')}>
                Create blank tier list
              </button>
              <button
                type="button"
                className="btn outline"
                onClick={() => {
                  const res = importImdbCsv(SAMPLE_IMDB_CSV, 'Synthetic Watchlist.csv');
                  importLists(res.lists);
                }}
              >
                Try synthetic sample
              </button>
            </div>
          </div>
        </div>
      ) : viewMode === 'wrapped' ? (
        <ErrorBoundary panel label="Wrapped Preview">
          <WrappedPreview
            list={activeList}
            onExportWrapped={() => setModal('export-wrapped')}
          />
        </ErrorBoundary>
      ) : (
        <main
          ref={workspaceRef}
          className={`workspace${isResizingSplit ? ' is-resizing' : ''}`}
          style={{
            gridTemplateColumns: `minmax(0, 1fr) 6px ${layoutPrefs.inspectorWidth}px`,
          }}
        >
          <ErrorBoundary panel label="Tier Board">
            <Board
              list={activeList}
              posterScale={layoutPrefs.posterScale}
              onPosterScaleChange={handlePosterScaleChange}
              onOpenTrash={() => setModal('trash')}
              onAddTitle={() => setModal('add-title')}
            />
          </ErrorBoundary>
          <div
            className={`workspace-splitter${isResizingSplit ? ' active' : ''}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector panel"
            aria-valuemin={MIN_INSPECTOR_WIDTH}
            aria-valuemax={getMaxInspectorWidth(getWorkspaceWidth())}
            aria-valuenow={layoutPrefs.inspectorWidth}
            tabIndex={0}
            title="Drag to resize inspector · Double-click to reset"
            onPointerDown={handleSplitterPointerDown}
            onDoubleClick={handleSplitterDoubleClick}
            onKeyDown={handleSplitterKeyDown}
          />
          <ErrorBoundary panel label="Title Inspector">
            <ItemDetail list={activeList} />
          </ErrorBoundary>
        </main>
      )}

      {modal === 'import' && (
        <ImportDialog
          onClose={() => setModal(null)}
          onOpenSettings={() => setModal('settings')}
        />
      )}

      {modal === 'settings' && <SettingsDialog onClose={() => setModal(null)} />}

      {(modal === 'export-wrapped' || modal === 'export-board') && activeList && (
        <ExportDialog
          list={activeList}
          initialMode={modal === 'export-wrapped' ? 'wrapped' : 'board'}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'add-title' && activeList && (
        <AddTitleDialog
          list={activeList}
          onClose={() => setModal(null)}
          onOpenSettings={() => setModal('settings')}
        />
      )}

      {modal === 'trash' && activeList && (
        <TrashDialog list={activeList} onClose={() => setModal(null)} />
      )}

      {modal === 'confirm-load-backup' && pendingBackup && (
        <LoadBackupConfirmDialog
          fileName={pendingBackup.fileName}
          currentTabCount={lists.length}
          incomingTabCount={pendingBackup.library.lists.length}
          onCancel={closeModal}
          onConfirm={handleConfirmLoadBackup}
        />
      )}

      {backupNotice && (
        <div
          className={`backup-toast ${backupNotice.kind}`}
          role={backupNotice.kind === 'error' ? 'alert' : 'status'}
          aria-live={backupNotice.kind === 'error' ? 'assertive' : 'polite'}
        >
          <span>{backupNotice.message}</span>
          <button
            type="button"
            className="backup-toast-close"
            aria-label="Dismiss notification"
            onClick={() => setBackupNotice(null)}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
export default App;
