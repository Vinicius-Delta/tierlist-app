import { formatIpcError } from '@/lib/api';
import type { Library } from '@/types';
import { formatBackupFilename, parseLibraryBackupJson } from '../../shared/libraryBackup';

export interface PendingBackupLoad {
  fileName: string;
  library: Library;
}

export type SaveBackupResult =
  | { status: 'empty' }
  | { status: 'canceled' }
  | { status: 'saved'; savedPath: string; tabCount: number }
  | { status: 'error'; message: string };

export type LoadBackupResult =
  | { status: 'canceled' }
  | { status: 'hydrated'; fileName: string; tabCount: number }
  | { status: 'confirm'; pending: PendingBackupLoad; currentTabCount: number }
  | { status: 'error'; message: string };

export function buildBackupSnapshot(state: Pick<Library, 'lists' | 'order' | 'activeId'>): Library {
  return {
    version: 1,
    lists: state.lists,
    order: state.order,
    activeId: state.activeId,
  };
}

export async function runSaveBackup(deps: {
  getLibrary: () => Pick<Library, 'lists' | 'order' | 'activeId'>;
  saveJson: (library: Library, suggestedName: string) => Promise<{ savedPath: string | null }>;
  now?: Date;
}): Promise<SaveBackupResult> {
  const snapshot = buildBackupSnapshot(deps.getLibrary());
  if (snapshot.lists.length === 0) {
    return { status: 'empty' };
  }

  try {
    const res = await deps.saveJson(snapshot, formatBackupFilename(deps.now));
    if (!res.savedPath) {
      return { status: 'canceled' };
    }
    return { status: 'saved', savedPath: res.savedPath, tabCount: snapshot.lists.length };
  } catch (err) {
    return { status: 'error', message: formatIpcError(err, 'Failed to save backup.') };
  }
}

export async function runLoadBackup(deps: {
  openJson: () => Promise<{ name: string; content: string } | null>;
  getCurrentTabCount: () => number;
  hydrate: (library: Library) => void;
}): Promise<LoadBackupResult> {
  let file: { name: string; content: string } | null;
  try {
    file = await deps.openJson();
  } catch (err) {
    return { status: 'error', message: formatIpcError(err, 'Failed to load backup.') };
  }

  if (!file) {
    return { status: 'canceled' };
  }

  const parsed = parseLibraryBackupJson(file.content);
  if (!parsed.ok) {
    return { status: 'error', message: parsed.error };
  }

  const library = parsed.data as Library;
  const currentTabCount = deps.getCurrentTabCount();
  if (currentTabCount === 0) {
    deps.hydrate(library);
    return { status: 'hydrated', fileName: file.name, tabCount: library.lists.length };
  }

  return {
    status: 'confirm',
    pending: { fileName: file.name, library },
    currentTabCount,
  };
}
