import { create } from 'zustand';
import {
  buildEmptyItem,
  buildItemFromSgdbResult,
  buildItemFromTmdbResult,
  newManualUuid,
  resolveTmdbItemId,
  type AddItemStatus,
} from '@/lib/addTitle';
import { sgdbSyntheticId } from '../../shared/sgdb';
import { api } from '@/lib/api';
import {
  DEFAULT_TIER_SPECS,
  createDefaultTiers,
  getPaletteById,
  mapPaletteColors,
} from '@/lib/palettes';
import type {
  Bucket,
  Item,
  Library,
  PosterState,
  SgdbSearchResult,
  Tier,
  TierList,
  TmdbIdentity,
  TmdbSearchResult,
  TrashedItem,
} from '@/types';

export const MAX_TIERS = 12;
export const MAX_TIER_LABEL_LEN = 16;
export const MAX_TIER_SUBTITLE_LEN = 32;

function cloneListUpdated(list: TierList, patch: Partial<TierList>): TierList {
  return {
    ...list,
    ...patch,
    updatedAt: Date.now(),
  };
}

/**
 * Pure helper to move an item between tiers and/or the unranked pool within one TierList.
 */
export function moveItemInList(
  list: TierList,
  itemId: string,
  toContainer: string,
  targetIndex?: number
): TierList {
  if (!list.items[itemId]) return list;

  const isTargetPool = toContainer === 'pool';
  const targetTierExists = !isTargetPool && list.tiers.some((t) => t.id === toContainer);
  if (!isTargetPool && !targetTierExists) return list;

  const nextPool = list.pool.filter((id) => id !== itemId);
  const nextTiers = list.tiers.map((tier) => ({
    ...tier,
    itemIds: tier.itemIds.filter((id) => id !== itemId),
  }));

  if (isTargetPool) {
    const idx =
      targetIndex === undefined
        ? nextPool.length
        : Math.max(0, Math.min(nextPool.length, targetIndex));
    nextPool.splice(idx, 0, itemId);
  } else {
    const tier = nextTiers.find((t) => t.id === toContainer);
    if (!tier) return list;
    const idx =
      targetIndex === undefined
        ? tier.itemIds.length
        : Math.max(0, Math.min(tier.itemIds.length, targetIndex));
    tier.itemIds.splice(idx, 0, itemId);
  }

  return cloneListUpdated(list, {
    tiers: nextTiers,
    pool: nextPool,
  });
}

/**
 * Pure helper to move an item from one TierList tab to another TierList's unranked pool.
 */
export function moveItemBetweenLists(
  lists: TierList[],
  fromListId: string,
  itemId: string,
  toListId: string
): TierList[] {
  if (fromListId === toListId) return lists;

  const fromList = lists.find((l) => l.id === fromListId);
  const toList = lists.find((l) => l.id === toListId);
  if (!fromList || !toList) return lists;

  const item = fromList.items[itemId];
  if (!item) return lists;

  const now = Date.now();
  return lists.map((list) => {
    if (list.id === fromListId) {
      const restItems = { ...list.items };
      delete restItems[itemId];
      return {
        ...list,
        items: restItems,
        tiers: list.tiers.map((t) => ({
          ...t,
          itemIds: t.itemIds.filter((id) => id !== itemId),
        })),
        pool: list.pool.filter((id) => id !== itemId),
        updatedAt: now,
      };
    }
    if (list.id === toListId) {
      const alreadyInPool = list.pool.includes(itemId);
      const alreadyInTier = list.tiers.some((t) => t.itemIds.includes(itemId));
      return {
        ...list,
        items: { ...list.items, [itemId]: item },
        pool: alreadyInPool || alreadyInTier ? list.pool : [itemId, ...list.pool],
        updatedAt: now,
      };
    }
    return list;
  });
}

export function reorderArray<T>(arr: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= arr.length ||
    toIndex < 0 ||
    toIndex >= arr.length ||
    fromIndex === toIndex
  ) {
    return [...arr];
  }
  const copy = [...arr];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

/**
 * Pure helper to move an item from a tier or the unranked pool into a list's per-tab trash bin.
 */
export function trashItemInList(list: TierList, itemId: string, removedAt = Date.now()): TierList {
  const item = list.items[itemId];
  if (!item) return list;

  const fromTierId = list.tiers.find((t) => t.itemIds.includes(itemId))?.id;
  const restItems = { ...list.items };
  delete restItems[itemId];

  const entry: TrashedItem = {
    item,
    removedAt,
    ...(fromTierId ? { fromTierId } : {}),
  };

  const existingTrash = list.trash ?? [];
  const nextTrash = [entry, ...existingTrash.filter((t) => t.item.imdbId !== itemId)];

  return cloneListUpdated(list, {
    items: restItems,
    tiers: list.tiers.map((t) => ({
      ...t,
      itemIds: t.itemIds.filter((id) => id !== itemId),
    })),
    pool: list.pool.filter((id) => id !== itemId),
    trash: nextTrash,
  });
}

/**
 * Pure helper to restore a trashed item back to its previous tier (if it still exists) or the pool.
 */
export function restoreTrashedItemInList(list: TierList, itemId: string): TierList {
  const existingTrash = list.trash ?? [];
  const entry = existingTrash.find((t) => t.item.imdbId === itemId);
  if (!entry) return list;

  const nextTrash = existingTrash.filter((t) => t.item.imdbId !== itemId);
  const nextItems = { ...list.items, [itemId]: entry.item };

  const targetTier = entry.fromTierId
    ? list.tiers.find((t) => t.id === entry.fromTierId)
    : undefined;
  const alreadyInTier = list.tiers.some((t) => t.itemIds.includes(itemId));
  const alreadyInPool = list.pool.includes(itemId);

  if (targetTier) {
    const nextTiers = list.tiers.map((t) =>
      t.id === targetTier.id && !t.itemIds.includes(itemId)
        ? { ...t, itemIds: [...t.itemIds, itemId] }
        : t
    );
    return cloneListUpdated(list, {
      items: nextItems,
      tiers: nextTiers,
      trash: nextTrash,
    });
  }

  return cloneListUpdated(list, {
    items: nextItems,
    pool: alreadyInPool || alreadyInTier ? list.pool : [itemId, ...list.pool],
    trash: nextTrash,
  });
}

export interface AddItemOutcome {
  status: AddItemStatus;
  list: TierList;
}

/**
 * Pure helper that adds an item to a list's pool, unless its id already exists in the list
 * (duplicate) or sits in the list's trash (offer to restore it instead).
 */
export function addItemToPoolInList(list: TierList, item: Item, now = Date.now()): AddItemOutcome {
  if (list.items[item.imdbId]) {
    return { status: 'duplicate', list };
  }
  if ((list.trash ?? []).some((t) => t.item.imdbId === item.imdbId)) {
    return { status: 'trashed', list };
  }
  return {
    status: 'added',
    list: {
      ...list,
      items: { ...list.items, [item.imdbId]: item },
      pool: [item.imdbId, ...list.pool],
      updatedAt: now,
    },
  };
}

export interface AddTitleResult {
  status: AddItemStatus;
  itemId: string;
  posterBytes?: Uint8Array;
}

/**
 * Pure helper to permanently delete a single item from a list's trash bin.
 */
export function deleteTrashedItemInList(list: TierList, itemId: string): TierList {
  const existingTrash = list.trash ?? [];
  const nextTrash = existingTrash.filter((t) => t.item.imdbId !== itemId);
  if (nextTrash.length === existingTrash.length) return list;
  return cloneListUpdated(list, { trash: nextTrash });
}

/**
 * Pure helper to permanently clear all items from a list's trash bin.
 */
export function emptyTrashInList(list: TierList): TierList {
  const existingTrash = list.trash ?? [];
  if (existingTrash.length === 0) return list;
  return cloneListUpdated(list, { trash: [] });
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface LibraryState {
  lists: TierList[];
  order: string[];
  activeId: string | null;
  selectedItemId: string | null;
  hydrated: boolean;
  saveStatus: SaveStatus;

  hydrate: (library: Library) => void;
  setSaveStatus: (status: SaveStatus) => void;
  importLists: (newLists: TierList[]) => void;
  addList: (name?: string, bucket?: Bucket) => string;
  renameList: (listId: string, name: string) => void;
  closeList: (listId: string) => void;
  deleteList: (listId: string) => void;
  setActive: (listId: string) => void;
  setSelectedItem: (itemId: string | null) => void;
  reorderTabs: (fromIndex: number, toIndex: number) => void;
  moveItem: (listId: string, itemId: string, toContainer: string, index?: number) => void;
  moveItemToList: (fromListId: string, itemId: string, toListId: string) => void;
  trashItem: (listId: string, itemId: string) => void;
  restoreTrashedItem: (listId: string, itemId: string) => void;
  deleteTrashedItem: (listId: string, itemId: string) => void;
  emptyTrash: (listId: string) => void;
  addTmdbResult: (listId: string, result: TmdbSearchResult) => Promise<AddTitleResult>;
  addSgdbResult: (listId: string, result: SgdbSearchResult) => Promise<AddTitleResult>;
  addEmptyCard: (listId: string, title: string) => AddTitleResult;
  applyPosterUpdate: (
    imdbId: string,
    overview: string | undefined,
    posterState: PosterState,
    tmdbIdentity?: TmdbIdentity,
    sgdbId?: number
  ) => void;
  applyTmdbIdentity: (imdbId: string, identity: TmdbIdentity) => void;
  applySgdbId: (imdbId: string, sgdbId: number) => void;
  renameTier: (listId: string, tierId: string, label: string, subtitle?: string) => void;
  recolorTier: (listId: string, tierId: string, color: string) => void;
  applyPalette: (listId: string, paletteId: string) => void;
  addTier: (
    listId: string,
    atIndex: number,
    label?: string,
    subtitle?: string,
    color?: string
  ) => void;
  removeTier: (listId: string, tierId: string) => void;
  reorderTiers: (listId: string, fromIndex: number, toIndex: number) => void;
  resetTiers: (listId: string) => void;
}

function pickInitialSelectedId(list: TierList | undefined): string | null {
  if (!list) return null;
  for (const t of list.tiers) {
    if (t.itemIds.length > 0) return t.itemIds[0];
  }
  return list.pool[0] ?? null;
}

function pickNextSelectedAfterRemoval(
  prevList: TierList | undefined,
  nextList: TierList | undefined,
  removedId: string
): string | null {
  if (!prevList || !nextList) return pickInitialSelectedId(nextList);
  const prevTier = prevList.tiers.find((t) => t.itemIds.includes(removedId));
  const containerIds = prevTier ? prevTier.itemIds : prevList.pool;
  const idx = containerIds.indexOf(removedId);
  if (idx !== -1) {
    const remaining = containerIds.filter((id) => id !== removedId);
    if (remaining.length > 0) {
      return remaining[Math.min(idx, remaining.length - 1)];
    }
  }
  return pickInitialSelectedId(nextList);
}

function updateListById(
  lists: TierList[],
  listId: string,
  updater: (list: TierList) => TierList
): TierList[] {
  return lists.map((list) => (list.id === listId ? updater(list) : list));
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  lists: [],
  order: [],
  activeId: null,
  selectedItemId: null,
  hydrated: false,
  saveStatus: 'idle',

  hydrate: (library) => {
    const validOrder = library.order.filter((id) => library.lists.some((l) => l.id === id));
    for (const l of library.lists) {
      if (!validOrder.includes(l.id)) validOrder.push(l.id);
    }
    const activeId =
      library.activeId && library.lists.some((l) => l.id === library.activeId)
        ? library.activeId
        : validOrder[0] ?? null;
    const activeList = library.lists.find((l) => l.id === activeId);
    set({
      lists: library.lists,
      order: validOrder,
      activeId,
      selectedItemId: pickInitialSelectedId(activeList),
      hydrated: true,
      saveStatus: 'saved',
    });
  },

  setSaveStatus: (saveStatus) => set({ saveStatus }),

  importLists: (newLists) => {
    if (newLists.length === 0) return;
    set((state) => {
      const lists = [...state.lists, ...newLists];
      const order = [...state.order, ...newLists.map((l) => l.id)];
      const activeId = newLists[0].id;
      return {
        lists,
        order,
        activeId,
        selectedItemId: pickInitialSelectedId(newLists[0]),
      };
    });
  },

  addList: (name, bucket = 'movies') => {
    const id = `list-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const count = get().lists.length + 1;
    const newList: TierList = {
      id,
      name: name?.trim() || `Untitled List ${count}`,
      bucket,
      paletteId: 'editorial-pop',
      items: {},
      tiers: createDefaultTiers(id),
      pool: [],
      updatedAt: Date.now(),
    };
    set((state) => ({
      lists: [...state.lists, newList],
      order: [...state.order, id],
      activeId: id,
      selectedItemId: null,
    }));
    return id;
  },

  renameList: (listId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((state) => ({
      lists: updateListById(state.lists, listId, (l) =>
        cloneListUpdated(l, { name: trimmed.slice(0, 64) })
      ),
    }));
  },

  closeList: (listId) => {
    set((state) => {
      const idx = state.order.indexOf(listId);
      const order = state.order.filter((id) => id !== listId);
      const lists = state.lists.filter((l) => l.id !== listId);
      let activeId = state.activeId;
      let selectedItemId = state.selectedItemId;

      if (activeId === listId) {
        activeId = order[Math.min(idx, order.length - 1)] ?? null;
        const nextList = lists.find((l) => l.id === activeId);
        selectedItemId = pickInitialSelectedId(nextList);
      }

      return { lists, order, activeId, selectedItemId };
    });
  },

  deleteList: (listId) => {
    get().closeList(listId);
  },

  setActive: (listId) => {
    set((state) => {
      const target = state.lists.find((l) => l.id === listId);
      if (!target) return state;
      const keepSelection =
        state.selectedItemId && target.items[state.selectedItemId]
          ? state.selectedItemId
          : pickInitialSelectedId(target);
      return {
        activeId: listId,
        selectedItemId: keepSelection,
      };
    });
  },

  setSelectedItem: (selectedItemId) => set({ selectedItemId }),

  reorderTabs: (fromIndex, toIndex) => {
    set((state) => ({
      order: reorderArray(state.order, fromIndex, toIndex),
    }));
  },

  moveItem: (listId, itemId, toContainer, index) => {
    set((state) => ({
      lists: updateListById(state.lists, listId, (l) =>
        moveItemInList(l, itemId, toContainer, index)
      ),
    }));
  },

  moveItemToList: (fromListId, itemId, toListId) => {
    set((state) => {
      const nextLists = moveItemBetweenLists(state.lists, fromListId, itemId, toListId);
      const activeList = nextLists.find((l) => l.id === state.activeId);
      const nextSelected =
        state.selectedItemId === itemId
          ? pickInitialSelectedId(activeList)
          : state.selectedItemId;
      return {
        lists: nextLists,
        selectedItemId: nextSelected,
      };
    });
  },

  trashItem: (listId, itemId) => {
    set((state) => {
      const prevList = state.lists.find((l) => l.id === listId);
      if (!prevList || !prevList.items[itemId]) return state;
      const nextLists = updateListById(state.lists, listId, (l) => trashItemInList(l, itemId));
      const nextList = nextLists.find((l) => l.id === listId);
      const nextSelected =
        state.selectedItemId === itemId
          ? pickNextSelectedAfterRemoval(prevList, nextList, itemId)
          : state.selectedItemId;
      return {
        lists: nextLists,
        selectedItemId: nextSelected,
      };
    });
  },

  restoreTrashedItem: (listId, itemId) => {
    set((state) => {
      const nextLists = updateListById(state.lists, listId, (l) =>
        restoreTrashedItemInList(l, itemId)
      );
      const targetList = nextLists.find((l) => l.id === listId);
      const shouldSelect =
        listId === state.activeId && !state.selectedItemId && Boolean(targetList?.items[itemId]);
      return {
        lists: nextLists,
        selectedItemId: shouldSelect ? itemId : state.selectedItemId,
      };
    });
  },

  deleteTrashedItem: (listId, itemId) => {
    set((state) => ({
      lists: updateListById(state.lists, listId, (l) => deleteTrashedItemInList(l, itemId)),
    }));
  },

  emptyTrash: (listId) => {
    set((state) => ({
      lists: updateListById(state.lists, listId, (l) => emptyTrashInList(l)),
    }));
  },

  addTmdbResult: async (listId, result) => {
    const findList = () => get().lists.find((l) => l.id === listId);
    if (!findList()) return { status: 'duplicate', itemId: '' };

    let imdbId: string | null = null;
    try {
      imdbId = (await api.tmdb.externalIds(result.mediaType, result.tmdbId)).imdbId;
    } catch {
      imdbId = null;
    }
    const itemId = resolveTmdbItemId(result, imdbId);

    const before = findList();
    if (!before) return { status: 'duplicate', itemId };
    const probe = addItemToPoolInList(before, buildItemFromTmdbResult(result, itemId, 'missing'));
    if (probe.status !== 'added') return { status: probe.status, itemId };

    let posterState: PosterState = 'missing';
    let posterBytes: Uint8Array | undefined;
    if (result.posterPath) {
      try {
        const res = await api.tmdb.downloadPoster(itemId, result.posterPath);
        if (res.ok && res.bytes) {
          posterState = 'ok';
          posterBytes = res.bytes;
        }
      } catch {
        posterState = 'missing';
      }
    }

    const item = buildItemFromTmdbResult(result, itemId, posterState);
    let status: AddItemStatus = 'duplicate';
    set((state) => {
      const target = state.lists.find((l) => l.id === listId);
      if (!target) return state;
      const outcome = addItemToPoolInList(target, item);
      status = outcome.status;
      if (outcome.status !== 'added') return state;
      return {
        lists: updateListById(state.lists, listId, () => outcome.list),
        selectedItemId: itemId,
      };
    });
    return { status, itemId, ...(posterBytes ? { posterBytes } : {}) };
  },

  addSgdbResult: async (listId, result) => {
    const findList = () => get().lists.find((l) => l.id === listId);
    const itemId = sgdbSyntheticId(result.sgdbId);
    const before = findList();
    if (!before) return { status: 'duplicate', itemId: '' };

    const probe = addItemToPoolInList(before, buildItemFromSgdbResult(result, 'missing'));
    if (probe.status !== 'added') return { status: probe.status, itemId };

    let posterState: PosterState = 'missing';
    let posterBytes: Uint8Array | undefined;
    if (result.gridUrl) {
      try {
        const res = await api.sgdb.downloadPoster(itemId, result.gridUrl);
        if (res.ok && res.bytes) {
          posterState = 'ok';
          posterBytes = res.bytes;
        }
      } catch {
        posterState = 'missing';
      }
    }

    const item = buildItemFromSgdbResult(result, posterState);
    let status: AddItemStatus = 'duplicate';
    set((state) => {
      const target = state.lists.find((l) => l.id === listId);
      if (!target) return state;
      const outcome = addItemToPoolInList(target, item);
      status = outcome.status;
      if (outcome.status !== 'added') return state;
      return {
        lists: updateListById(state.lists, listId, () => outcome.list),
        selectedItemId: itemId,
      };
    });
    return { status, itemId, ...(posterBytes ? { posterBytes } : {}) };
  },

  addEmptyCard: (listId, title) => {
    const list = get().lists.find((l) => l.id === listId);
    const trimmed = title.trim();
    if (!list || !trimmed) return { status: 'duplicate', itemId: '' };
    const item = buildEmptyItem(trimmed, list.bucket, newManualUuid());
    set((state) => ({
      lists: updateListById(state.lists, listId, (l) => addItemToPoolInList(l, item).list),
      selectedItemId: item.imdbId,
    }));
    return { status: 'added', itemId: item.imdbId };
  },

  applyPosterUpdate: (imdbId, overview, posterState, tmdbIdentity, sgdbId) => {
    set((state) => ({
      lists: state.lists.map((list) => {
        const existing = list.items[imdbId];
        if (!existing) return list;
        return {
          ...list,
          items: {
            ...list.items,
            [imdbId]: {
              ...existing,
              overview: overview ?? existing.overview,
              posterState,
              ...(tmdbIdentity
                ? {
                    tmdbId: tmdbIdentity.tmdbId,
                    tmdbMediaType: tmdbIdentity.tmdbMediaType,
                    tmdbSeason: tmdbIdentity.tmdbSeason,
                    tmdbEpisode: tmdbIdentity.tmdbEpisode,
                  }
                : {}),
              ...(typeof sgdbId === 'number' ? { sgdbId } : {}),
            },
          },
          updatedAt: Date.now(),
        };
      }),
    }));
  },

  applySgdbId: (imdbId, sgdbId) => {
    set((state) => {
      let changed = false;
      const nextLists = state.lists.map((list) => {
        const existing = list.items[imdbId];
        if (!existing || existing.sgdbId === sgdbId) return list;
        changed = true;
        return {
          ...list,
          items: {
            ...list.items,
            [imdbId]: {
              ...existing,
              sgdbId,
            },
          },
          updatedAt: Date.now(),
        };
      });
      return changed ? { lists: nextLists } : state;
    });
  },

  applyTmdbIdentity: (imdbId, identity) => {
    set((state) => {
      let changed = false;
      const nextLists = state.lists.map((list) => {
        const existing = list.items[imdbId];
        if (!existing) return list;
        if (
          existing.tmdbId === identity.tmdbId &&
          existing.tmdbMediaType === identity.tmdbMediaType &&
          existing.tmdbSeason === identity.tmdbSeason &&
          existing.tmdbEpisode === identity.tmdbEpisode
        ) {
          return list;
        }
        changed = true;
        return {
          ...list,
          items: {
            ...list.items,
            [imdbId]: {
              ...existing,
              tmdbId: identity.tmdbId,
              tmdbMediaType: identity.tmdbMediaType,
              tmdbSeason: identity.tmdbSeason,
              tmdbEpisode: identity.tmdbEpisode,
            },
          },
          updatedAt: Date.now(),
        };
      });
      return changed ? { lists: nextLists } : state;
    });
  },

  renameTier: (listId, tierId, label, subtitle) => {
    const trimmedLabel = label.trim().slice(0, MAX_TIER_LABEL_LEN);
    const trimmedSub =
      subtitle === undefined ? undefined : subtitle.trim().slice(0, MAX_TIER_SUBTITLE_LEN);

    set((state) => ({
      lists: updateListById(state.lists, listId, (list) =>
        cloneListUpdated(list, {
          tiers: list.tiers.map((tier) => {
            if (tier.id !== tierId) return tier;
            const nextLabel = trimmedLabel || tier.label;
            const nextSub =
              subtitle === undefined ? tier.subtitle : trimmedSub || undefined;
            return {
              ...tier,
              label: nextLabel,
              subtitle: nextSub,
            };
          }),
        })
      ),
    }));
  },

  recolorTier: (listId, tierId, color) => {
    const cleaned = color.trim();
    if (!/^#[0-9a-fA-F]{3,6}$/.test(cleaned)) return;
    set((state) => ({
      lists: updateListById(state.lists, listId, (list) =>
        cloneListUpdated(list, {
          tiers: list.tiers.map((tier) =>
            tier.id === tierId ? { ...tier, color: cleaned } : tier
          ),
        })
      ),
    }));
  },

  applyPalette: (listId, paletteId) => {
    const preset = getPaletteById(paletteId);
    set((state) => ({
      lists: updateListById(state.lists, listId, (list) => {
        const mapped = mapPaletteColors(preset.id, list.tiers.length);
        return cloneListUpdated(list, {
          paletteId: preset.id,
          tiers: list.tiers.map((tier, idx) => ({
            ...tier,
            color: mapped[idx] ?? tier.color,
          })),
        });
      }),
    }));
  },

  addTier: (listId, atIndex, label, subtitle, color) => {
    set((state) => ({
      lists: updateListById(state.lists, listId, (list) => {
        if (list.tiers.length >= MAX_TIERS) return list;
        const clampedIndex = Math.max(0, Math.min(list.tiers.length, atIndex));
        const preset = getPaletteById(list.paletteId);
        const fallbackColor =
          color?.trim() || preset.colors[clampedIndex % preset.colors.length] || '#64748b';
        const nextLabel = (label?.trim() || `T${list.tiers.length + 1}`).slice(
          0,
          MAX_TIER_LABEL_LEN
        );
        const nextSubtitle = subtitle?.trim().slice(0, MAX_TIER_SUBTITLE_LEN) || undefined;

        const newTier: Tier = {
          id: `tier-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          label: nextLabel,
          subtitle: nextSubtitle,
          color: fallbackColor,
          itemIds: [],
        };

        const nextTiers = [...list.tiers];
        nextTiers.splice(clampedIndex, 0, newTier);
        return cloneListUpdated(list, { tiers: nextTiers });
      }),
    }));
  },

  removeTier: (listId, tierId) => {
    set((state) => ({
      lists: updateListById(state.lists, listId, (list) => {
        if (list.tiers.length <= 1) return list;
        const target = list.tiers.find((t) => t.id === tierId);
        if (!target) return list;
        const nextTiers = list.tiers.filter((t) => t.id !== tierId);
        const nextPool = [...target.itemIds, ...list.pool];
        return cloneListUpdated(list, {
          tiers: nextTiers,
          pool: nextPool,
        });
      }),
    }));
  },

  reorderTiers: (listId, fromIndex, toIndex) => {
    set((state) => ({
      lists: updateListById(state.lists, listId, (list) => {
        const nextTiers = reorderArray(list.tiers, fromIndex, toIndex);
        return cloneListUpdated(list, { tiers: nextTiers });
      }),
    }));
  },

  resetTiers: (listId) => {
    set((state) => ({
      lists: updateListById(state.lists, listId, (list) => {
        const defaults = DEFAULT_TIER_SPECS.map((spec, idx) => {
          const prev = list.tiers[idx];
          return {
            id: prev?.id ?? `tier-reset-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            label: spec.label,
            subtitle: spec.subtitle,
            color: spec.color,
            itemIds: prev ? [...prev.itemIds] : [],
          };
        });
        const overflowIds = list.tiers.slice(DEFAULT_TIER_SPECS.length).flatMap((t) => t.itemIds);
        return cloneListUpdated(list, {
          paletteId: 'editorial-pop',
          tiers: defaults,
          pool: [...overflowIds, ...list.pool],
        });
      }),
    }));
  },
}));

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let initializedSubscription = false;

export function initLibraryAutosave(): () => void {
  if (initializedSubscription) return () => {};
  initializedSubscription = true;

  let prevLists = useLibraryStore.getState().lists;
  let prevOrder = useLibraryStore.getState().order;
  let prevActiveId = useLibraryStore.getState().activeId;

  const unsubscribe = useLibraryStore.subscribe((state) => {
    if (!state.hydrated) return;
    if (
      state.lists === prevLists &&
      state.order === prevOrder &&
      state.activeId === prevActiveId
    ) {
      return;
    }
    prevLists = state.lists;
    prevOrder = state.order;
    prevActiveId = state.activeId;

    if (saveTimer) clearTimeout(saveTimer);
    state.setSaveStatus('saving');

    saveTimer = setTimeout(async () => {
      const current = useLibraryStore.getState();
      const payload: Library = {
        version: 1,
        lists: current.lists,
        order: current.order,
        activeId: current.activeId,
      };
      try {
        await api.library.save(payload);
        useLibraryStore.getState().setSaveStatus('saved');
      } catch {
        useLibraryStore.getState().setSaveStatus('error');
      }
    }, 400);
  });

  return () => {
    if (saveTimer) clearTimeout(saveTimer);
    unsubscribe();
    initializedSubscription = false;
  };
}
