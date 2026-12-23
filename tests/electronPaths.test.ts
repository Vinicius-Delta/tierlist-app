import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveUserDataDir } from '../electron/paths';

const APPDATA_DIR = 'C:\\Users\\Alice\\AppData\\Roaming\\Tierlist';

describe('resolveUserDataDir', () => {
  it('uses default userData path when not packaged', () => {
    const result = resolveUserDataDir({
      isPackaged: false,
      exePath: 'C:\\repo\\node_modules\\electron\\dist\\electron.exe',
      defaultUserDataDir: APPDATA_DIR,
      fileExists: () => true,
      platform: 'win32',
    });
    expect(result).toBe(APPDATA_DIR);
  });

  it('uses the AppData directory for the installed Windows app', () => {
    const result = resolveUserDataDir({
      isPackaged: true,
      exePath: 'C:\\Users\\Alice\\AppData\\Local\\Programs\\Tierlist\\Tierlist.exe',
      defaultUserDataDir: APPDATA_DIR,
      fileExists: () => false,
      platform: 'win32',
    });
    expect(result).toBe(APPDATA_DIR);
  });

  it('uses the data directory next to the executable when the portable marker exists', () => {
    const result = resolveUserDataDir({
      isPackaged: true,
      exePath: 'D:\\Portable\\Tierlist\\Tierlist.exe',
      defaultUserDataDir: APPDATA_DIR,
      fileExists: (file) => file === 'D:\\Portable\\Tierlist\\portable.txt',
      platform: 'win32',
    });
    expect(result).toBe(path.win32.join('D:\\Portable\\Tierlist', 'data'));
  });

  it('looks for the portable marker beside the .app bundle on macOS', () => {
    const result = resolveUserDataDir({
      isPackaged: true,
      exePath: '/Applications/Tierlist/Tierlist.app/Contents/MacOS/Tierlist',
      defaultUserDataDir: '/Users/alice/Library/Application Support/Tierlist',
      fileExists: (file) => file === '/Applications/Tierlist/portable.txt',
      platform: 'darwin',
    });
    expect(result).toBe(path.posix.join('/Applications/Tierlist', 'data'));
  });
});
