import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { boardCollisionDetection } from '@/lib/boardDnd';
import { computeBoardLabelLayout } from '@/lib/tierLabelFit';
import { MAX_TIERS, useLibraryStore } from '@/store/library';
import type { TierList } from '@/types';
import { Pool } from './Pool';
import { PosterVisual } from './Poster';
import { TierRow } from './TierRow';

interface BoardProps {
  list: TierList;
  posterScale?: number;
  onPosterScaleChange?: (scale: number | ((prev: number) => number)) => void;
  onOpenTrash?: () => void;
  onAddTitle?: () => void;
}

function findItemContainer(list: TierList, itemId: string): string | null {
  if (list.pool.includes(itemId)) return 'pool';
  for (const tier of list.tiers) {
    if (tier.itemIds.includes(itemId)) return tier.id;
  }
  return null;
}

function resolveOverContainer(list: TierList, overId: string): {
  containerId: string;
  index?: number;
} | null {
  if (overId === 'pool') {
    return { containerId: 'pool', index: list.pool.length };
  }
  const directTier = list.tiers.find((t) => t.id === overId);
  if (directTier) {
    return { containerId: directTier.id, index: directTier.itemIds.length };
  }
  const poolIdx = list.pool.indexOf(overId);
  if (poolIdx !== -1) {
    return { containerId: 'pool', index: poolIdx };
  }
  for (const tier of list.tiers) {
    const idx = tier.itemIds.indexOf(overId);
    if (idx !== -1) {
      return { containerId: tier.id, index: idx };
    }
  }
  return null;
}

export function resolveBoardDragAction(
  phase: 'over' | 'end',
  activeId: string,
  overId: string | null
): 'ignore' | 'trash' | 'move' {
  if (!overId || activeId === overId) return 'ignore';
  if (overId === 'trash') return phase === 'end' ? 'trash' : 'ignore';
  return 'move';
}

export function Board({ list, posterScale = 1, onPosterScaleChange, onOpenTrash, onAddTitle }: BoardProps) {
  const selectedItemId = useLibraryStore((s) => s.selectedItemId);
  const setSelectedItem = useLibraryStore((s) => s.setSelectedItem);
  const moveItem = useLibraryStore((s) => s.moveItem);
  const trashItem = useLibraryStore((s) => s.trashItem);
  const renameTier = useLibraryStore((s) => s.renameTier);
  const recolorTier = useLibraryStore((s) => s.recolorTier);
  const addTier = useLibraryStore((s) => s.addTier);
  const removeTier = useLibraryStore((s) => s.removeTier);
  const reorderTiers = useLibraryStore((s) => s.reorderTiers);

  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    setActiveDragId(id);
    setSelectedItem(id);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    const activeId = String(active.id);
    const overId = over ? String(over.id) : null;
    if (resolveBoardDragAction('over', activeId, overId) !== 'move' || !overId) return;

    const currentList = useLibraryStore.getState().lists.find((l) => l.id === list.id);
    if (!currentList) return;

    const fromContainer = findItemContainer(currentList, activeId);
    const target = resolveOverContainer(currentList, overId);
    if (!fromContainer || !target) return;

    if (fromContainer !== target.containerId) {
      moveItem(list.id, activeId, target.containerId, target.index);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    const activeId = String(active.id);
    const overId = over ? String(over.id) : null;
    const action = resolveBoardDragAction('end', activeId, overId);
    if (action === 'ignore' || !overId) return;

    if (action === 'trash') {
      trashItem(list.id, activeId);
      return;
    }

    const currentList = useLibraryStore.getState().lists.find((l) => l.id === list.id);
    if (!currentList) return;

    const fromContainer = findItemContainer(currentList, activeId);
    const target = resolveOverContainer(currentList, overId);
    if (!fromContainer || !target) return;

    moveItem(list.id, activeId, target.containerId, target.index);
  };

  const activeDragItem = activeDragId ? list.items[activeDragId] : null;
  const labelLayout = useMemo(() => computeBoardLabelLayout(list.tiers, 'board'), [list.tiers]);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={boardCollisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveDragId(null)}
    >
      <div className="board-column">
        <div className="tiers-scroll">
          <div
            className="board-frame"
            style={{ '--tier-label-col-w': `${labelLayout.colWidth}px` } as React.CSSProperties}
          >
            {list.tiers.map((tier, idx) => (
              <TierRow
                key={tier.id}
                tier={tier}
                tierIndex={idx}
                totalTiers={list.tiers.length}
                fittedLabel={labelLayout.getFit(tier.label)}
                fittedSubtitleSize={labelLayout.getSubtitleFontSize(tier.subtitle)}
                itemsMap={list.items}
                selectedItemId={selectedItemId}
                onSelectItem={setSelectedItem}
                onRenameTier={(label, subtitle) => renameTier(list.id, tier.id, label, subtitle)}
                onRecolorTier={(color) => recolorTier(list.id, tier.id, color)}
                onInsertAbove={() => addTier(list.id, idx)}
                onInsertBelow={() => addTier(list.id, idx + 1)}
                onMoveUp={() => reorderTiers(list.id, idx, idx - 1)}
                onMoveDown={() => reorderTiers(list.id, idx, idx + 1)}
                onDeleteTier={() => removeTier(list.id, tier.id)}
                onDragReorderTier={(from, to) => reorderTiers(list.id, from, to)}
              />
            ))}
          </div>

          {list.tiers.length < MAX_TIERS && (
            <button
              type="button"
              className="add-tier-btn"
              onClick={() => addTier(list.id, list.tiers.length)}
            >
              + Add tier
            </button>
          )}
        </div>

        <Pool
          poolIds={list.pool}
          itemsMap={list.items}
          selectedItemId={selectedItemId}
          onSelectItem={setSelectedItem}
          posterScale={posterScale}
          onPosterScaleChange={onPosterScaleChange}
          trashCount={(list.trash ?? []).length}
          onOpenTrash={onOpenTrash}
          onAddTitle={onAddTitle}
        />
      </div>

      <DragOverlay>
        {activeDragItem ? <PosterVisual item={activeDragItem} isOverlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}
