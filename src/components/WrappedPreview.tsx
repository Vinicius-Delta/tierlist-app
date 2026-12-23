import { useEffect, useMemo, useState } from 'react';
import { buildDefaultWrappedConfigs, renderWrappedCardCanvas } from '@/lib/exportJpg';
import { computeWrappedStats } from '@/lib/wrappedStats';
import type { TierList } from '@/types';

interface WrappedPreviewProps {
  list: TierList;
  onExportWrapped: () => void;
}

export function WrappedPreview({ list, onExportWrapped }: WrappedPreviewProps) {
  const stats = useMemo(() => computeWrappedStats(list), [list]);
  const configs = useMemo(() => buildDefaultWrappedConfigs(list, stats), [list, stats]);
  const eligible = useMemo(() => configs.filter((c) => c.eligible), [configs]);
  const [previews, setPreviews] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    setPreviews({});
    void Promise.all(
      eligible.map(async (cfg, idx) => {
        const canvas = await renderWrappedCardCanvas(list, stats, cfg, idx + 1, eligible.length);
        if (cancelled) return;
        const url = canvas.toDataURL('image/jpeg', 0.85);
        if (!cancelled) {
          setPreviews((prev) => ({ ...prev, [cfg.id]: url }));
        }
      })
    );
    return () => {
      cancelled = true;
    };
  }, [list, stats, eligible]);

  return (
    <div className="wrapped-workspace">
      <div className="wrapped-toolbar">
        <div>
          <h2>Wrapped Story Preview · {list.name}</h2>
          <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
            {stats.rankedCount} ranked titles · {eligible.length} of 5 cards active
            {stats.rankedCount < 8
              ? ' (rank at least 8 titles to unlock Hot Take and Your Taste cards)'
              : ''}
          </p>
        </div>
        <button type="button" className="btn primary" onClick={onExportWrapped}>
          Export Wrapped JPGs
        </button>
      </div>

      {eligible.length === 0 ? (
        <div className="empty-card">
          <h1>Rank a few titles first</h1>
          <p>
            Move at least one title into a tier on the board to generate your Wrapped story cards.
          </p>
        </div>
      ) : (
        <div className="wrapped-cards-grid">
          {eligible.map((cfg, idx) => (
            <div key={cfg.id} className="wrapped-card-frame">
              {previews[cfg.id] ? (
                <img src={previews[cfg.id]} alt={cfg.title} />
              ) : (
                <div
                  style={{
                    width: '100%',
                    aspectRatio: '9 / 16',
                    borderRadius: 6,
                    background: 'var(--bg-paper)',
                    border: '1px solid var(--border-soft)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--ink-soft)',
                    fontSize: 12,
                  }}
                >
                  Rendering…
                </div>
              )}
              <div className="wrapped-card-meta">
                <span>{cfg.title}</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink-soft)' }}>
                  {idx + 1} / {eligible.length}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
