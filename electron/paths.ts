import path from 'node:path';

/** Shipped only in the portable zip, next to the executable. */
export const PORTABLE_MARKER = 'portable.txt';

export interface UserDataDirOptions {
  isPackaged: boolean;
  exePath: string;
  defaultUserDataDir: string;
  fileExists: (filePath: string) => boolean;
  platform?: NodeJS.Platform;
}

/**
 * Resolves the persistent userData directory.
 * The portable build keeps its data in `data/` alongside the executable. Every
 * other build, including the installed app, uses Electron's default userData
 * path (`%APPDATA%\Tierlist` on Windows).
 */
export function resolveUserDataDir(options: UserDataDirOptions): string {
  if (!options.isPackaged) {
    return options.defaultUserDataDir;
  }

  const platform = options.platform ?? process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const appDir =
    platform === 'darwin'
      ? pathApi.resolve(pathApi.dirname(options.exePath), '../../..')
      : pathApi.dirname(options.exePath);

  if (!options.fileExists(pathApi.join(appDir, PORTABLE_MARKER))) {
    return options.defaultUserDataDir;
  }
  return pathApi.join(appDir, 'data');
}
