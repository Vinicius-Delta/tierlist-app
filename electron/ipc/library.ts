import type { Storage } from '../storage';
import { handleIpc } from './typed';
import { assertStoredLibrary } from './validation';

export function registerLibraryHandlers(storage: Storage): void {
  handleIpc('library:load', async () => storage.loadLibrary());

  handleIpc('library:save', async (_event, rawLibrary) => {
    const library = assertStoredLibrary(rawLibrary);
    await storage.saveLibrary(library);
  });
}
