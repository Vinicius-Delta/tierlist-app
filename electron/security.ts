import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, session } from 'electron';

export function buildCspHeader(devUrl?: string): string {
  if (devUrl) {
    const parsed = new URL(devUrl);
    const httpOrigin = parsed.origin;
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsOrigin = `${wsProtocol}//${parsed.host}`;
    return [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      `connect-src 'self' ${httpOrigin} ${wsOrigin}`,
      "img-src 'self' blob: data:",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; ');
  }

  return [
    "default-src 'self'",
    "script-src 'self'",
    "connect-src 'self'",
    "img-src 'self' blob: data:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ');
}

export function isAllowedNavigationUrl(
  navigationUrl: string,
  appIndexHtmlPath: string,
  devUrl?: string
): boolean {
  try {
    const parsed = new URL(navigationUrl);
    if (devUrl) {
      const devOrigin = new URL(devUrl).origin;
      return parsed.origin === devOrigin;
    }
    const appFileUrl = pathToFileURL(path.resolve(appIndexHtmlPath));
    return parsed.protocol === 'file:' && parsed.pathname === appFileUrl.pathname;
  } catch {
    return false;
  }
}

export function registerSessionSecurity(devUrl?: string): void {
  const defaultSession = session.defaultSession;

  defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  defaultSession.setPermissionCheckHandler(() => false);

  const cspHeader = buildCspHeader(devUrl);
  const devOrigin = devUrl ? new URL(devUrl).origin : null;

  defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isAppUrl =
      details.url.startsWith('file://') ||
      (devOrigin !== null && details.url.startsWith(devOrigin));

    if (!isAppUrl) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }

    const nextHeaders: Record<string, string | string[]> = {
      ...details.responseHeaders,
    };
    delete nextHeaders['content-security-policy'];
    delete nextHeaders['Content-Security-Policy'];
    nextHeaders['Content-Security-Policy'] = [cspHeader];

    callback({ responseHeaders: nextHeaders });
  });
}

export function registerWebContentsGuards(
  appIndexHtmlPath: string,
  devUrl?: string,
  isPackaged: boolean = app.isPackaged
): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event, navigationUrl) => {
      if (!isAllowedNavigationUrl(navigationUrl, appIndexHtmlPath, devUrl)) {
        event.preventDefault();
      }
    });

    contents.setWindowOpenHandler(() => ({ action: 'deny' }));

    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });

    if (isPackaged) {
      contents.on('before-input-event', (event, input) => {
        const keyLower = input.key.toLowerCase();
        const isDevToolsShortcut =
          input.key === 'F12' ||
          ((input.control || input.meta) && input.shift && keyLower === 'i');
        if (isDevToolsShortcut) {
          event.preventDefault();
        }
      });
    }
  });
}
