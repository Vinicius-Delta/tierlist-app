import { Fragment, useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { QUICK_SWATCHES, pickContrastInk } from '@/lib/palettes';
import { computeBoardLabelLayout, type FittedLabel } from '@/lib/tierLabelFit';
import { MAX_TIERS, MAX_TIER_LABEL_LEN, MAX_TIER_SUBTITLE_LEN } from '@/store/library';
import type { Item, Tier } from '@/types';
import { SortablePoster } from './Poster';

interface TierRowProps {
  tier: Tier;
  tierIndex: number;
  totalTiers: number;
  fittedLabel?: FittedLabel;
  fittedSubtitleSize?: number;
  itemsMap: Record<string, Item>;
  selectedItemId: string | null;
  onSelectItem: (id: string) => void;
  onRenameTier: (label: string, subtitle?: string) => void;
  onRecolorTier: (color: string) => void;
  onInsertAbove: () => void;
  onInsertBelow: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDeleteTier: () => void;
  onDragReorderTier: (fromIndex: number, toIndex: number) => void;
}

export function TierRow({
  tier,
  tierIndex,
  totalTiers,
  fittedLabel,
  fittedSubtitleSize,
  itemsMap,
  selectedItemId,
  onSelectItem,
  onRenameTier,
  onRecolorTier,
  onInsertAbove,
  onInsertBelow,
  onMoveUp,
  onMoveDown,
  onDeleteTier,
  onDragReorderTier,
}: TierRowProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: tier.id,
    data: { type: 'container', containerId: tier.id },
  });

  const [editing, setEditing] = useState(false);
  const [draftLabel, setDraftLabel] = useState(tier.label);
  const [draftSubtitle, setDraftSubtitle] = useState(tier.subtitle ?? '');
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDragOverRow, setIsDragOverRow] = useState(false);

  const labelInputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftLabel(tier.label);
    setDraftSubtitle(tier.subtitle ?? '');
  }, [tier.label, tier.subtitle]);

  useEffect(() => {
    if (editing) {
      labelInputRef.current?.focus();
      labelInputRef.current?.select();
    }
  }, [editing]);

  useEffect(() => {
    if (!menuOpen) {
      setConfirmDelete(false);
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const ink = pickContrastInk(tier.color);
  const canAddTier = totalTiers < MAX_TIERS;
  const canDeleteTier = totalTiers > 1;

  const commitEdit = () => {
    onRenameTier(draftLabel, draftSubtitle);
    setEditing(false);
  };

  const cancelEdit = () => {
    setDraftLabel(tier.label);
    setDraftSubtitle(tier.subtitle ?? '');
    setEditing(false);
  };

  const fallbackLayout = fittedLabel && fittedSubtitleSize !== undefined
    ? null
    : computeBoardLabelLayout([tier], 'board');
  const labelFit = fittedLabel ?? fallbackLayout!.getFit(tier.label);
  const subtitleFontSize =
    fittedSubtitleSize ?? fallbackLayout!.getSubtitleFontSize(tier.subtitle);

  return (
    <section
      className={`tier-row${isOver ? ' is-over' : ''}`}
      style={isDragOverRow ? { outline: '2px solid var(--accent)', zIndex: 4 } : undefined}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-tier-index')) {
          e.preventDefault();
          setIsDragOverRow(true);
        }
      }}
      onDragLeave={() => setIsDragOverRow(false)}
      onDrop={(e) => {
        setIsDragOverRow(false);
        const raw = e.dataTransfer.getData('application/x-tier-index');
        if (raw !== '') {
          const fromIdx = Number.parseInt(raw, 10);
          if (Number.isFinite(fromIdx) && fromIdx !== tierIndex) {
            onDragReorderTier(fromIdx, tierIndex);
          }
        }
      }}
    >
      <div
        className="tier-label-cell"
        style={{ background: tier.color, color: ink }}
        onDoubleClick={() => {
          setMenuOpen(false);
          setEditing(true);
        }}
        title="Double-click to edit tier label & subtitle"
      >
        <span
          className="tier-drag-handle"
          draggable
          title="Drag to reorder tier"
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-tier-index', String(tierIndex));
            e.dataTransfer.effectAllowed = 'move';
          }}
        >
          ⋮⋮
        </span>

        {editing ? (
          <div
            className="tier-inline-editor"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitEdit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelEdit();
              }
            }}
          >
            <input
              ref={labelInputRef}
              value={draftLabel}
              maxLength={MAX_TIER_LABEL_LEN}
              placeholder="Label"
              aria-label="Tier label"
              onChange={(e) => setDraftLabel(e.target.value)}
            />
            <input
              className="sub-input"
              value={draftSubtitle}
              maxLength={MAX_TIER_SUBTITLE_LEN}
              placeholder="Subtitle (optional)"
              aria-label="Tier subtitle"
              onChange={(e) => setDraftSubtitle(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 4, justifyContent: 'center', marginTop: 2 }}>
              <button
                type="button"
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: 3,
                  background: '#111111',
                  color: '#ffffff',
                }}
                onClick={commitEdit}
              >
                Save
              </button>
              <button
                type="button"
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '2px 6px',
                  borderRadius: 3,
                  background: 'rgba(255,255,255,0.7)',
                  color: '#111111',
                }}
                onClick={cancelEdit}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <span className="tier-code" style={{ fontSize: labelFit.fontSize }}>
              {labelFit.lines.map((line, i) => (
                <Fragment key={i}>
                  {i > 0 && <br />}
                  {line}
                </Fragment>
              ))}
            </span>
            {tier.subtitle && (
              <span className="tier-subtitle" style={{ fontSize: subtitleFontSize }}>
                {tier.subtitle}
              </span>
            )}
          </>
        )}

        <button
          type="button"
          className="tier-menu-btn"
          aria-label={`Tier ${tier.label} options`}
          aria-expanded={menuOpen}
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((prev) => !prev);
          }}
        >
          ···
        </button>

        {menuOpen && (
          <div className="tier-popover" ref={popoverRef} onClick={(e) => e.stopPropagation()}>
            {confirmDelete ? (
              <div style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={{ fontSize: 12, lineHeight: 1.35 }}>
                  <strong>{tier.itemIds.length}</strong>{' '}
                  {tier.itemIds.length === 1 ? 'title' : 'titles'} will go back to the unranked pool.
                </p>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn danger"
                    style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmDelete(false);
                      onDeleteTier();
                    }}
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    className="btn outline"
                    style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="pop-item"
                  onClick={() => {
                    setMenuOpen(false);
                    setEditing(true);
                  }}
                >
                  Edit label &amp; subtitle
                </button>
                <div className="pal-divider" />
                <div className="tier-swatch-grid">
                  {QUICK_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`tier-swatch-btn${
                        tier.color.toLowerCase() === hex.toLowerCase() ? ' active' : ''
                      }`}
                      style={{ background: hex }}
                      aria-label={`Color ${hex}`}
                      onClick={() => onRecolorTier(hex)}
                    />
                  ))}
                </div>
                <label className="tier-custom-color">
                  <span>Custom color</span>
                  <input
                    type="color"
                    value={tier.color}
                    onChange={(e) => onRecolorTier(e.target.value)}
                  />
                </label>
                <div className="pal-divider" />
                <button
                  type="button"
                  className="pop-item"
                  disabled={!canAddTier}
                  onClick={() => {
                    setMenuOpen(false);
                    onInsertAbove();
                  }}
                >
                  Insert tier above
                </button>
                <button
                  type="button"
                  className="pop-item"
                  disabled={!canAddTier}
                  onClick={() => {
                    setMenuOpen(false);
                    onInsertBelow();
                  }}
                >
                  Insert tier below
                </button>
                <button
                  type="button"
                  className="pop-item"
                  disabled={tierIndex === 0}
                  onClick={() => {
                    setMenuOpen(false);
                    onMoveUp();
                  }}
                >
                  Move up
                </button>
                <button
                  type="button"
                  className="pop-item"
                  disabled={tierIndex === totalTiers - 1}
                  onClick={() => {
                    setMenuOpen(false);
                    onMoveDown();
                  }}
                >
                  Move down
                </button>
                <div className="pal-divider" />
                <button
                  type="button"
                  className="pop-item danger"
                  disabled={!canDeleteTier}
                  onClick={() => {
                    if (tier.itemIds.length > 0) {
                      setConfirmDelete(true);
                    } else {
                      setMenuOpen(false);
                      onDeleteTier();
                    }
                  }}
                >
                  Delete tier
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div ref={setNodeRef} className="tier-strip">
        <SortableContext items={tier.itemIds} strategy={rectSortingStrategy}>
          {tier.itemIds.map((id) => {
            const item = itemsMap[id];
            if (!item) return null;
            return (
              <SortablePoster
                key={id}
                item={item}
                containerId={tier.id}
                selected={selectedItemId === id}
                onSelect={onSelectItem}
              />
            );
          })}
        </SortableContext>
        {tier.itemIds.length === 0 && <span className="tier-empty-hint">Drop titles here</span>}
      </div>
    </section>
  );
}
