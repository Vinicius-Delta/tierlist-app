import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow } from 'electron';

export const APP_INDEX_HTML_PATH = path.join(__dirname, '../../dist/index.html');
export const APP_ICON_PATH = path.join(__dirname, '../../resources/icon.png');

export interface CreateMainWindowOptions {
  devUrl?: string;
  onClosed?: () => void;
}

export async function createMainWindow(
  options: CreateMainWindowOptions = {}
): Promise<BrowserWindow> {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#0e0e0e',
    title: 'Tierlist',
    ...(fs.existsSync(APP_ICON_PATH) ? { icon: APP_ICON_PATH } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
    },
  });

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
    }
  });

  win.on('closed', () => {
    options.onClosed?.();
  });

  if (!app.isPackaged && options.devUrl) {
    await win.loadURL(options.devUrl);
  } else {
    await win.loadFile(APP_INDEX_HTML_PATH);
  }

  return win;
}
