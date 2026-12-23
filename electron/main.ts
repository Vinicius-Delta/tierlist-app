import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, safeStorage } from 'electron';
import { registerAllIpc } from './ipc';
import { createAppMenu } from './menu';
import { resolveUserDataDir } from './paths';
import { registerSessionSecurity, registerWebContentsGuards } from './security';
import { createStorage } from './storage';
import { APP_INDEX_HTML_PATH, createMainWindow } from './window';

let mainWindow: BrowserWindow | null = null;
const devUrl = !app.isPackaged ? process.env.VITE_DEV_SERVER_URL : undefined;

const userDataDir = resolveUserDataDir({
  isPackaged: app.isPackaged,
  exePath: app.getPath('exe'),
  defaultUserDataDir: app.getPath('userData'),
  fileExists: fs.existsSync,
});

if (app.isPackaged) {
  fs.mkdirSync(userDataDir, { recursive: true });
  app.setPath('userData', userDataDir);
  app.setPath('sessionData', path.join(userDataDir, 'session'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  });

  registerWebContentsGuards(APP_INDEX_HTML_PATH, devUrl, app.isPackaged);

  app.whenReady().then(() => {
    registerSessionSecurity(devUrl);

    const storage = createStorage(app.getPath('userData'), {
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encrypt: (plain) => safeStorage.encryptString(plain),
      decrypt: (encrypted) => safeStorage.decryptString(encrypted),
    });

    const getTargetWindow = () => mainWindow;
    registerAllIpc(storage, getTargetWindow);
    createAppMenu(getTargetWindow, devUrl);

    const openWindow = () => {
      void createMainWindow({
        devUrl,
        onClosed: () => {
          mainWindow = null;
        },
      }).then((win) => {
        mainWindow = win;
      });
    };

    openWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        openWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
