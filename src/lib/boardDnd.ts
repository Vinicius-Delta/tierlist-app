import {
  closestCenter,
  pointerWithin,
  rectIntersection,
  type Collision,
  type CollisionDetection,
  type DroppableContainer,
} from '@dnd-kit/core';

function isContainerDroppable(container: DroppableContainer | undefined): boolean {
  return container?.data?.current?.type === 'container';
}

function isTrashDroppable(container: DroppableContainer | undefined): boolean {
  return container?.data?.current?.type === 'trash' || container?.id === 'trash';
}

function splitCollisions(
  collisions: Collision[],
  containersById: Map<string | number, DroppableContainer>
): { items: Collision[]; containers: Collision[] } {
  const items: Collision[] = [];
  const containers: Collision[] = [];

  for (const collision of collisions) {
    const droppable =
      (collision.data?.droppableContainer as DroppableContainer | undefined) ??
      containersById.get(collision.id);
    if (isContainerDroppable(droppable)) {
      containers.push(collision);
    } else {
      items.push(collision);
    }
  }

  return { items, containers };
}

function pickClosestItemOrContainer(
  collisions: Collision[],
  containersById: Map<string | number, DroppableContainer>,
  args: Parameters<CollisionDetection>[0]
): Collision[] {
  const { items, containers } = splitCollisions(collisions, containersById);
  if (items.length > 0) {
    if (items.length === 1) return items;
    const itemDroppables = items
      .map((c) => containersById.get(c.id))
      .filter((c): c is DroppableContainer => Boolean(c));
    return itemDroppables.length > 0
      ? closestCenter({ ...args, droppableContainers: itemDroppables })
      : items;
  }
  return containers;
}

/**
 * Pointer-first multi-container collision detection for the tier board.
 * Avoids `closestCorners` corner-distance bias against wide tier rows so cards
 * dragged from the pool reliably target any tier row under the pointer.
 */
export const boardCollisionDetection: CollisionDetection = (args) => {
  const containersById = new Map<string | number, DroppableContainer>();
  for (const container of args.droppableContainers) {
    containersById.set(container.id, container);
  }

  // 1. Prefer droppables directly under the pointer; trash wins over the enclosing pool.
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) {
    const trashCollision = pointerCollisions.find((c) => {
      const droppable =
        (c.data?.droppableContainer as DroppableContainer | undefined) ??
        containersById.get(c.id);
      return isTrashDroppable(droppable);
    });
    if (trashCollision) {
      return [trashCollision];
    }
    return pickClosestItemOrContainer(pointerCollisions, containersById, args);
  }

  // 2. Fallback to intersection with the dragged overlay rect (excluding active item and trash).
  const nonActiveDroppables = args.droppableContainers.filter(
    (c) => c.id !== args.active.id && !isTrashDroppable(c)
  );
  const rectCollisions = rectIntersection({
    ...args,
    droppableContainers: nonActiveDroppables,
  });
  if (rectCollisions.length > 0) {
    return pickClosestItemOrContainer(rectCollisions, containersById, args);
  }

  // 3. Final fallback: nearest container for pointer drags in gaps/label cells,
  // or nearest non-active droppable for keyboard navigation.
  if (args.pointerCoordinates !== null) {
    const containerDroppables = nonActiveDroppables.filter(isContainerDroppable);
    if (containerDroppables.length > 0) {
      return closestCenter({
        ...args,
        droppableContainers: containerDroppables,
      });
    }
  }

  return closestCenter({
    ...args,
    droppableContainers: nonActiveDroppables,
  });
};
