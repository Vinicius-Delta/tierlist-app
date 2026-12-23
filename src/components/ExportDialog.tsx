import { useEffect, useMemo, useState } from 'react';
import { api, formatIpcError } from '@/lib/api';
import {
  buildDefaultWrappedConfigs,
  buildWrappedJpgSet,
  canvasToJpgBytes,
  renderFullBoardCanvas,
  renderWrappedCardCanvas,
  type FullBoardExportOptions,
  type WrappedCardConfig,
} from '@/lib/exportJpg';
import { computeWrappedStats } from '@/lib/wrappedStats';
import type { TierList } from '@/types';

interface ExportDialogProps {
  list: TierList;
  initialMode?: 'wrapped' | 'board';
  onClose: () => void;
}

export function ExportDialog({ list, initialMode = 'wrapped', onClose }: ExportDialogProps) {
  const [mode, setMode] = useState<'wrapped' | 'board'>(initialMode);
  const [boardOpts, setBoardOpts] = useState<FullBoardExportOptions>({
    includeSubtitles: true,
    includeCaptions: false,
    includePool: false,
    includeFooter: true,
  });

  const stats = useMemo(() => computeWrappedStats(list), [list]);
  const [cards, setCards] = useState<WrappedCardConfig[]>(() =>
    buildDefaultWrappedConfigs(list, stats)
  );
  const [selectedCardId, setSelectedCardId] = useState<WrappedCardConfig['id']>('c1');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setCards(buildDefaultWrappedConfigs(list, stats));
  }, [list, stats]);

  useEffect(() => {
    let cancelled = false;

    const renderPreview = async () => {
      try {
        let canvas: HTMLCanvasElement;
        if (mode === 'board') {
          canvas = await renderFullBoardCanvas(list, boardOpts);
        } else {
          const activeCards = cards.filter((c) => c.enabled && c.eligible);
          const target =
            cards.find((c) => c.id === selectedCardId) ?? activeCards[0] ?? cards[0];
          const pos = Math.max(1, activeCards.findIndex((c) => c.id === target.id) + 1);
          canvas = await renderWrappedCardCanvas(
            list,
            stats,
            target,
            pos,
            Math.max(1, activeCards.length)
          );
        }
        if (cancelled) return;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        if (!cancelled) setPreviewUrl(dataUrl);
      } catch {
        if (!cancelled) setPreviewUrl(null);
      }
    };

    void renderPreview();
    return () => {
      cancelled = true;
    };
  }, [mode, list, boardOpts, cards, selectedCardId, stats]);

  const activeWrappedCount = cards.filter((c) => c.enabled && c.eligible).length;

  const handleExport = async () => {
    setExporting(true);
    setResultMsg(null);
    setErrorMsg(null);
    try {
      if (mode === 'board') {
        const canvas = await renderFullBoardCanvas(list, boardOpts);
        const bytes = await canvasToJpgBytes(canvas, 0.92);
        const slug = list.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const res = await api.dialog.saveJpg(bytes, `${slug || 'tierlist'}-board.jpg`);
        if (res.savedPath) {
          setResultMsg(`Saved Full Board JPG to ${res.savedPath}`);
        }
      } else {
        const files = await buildWrappedJpgSet(list, stats, cards);
        if (files.length === 0) return;
        const slug = list.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const res = await api.dialog.saveJpgSet(files, `${slug || 'tierlist'}-wrapped`);
        if (res.savedPaths.length > 0) {
          setResultMsg(`Exported ${res.savedPaths.length} Wrapped JPGs.`);
        }
      }
    } catch (err) {
      setErrorMsg(formatIpcError(err, 'Failed to export JPG.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => (!exporting ? onClose() : undefined)}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>Export JPG · {list.name}</h3>
          <button type="button" className="btn outline" onClick={onClose} disabled={exporting}>
            Close
          </button>
        </div>

        <div className="modal-body">
          <div className="export-tabs">
            <button
              type="button"
              className={`export-tab-btn${mode === 'wrapped' ? ' active' : ''}`}
              onClick={() => setMode('wrapped')}
            >
              Wrapped Story Set (1080×1920)
            </button>
            <button
              type="button"
              className={`export-tab-btn${mode === 'board' ? ' active' : ''}`}
              onClick={() => setMode('board')}
            >
              Full Board JPG
            </button>
          </div>

          <div className="export-layout">
            <div className="export-controls">
              {mode === 'board' ? (
                <>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={boardOpts.includeSubtitles}
                      onChange={(e) =>
                        setBoardOpts((o) => ({ ...o, includeSubtitles: e.target.checked }))
                      }
                    />
                    Show tier subtitles
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={boardOpts.includeCaptions}
                      onChange={(e) =>
                        setBoardOpts((o) => ({ ...o, includeCaptions: e.target.checked }))
                      }
                    />
                    Title captions under posters
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={boardOpts.includePool}
                      onChange={(e) =>
                        setBoardOpts((o) => ({ ...o, includePool: e.target.checked }))
                      }
                    />
                    Include unranked pool ({list.pool.length})
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={boardOpts.includeFooter}
                      onChange={(e) =>
                        setBoardOpts((o) => ({ ...o, includeFooter: e.target.checked }))
                      }
                    />
                    Footer credit
                  </label>
                </>
              ) : (
                <div className="wrapped-edit-list">
                  {cards.map((card) => (
                    <div
                      key={card.id}
                      className="wrapped-edit-item"
                      style={
                        selectedCardId === card.id
                          ? { borderColor: 'var(--ink)', background: '#ffffff' }
                          : undefined
                      }
                      onClick={() => setSelectedCardId(card.id)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            disabled={!card.eligible}
                            checked={card.enabled && card.eligible}
                            onChange={(e) =>
                              setCards((prev) =>
                                prev.map((c) =>
                                  c.id === card.id ? { ...c, enabled: e.target.checked } : c
                                )
                              )
                            }
                          />
                          <span style={{ fontWeight: 700 }}>{card.title}</span>
                        </label>
                        {!card.eligible && (
                          <span style={{ fontSize: 10.5, color: 'var(--ink-soft)' }}>Skipped</span>
                        )}
                      </div>

                      {!card.eligible && card.ineligibleReason && (
                        <p style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
                          {card.ineligibleReason}
                        </p>
                      )}

                      {card.eligible && card.enabled && selectedCardId === card.id && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                          <input
                            className="text-input"
                            style={{ padding: '4px 8px', fontSize: 12 }}
                            value={card.headline.replace(/\n/g, ' / ')}
                            aria-label={`${card.title} headline`}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\s*\/\s*/g, '\n');
                              setCards((prev) =>
                                prev.map((c) => (c.id === card.id ? { ...c, headline: val } : c))
                              );
                            }}
                          />
                          <input
                            className="text-input"
                            style={{ padding: '4px 8px', fontSize: 11.5 }}
                            value={card.subcopy}
                            aria-label={`${card.title} support line`}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCards((prev) =>
                                prev.map((c) => (c.id === card.id ? { ...c, subcopy: val } : c))
                              );
                            }}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {resultMsg && (
                <div style={{ fontSize: 12, fontWeight: 600, color: '#0d8a55' }}>{resultMsg}</div>
              )}

              {errorMsg && (
                <div role="alert" style={{ fontSize: 12, fontWeight: 600, color: '#dc2646' }}>
                  {errorMsg}
                </div>
              )}
            </div>

            <div className="export-preview-pane">
              {previewUrl ? (
                <img src={previewUrl} alt="Export preview" />
              ) : (
                <span style={{ color: 'var(--ink-soft)' }}>Rendering preview…</span>
              )}
            </div>
          </div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn outline" onClick={onClose} disabled={exporting}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={exporting || (mode === 'wrapped' && activeWrappedCount === 0)}
            onClick={handleExport}
          >
            {exporting
              ? 'Exporting…'
              : mode === 'board'
                ? 'Export Full Board JPG'
                : `Export ${activeWrappedCount} Wrapped ${activeWrappedCount === 1 ? 'JPG' : 'JPGs'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
