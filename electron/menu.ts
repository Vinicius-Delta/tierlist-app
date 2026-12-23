import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron';
import type { MenuAction } from '../shared/ipc';
import { sendToContents } from './ipc/typed';

export function createAppMenu(
  getTargetWindow: () => BrowserWindow | null,
  devUrl?: string
): void {
  const sendAction = (action: MenuAction) => {
    const win = BrowserWindow.getFocusedWindow() ?? getTargetWindow();
    if (win && !win.isDestroyed()) {
      sendToContents(win.webContents, 'menu:action', action);
    }
  };

  const showDevToolsMenu = !app.isPackaged && Boolean(devUrl);

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Import IMDb CSV…',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendAction('import'),
        },
        {
          label: 'Export JPG…',
          accelerator: 'CmdOrCtrl+E',
          click: () => sendAction('export'),
        },
        { type: 'separator' },
        {
          label: 'Save Backup…',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendAction('save-backup'),
        },
        {
          label: 'Load Backup…',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendAction('load-backup'),
        },
        { type: 'separator' },
        {
          label: 'Settings…',
          accelerator: 'CmdOrCtrl+,',
          click: () => sendAction('settings'),
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        ...(showDevToolsMenu ? [{ role: 'toggleDevTools' as const }] : []),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
