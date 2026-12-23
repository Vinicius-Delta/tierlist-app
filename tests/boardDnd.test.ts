import { describe, expect, it } from 'vitest';
import type { Active, ClientRect, CollisionDetection, DroppableContainer } from '@dnd-kit/core';
import { boardCollisionDetection } from '@/lib/boardDnd';

type CollisionArgs = Parameters<CollisionDetection>[0];

function makeRect(left: number, top: number, width: number, height: number): ClientRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

function makeDroppable(
  id: string,
  type: 'container' | 'item' | 'trash',
  containerId: string
): DroppableContainer {
  return {
    id,
    key: id,
    disabled: false,
    node: { current: null },
    rect: { current: null },
    data: { current: { type, containerId } },
  };
}

function makeActive(id: string, rect: ClientRect): Active {
  return {
    id,
    data: { current: { type: 'item', containerId: 'pool' } },
    rect: { current: { initial: rect, translated: rect } },
  };
}

function buildScenarioArgs(
  activeId: string,
  pointer: { x: number; y: number } | null,
  extraTierItems: Array<{ id: string; tierId: string; rect: ClientRect }> = []
): CollisionArgs {
  const tierIds = ['tier-s', 'tier-a', 'tier-b', 'tier-c', 'tier-d', 'tier-f'];
  const droppableContainers: DroppableContainer[] = [];
  const droppableRects = new Map<string | number, ClientRect>();

  // 6 wide tier strips stacked vertically (y = 107..659, width = 920)
  tierIds.forEach((tierId, idx) => {
    droppableContainers.push(makeDroppable(tierId, 'container', tierId));
    droppableRects.set(tierId, makeRect(137, 107 + idx * 92, 920, 92));
  });

  // Pool panel below (y = 695..855)
  droppableContainers.push(makeDroppable('pool', 'container', 'pool'));
  droppableRects.set('pool', makeRect(0, 695, 1071, 160));

  // Trash button inside the pool header (y = 702..728)
  droppableContainers.push(makeDroppable('trash', 'trash', 'trash'));
  droppableRects.set('trash', makeRect(540, 702, 92, 26));

  // Extra items inside tiers
  for (const item of extraTierItems) {
    droppableContainers.push(makeDroppable(item.id, 'item', item.tierId));
    droppableRects.set(item.id, item.rect);
  }

  // 15 pool cards across the lower pool strip
  for (let i = 0; i < 15; i += 1) {
    const id = `tt000${i + 1}`;
    if (extraTierItems.some((e) => e.id === id)) continue;
    droppableContainers.push(makeDroppable(id, 'item', 'pool'));
    droppableRects.set(id, makeRect(18 + i * 60, 750, 52, 78));
  }

  const collisionRect = pointer
    ? makeRect(pointer.x - 26, pointer.y - 39, 52, 78)
    : makeRect(150, 120, 52, 78);

  return {
    active: makeActive(activeId, collisionRect),
    collisionRect,
    droppableRects,
    droppableContainers,
    pointerCoordinates: pointer,
  };
}

describe('boardCollisionDetection', () => {
  it('targets an empty upper tier row (tier S) over pool cards below', () => {
    const args = buildScenarioArgs('tt0002', { x: 200, y: 150 });
    const collisions = boardCollisionDetection(args);
    expect(collisions[0]?.id).toBe('tier-s');
  });

  it('allows dragging upward past an intermediate tier holding the active card', () => {
    // Active card was temporarily moved into tier-b during onDragOver
    const args = buildScenarioArgs('tt0002', { x: 200, y: 230 }, [
      { id: 'tt0002', tierId: 'tier-b', rect: makeRect(149, 298, 52, 78) },
    ]);
    const collisions = boardCollisionDetection(args);
    expect(collisions[0]?.id).toBe('tier-a');
  });

  it('targets a specific card when hovering over an item in a populated tier, or the tier in empty space', () => {
    const populatedArgs = buildScenarioArgs('tt0002', { x: 170, y: 150 }, [
      { id: 'tt9991', tierId: 'tier-s', rect: makeRect(149, 114, 52, 78) },
      { id: 'tt9992', tierId: 'tier-s', rect: makeRect(209, 114, 52, 78) },
    ]);
    expect(boardCollisionDetection(populatedArgs)[0]?.id).toBe('tt9991');

    const emptySpaceArgs = buildScenarioArgs('tt0002', { x: 450, y: 150 }, [
      { id: 'tt9991', tierId: 'tier-s', rect: makeRect(149, 114, 52, 78) },
      { id: 'tt9992', tierId: 'tier-s', rect: makeRect(209, 114, 52, 78) },
    ]);
    expect(boardCollisionDetection(emptySpaceArgs)[0]?.id).toBe('tier-s');
  });

  it('targets hovered sibling card when reordering horizontally inside the pool', () => {
    const args = buildScenarioArgs('tt0002', { x: 220, y: 785 });
    const collisions = boardCollisionDetection(args);
    expect(collisions[0]?.id).toBe('tt0004');
  });

  it('falls back to nearest container when pointer is over a tier label cell or outside strips', () => {
    // Pointer over Tier S label cell (x = 60 < 137)
    const args = buildScenarioArgs('tt0002', { x: 60, y: 150 });
    const collisions = boardCollisionDetection(args);
    expect(collisions[0]?.id).toBe('tier-s');
  });

  it('supports keyboard dragging when pointerCoordinates is null', () => {
    const args = buildScenarioArgs('tt0002', null);
    const collisions = boardCollisionDetection(args);
    expect(collisions.length).toBeGreaterThan(0);
    expect(collisions[0]?.id).not.toBe('tt0002');
    expect(collisions[0]?.id).not.toBe('trash');
  });

  it('prioritizes the trash droppable over the enclosing pool only when the pointer is inside it', () => {
    // Pointer directly inside the trash button inside the pool header
    const overTrashArgs = buildScenarioArgs('tt0002', { x: 580, y: 715 });
    expect(boardCollisionDetection(overTrashArgs)[0]?.id).toBe('trash');

    // Pointer just above the trash button (overlay rect intersects trash, pointer does not)
    const nearTrashArgs = buildScenarioArgs('tt0002', { x: 580, y: 690 });
    expect(boardCollisionDetection(nearTrashArgs)[0]?.id).not.toBe('trash');

    // Pointer in empty pool header space next to the trash button targets pool, not trash
    const besideTrashArgs = buildScenarioArgs('tt0002', { x: 400, y: 715 });
    expect(boardCollisionDetection(besideTrashArgs)[0]?.id).toBe('pool');
  });
});
