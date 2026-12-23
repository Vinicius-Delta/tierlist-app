import type { BrowserWindow } from 'electron';
import type { Storage } from '../storage';
import { registerDialogHandlers } from './dialogs';
import { registerGalleryHandlers } from './gallery';
import { registerLibraryHandlers } from './library';
import { registerPosterHandlers } from './posters';
import { registerSettingsHandlers } from './settings';
import { registerSgdbHandlers } from './sgdb';
import { registerTmdbHandlers } from './tmdb';

export function registerAllIpc(
  storage: Storage,
  getTargetWindow: () => BrowserWindow | null
): void {
  registerLibraryHandlers(storage);
  registerSettingsHandlers(storage);
  registerDialogHandlers(getTargetWindow);
  registerPosterHandlers(storage, getTargetWindow);
  registerGalleryHandlers(storage, getTargetWindow);
  registerTmdbHandlers(storage);
  registerSgdbHandlers(storage);
}
