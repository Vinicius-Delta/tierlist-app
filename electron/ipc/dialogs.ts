import fs from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, dialog } from 'electron';
import { IpcErrorCode } from '../../shared/ipc';
import { atomicWriteJson } from '../storage';
import { handleIpc, IpcTaggedError } from './typed';
import {
  assertNonEmptyString,
  assertSaveJpgSetFiles,
  assertUint8Array,
  assertValidBackupLibrary,
  MAX_BACKUP_BYTES,
  MAX_CSV_BYTES,
  MAX_IMAGE_BYTES,
} from './validation';

export function sanitizeFileSegment(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return cleaned || 'export';
}

export function registerDialogHandlers(getTargetWindow: () => BrowserWindow | null): void {
  const resolveWin = () => BrowserWindow.getFocusedWindow() ?? getTargetWindow();

  handleIpc('dialog:openCsv', async () => {
    const win = resolveWin();
    const opts = {
      title: 'Import IMDb CSV Export',
      filters: [{ name: 'CSV files', extensions: ['csv'] }],
      properties: ['openFile' as const],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return null;

    const filePath = res.filePaths[0];
    const stat = await fs.stat(filePath);
    if (stat.size > MAX_CSV_BYTES) {
      throw new IpcTaggedError(
        `CSV file exceeds ${Math.round(MAX_CSV_BYTES / (1024 * 1024))} MB limit.`,
        IpcErrorCode.FILE_TOO_LARGE
      );
    }

    const content = await fs.readFile(filePath, 'utf8');
    return { name: path.basename(filePath), content };
  });

  handleIpc('dialog:openJson', async () => {
    const win = resolveWin();
    const opts = {
      title: 'Load Library Backup',
      filters: [{ name: 'JSON backup files', extensions: ['json'] }],
      properties: ['openFile' as const],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return null;

    const filePath = res.filePaths[0];
    const stat = await fs.stat(filePath);
    if (stat.size > MAX_BACKUP_BYTES) {
      throw new IpcTaggedError(
        `Backup file exceeds ${Math.round(MAX_BACKUP_BYTES / (1024 * 1024))} MB limit.`,
        IpcErrorCode.FILE_TOO_LARGE
      );
    }

    const content = await fs.readFile(filePath, 'utf8');
    return { name: path.basename(filePath), content };
  });

  handleIpc('dialog:saveJson', async (_event, rawLibrary, rawSuggestedName) => {
    const library = assertValidBackupLibrary(rawLibrary);
    const suggestedName = assertNonEmptyString(rawSuggestedName, 'suggestedName', 255);

    const win = resolveWin();
    const safeName = sanitizeFileSegment(suggestedName);
    const defaultName = safeName.toLowerCase().endsWith('.json') ? safeName : `${safeName}.json`;
    const opts = {
      title: 'Save Library Backup',
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    };
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (res.canceled || !res.filePath) return { savedPath: null };

    await atomicWriteJson(res.filePath, library);
    return { savedPath: res.filePath };
  });

  handleIpc('dialog:saveJpg', async (_event, rawBytes, rawSuggestedName) => {
    const bytes = assertUint8Array(rawBytes, 'bytes', MAX_IMAGE_BYTES);
    const suggestedName = assertNonEmptyString(rawSuggestedName, 'suggestedName', 255);

    const win = resolveWin();
    const safeName = sanitizeFileSegment(suggestedName);
    const defaultName = safeName.toLowerCase().endsWith('.jpg') ? safeName : `${safeName}.jpg`;
    const opts = {
      title: 'Save Tier List JPG',
      defaultPath: path.join(app.getPath('pictures'), defaultName),
      filters: [{ name: 'JPEG Image', extensions: ['jpg', 'jpeg'] }],
    };
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (res.canceled || !res.filePath) return { savedPath: null };

    await fs.writeFile(res.filePath, Buffer.from(bytes));
    return { savedPath: res.filePath };
  });

  handleIpc('dialog:saveJpgSet', async (_event, rawFiles, rawSuggestedFolder) => {
    const files = assertSaveJpgSetFiles(rawFiles);
    const suggestedFolder = assertNonEmptyString(rawSuggestedFolder, 'suggestedFolder', 255);

    const win = resolveWin();
    const opts = {
      title: `Choose Folder for ${suggestedFolder}`,
      defaultPath: app.getPath('pictures'),
      properties: ['openDirectory' as const, 'createDirectory' as const],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) {
      return { savedPaths: [], folder: null };
    }

    const targetFolder = path.join(res.filePaths[0], sanitizeFileSegment(suggestedFolder));
    await fs.mkdir(targetFolder, { recursive: true });
    const savedPaths: string[] = [];
    for (const file of files) {
      const safeFile = sanitizeFileSegment(path.basename(file.filename));
      const finalName = safeFile.toLowerCase().endsWith('.jpg') ? safeFile : `${safeFile}.jpg`;
      const fullPath = path.join(targetFolder, finalName);
      await fs.writeFile(fullPath, Buffer.from(file.bytes));
      savedPaths.push(fullPath);
    }
    return { savedPaths, folder: targetFolder };
  });
}
