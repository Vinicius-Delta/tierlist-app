import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    on: vi.fn(),
  },
  session: {
    defaultSession: {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      webRequest: { onHeadersReceived: vi.fn() },
    },
  },
}));

import { buildCspHeader, isAllowedNavigationUrl } from '../electron/security';

describe('electron security helpers', () => {
  it('generates strict production CSP without unsafe-eval or unsafe-inline scripts', () => {
    const prodCsp = buildCspHeader();
    expect(prodCsp).toContain("default-src 'self'");
    expect(prodCsp).toContain("script-src 'self'");
    expect(prodCsp).toContain("connect-src 'self'");
    expect(prodCsp).toContain("object-src 'none'");
    expect(prodCsp).toContain("base-uri 'self'");
    expect(prodCsp).toContain("frame-ancestors 'none'");
    expect(prodCsp).not.toContain('unsafe-eval');
    expect(prodCsp).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it('allows Vite dev origin in dev CSP while excluding wildcard origins', () => {
    const devCsp = buildCspHeader('http://localhost:5173');
    expect(devCsp).toContain('connect-src \'self\' http://localhost:5173 ws://localhost:5173');
    expect(devCsp).not.toContain('connect-src *');
  });

  it('blocks external navigations and non-app file URLs', () => {
    const distHtml = path.resolve('/app/dist/index.html');
    const distUrl = pathToFileURL(distHtml).toString();

    expect(isAllowedNavigationUrl(distUrl, distHtml)).toBe(true);
    expect(isAllowedNavigationUrl('file:///C:/Users/someone/dropped.pdf', distHtml)).toBe(false);
    expect(isAllowedNavigationUrl('https://evil.example.com/', distHtml)).toBe(false);

    expect(isAllowedNavigationUrl('http://localhost:5173/index.html', distHtml, 'http://localhost:5173')).toBe(
      true
    );
    expect(isAllowedNavigationUrl('http://localhost:9999/', distHtml, 'http://localhost:5173')).toBe(false);
  });
});
