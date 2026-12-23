import { useEffect, useRef, useState } from 'react';
import { PALETTE_PRESETS, getPaletteById } from '@/lib/palettes';
import { useLibraryStore } from '@/store/library';

export function TabBar() {
  const lists = useLibraryStore((s) => s.lists);
  const order = useLibraryStore((s) => s.order);
  const activeId = useLibraryStore((s) => s.activeId);
  const saveStatus = useLibraryStore((s) => s.saveStatus);
  const setActive = useLibraryStore((s) => s.setActive);
  const addList = useLibraryStore((s) => s.addList);
  const renameList = useLibraryStore((s) => s.renameList);
  const closeList = useLibraryStore((s) => s.closeList);
  const reorderTabs = useLibraryStore((s) => s.reorderTabs);
  const applyPalette = useLibraryStore((s) => s.applyPalette);
  const resetTiers = useLibraryStore((s) => s.resetTiers);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [paletteMenuOpen, setPaletteMenuOpen] = useState(false);

  const renameInputRef = useRef<HTMLInputElement>(null);
  const palMenuRef = useRef<HTMLDivElement>(null);

  const orderedLists = order
    .map((id) => lists.find((l) => l.id === id))
    .filter((l): l is NonNullable<typeof l> => Boolean(l));

  const activeList = lists.find((l) => l.id === activeId) ?? null;
  const activePalette = getPaletteById(activeList?.paletteId);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  useEffect(() => {
    if (!paletteMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (palMenuRef.current && !palMenuRef.current.contains(e.target as Node)) {
        setPaletteMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [paletteMenuOpen]);

  const commitRename = () => {
    if (renamingId) {
      renameList(renamingId, draftName);
      setRenamingId(null);
    }
  };

  const saveLabel =
    saveStatus === 'saving'
      ? 'Saving…'
      : saveStatus === 'error'
        ? 'Save error'
        : 'Autosaved';

  return (
    <div className="tabs-bar">
      <div className="tabs-scroll">
        {orderedLists.map((list, idx) => {
          const isActive = list.id === activeId;
          const totalCount = Object.keys(list.items).length;
          const dotColor =
            list.bucket === 'animations'
              ? list.tiers[3]?.color ?? '#4646ff'
              : list.bucket === 'tv'
                ? list.tiers[4]?.color ?? '#2bb8ad'
                : list.bucket === 'games'
                  ? list.tiers[1]?.color ?? '#dfb422'
                  : list.tiers[0]?.color ?? '#ff5c1a';

          return (
            <div
              key={list.id}
              className={`tab-item${isActive ? ' active' : ''}`}
              draggable={renamingId !== list.id}
              onClick={() => setActive(list.id)}
              onDoubleClick={() => {
                setRenamingId(list.id);
                setDraftName(list.name);
              }}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-tab-index', String(idx));
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('application/x-tab-index')) {
                  e.preventDefault();
                }
              }}
              onDrop={(e) => {
                const raw = e.dataTransfer.getData('application/x-tab-index');
                if (raw !== '') {
                  const fromIdx = Number.parseInt(raw, 10);
                  if (Number.isFinite(fromIdx) && fromIdx !== idx) {
                    reorderTabs(fromIdx, idx);
                  }
                }
              }}
              title="Click to switch · Double-click to rename · Drag to reorder"
            >
              <i className="tab-dot" style={{ background: dotColor }} />
              {renamingId === list.id ? (
                <input
                  ref={renameInputRef}
                  className="tab-rename-input"
                  value={draftName}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                />
              ) : (
                <span className="tab-label">{list.name}</span>
              )}
              <em className="tab-count">{totalCount}</em>
              <button
                type="button"
                className="tab-close"
                aria-label={`Close ${list.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeList(list.id);
                }}
              >
                ×
              </button>
            </div>
          );
        })}

        <button
          type="button"
          className="tab-add"
          title="New blank tier list"
          aria-label="Add new tier list tab"
          onClick={() => addList()}
        >
          +
        </button>
      </div>

      <div className="tab-right">
        {activeList && (
          <div className="palette-picker" ref={palMenuRef}>
            <button
              type="button"
              className="pal-btn"
              onClick={() => setPaletteMenuOpen((p) => !p)}
              aria-expanded={paletteMenuOpen}
            >
              <span className="pal-dots">
                {activeList.tiers.slice(0, 6).map((t) => (
                  <i key={t.id} style={{ background: t.color }} />
                ))}
              </span>
              <span>Palette: {activePalette.shortName}</span>
              <span>▾</span>
            </button>

            {paletteMenuOpen && (
              <div className="pal-menu">
                {PALETTE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`pal-option${activeList.paletteId === preset.id ? ' active' : ''}`}
                    onClick={() => {
                      applyPalette(activeList.id, preset.id);
                      setPaletteMenuOpen(false);
                    }}
                  >
                    <span>{preset.name}</span>
                    <span className="pal-dots">
                      {preset.colors.map((hex) => (
                        <i key={hex} style={{ background: hex }} />
                      ))}
                    </span>
                  </button>
                ))}
                <div className="pal-divider" />
                <button
                  type="button"
                  className="pal-option"
                  onClick={() => {
                    resetTiers(activeList.id);
                    setPaletteMenuOpen(false);
                  }}
                >
                  <span>Reset tiers to S–F defaults</span>
                </button>
              </div>
            )}
          </div>
        )}

        <span className={`autosave-badge${saveStatus === 'error' ? ' error' : ''}`}>
          {saveLabel}
        </span>
      </div>
    </div>
  );
}
