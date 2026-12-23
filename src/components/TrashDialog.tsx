import { useState } from 'react';
import { posterHue } from '@/lib/exportJpg';
import { useLibraryStore } from '@/store/library';
import type { Item, TierList } from '@/types';
import { usePosterUrl } from './Poster';

interface TrashPosterThumbProps {
  item: Item;
}

function TrashPosterThumb({ item }: TrashPosterThumbProps) {
  const posterUrl = usePosterUrl(item.imdbId, item.posterState);
  const hue = posterHue(item.imdbId);

  return (
    <div
      className="trash-item-thumb"
      style={
        posterUrl
          ? undefined
          : {
              background: `linear-gradient(165deg, hsl(${hue} 52% 42%), hsl(${
                (hue + 38) % 360
              } 58% 15%))`,
            }
      }
    >
      {posterUrl ? (
        <img src={posterUrl} alt={item.title} draggable={false} />
      ) : (
        <span>{item.title.slice(0, 2).toUpperCase()}</span>
      )}
    </div>
  );
}

interface TrashDialogProps {
  list: TierList;
  onClose: () => void;
}

export function TrashDialog({ list, onClose }: TrashDialogProps) {
  const restoreTrashedItem = useLibraryStore((s) => s.restoreTrashedItem);
  const deleteTrashedItem = useLibraryStore((s) => s.deleteTrashedItem);
  const emptyTrash = useLibraryStore((s) => s.emptyTrash);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const trash = list.trash ?? [];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel trash-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Trash bin for ${list.name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h3>
            Trash Bin · {list.name}{' '}
            <span className="trash-head-count">({trash.length})</span>
          </h3>
          <button type="button" className="btn outline" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="modal-body">
          {trash.length === 0 ? (
            <p className="trash-empty-state">
              Trash is empty. Titles you remove from this tab appear here so you can restore or
              permanently delete them.
            </p>
          ) : (
            <ul className="trash-list">
              {trash.map((entry) => {
                const { item, fromTierId } = entry;
                const originTier = fromTierId
                  ? list.tiers.find((t) => t.id === fromTierId)
                  : undefined;
                const isConfirming = confirmDeleteId === item.imdbId;

                return (
                  <li key={item.imdbId} className="trash-item-row">
                    <TrashPosterThumb item={item} />

                    <div className="trash-item-info">
                      <div className="trash-item-title">
                        <span>{item.title}</span>
                        {item.year && <span className="trash-item-year">({item.year})</span>}
                      </div>
                      <div className="trash-item-origin">
                        {originTier ? (
                          <>
                            <i
                              className="trash-tier-dot"
                              style={{ background: originTier.color }}
                              aria-hidden="true"
                            />
                            <span>From tier {originTier.label}</span>
                          </>
                        ) : fromTierId ? (
                          <span>Original tier removed · restores to unranked pool</span>
                        ) : (
                          <span>From unranked pool</span>
                        )}
                      </div>
                    </div>

                    <div className="trash-item-actions">
                      {isConfirming ? (
                        <>
                          <span className="trash-confirm-label">Delete forever?</span>
                          <button
                            type="button"
                            className="btn danger"
                            onClick={() => {
                              deleteTrashedItem(list.id, item.imdbId);
                              setConfirmDeleteId(null);
                            }}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="btn outline"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn outline"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setConfirmEmpty(false);
                              restoreTrashedItem(list.id, item.imdbId);
                            }}
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            className="btn danger-outline"
                            onClick={() => {
                              setConfirmEmpty(false);
                              setConfirmDeleteId(item.imdbId);
                            }}
                          >
                            Delete permanently
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="modal-foot">
          {trash.length > 0 && (
            <div className="trash-foot-left">
              {confirmEmpty ? (
                <>
                  <span className="trash-confirm-label">
                    Permanently delete all {trash.length} titles?
                  </span>
                  <button
                    type="button"
                    className="btn danger"
                    onClick={() => {
                      emptyTrash(list.id);
                      setConfirmEmpty(false);
                      setConfirmDeleteId(null);
                    }}
                  >
                    Confirm empty
                  </button>
                  <button
                    type="button"
                    className="btn outline"
                    onClick={() => setConfirmEmpty(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn danger-outline"
                  onClick={() => {
                    setConfirmDeleteId(null);
                    setConfirmEmpty(true);
                  }}
                >
                  Empty trash
                </button>
              )}
            </div>
          )}
          <button type="button" className="btn outline" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
