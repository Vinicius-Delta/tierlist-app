export type Bucket = 'movies' | 'animations' | 'tv' | 'games';

export type TmdbMediaType = 'movie' | 'tv' | 'tv_episode';

export interface TmdbIdentity {
  tmdbId: number;
  tmdbMediaType: TmdbMediaType;
  tmdbSeason?: number;
  tmdbEpisode?: number;
}

export type PosterState = 'pending' | 'ok' | 'missing';

export type GalleryImageSource = 'tmdb' | 'sgdb' | 'local';
export type GalleryImageKind = 'backdrop' | 'poster' | 'still' | 'grid' | 'hero' | 'custom';
export type GalleryImageVariant = 'thumb' | 'full';

export interface GalleryImage {
  id: string;
  source: GalleryImageSource;
  kind: GalleryImageKind;
  filePath?: string;
  url?: string;
  thumbUrl?: string;
  width?: number;
  height?: number;
}

export interface GalleryListOptions {
  provider?: 'tmdb' | 'sgdb';
  sgdbId?: number;
  title?: string;
  year?: number;
}

export interface GalleryListResult {
  items: GalleryImage[];
  hasTmdbKey: boolean;
  hasSgdbKey?: boolean;
  galleryProvider?: 'tmdb' | 'sgdb';
  tmdbIdentity?: TmdbIdentity;
  sgdbId?: number;
}

export interface SgdbSearchResult {
  sgdbId: number;
  title: string;
  year?: number;
  verified?: boolean;
  gridUrl?: string;
  thumbUrl?: string;
}

export interface SgdbSearchResponse {
  hasSgdbKey: boolean;
  results: SgdbSearchResult[];
}

export type TmdbSearchMediaType = 'movie' | 'tv';

export interface TmdbSearchResult {
  tmdbId: number;
  mediaType: TmdbSearchMediaType;
  title: string;
  year?: number;
  overview?: string;
  posterPath?: string;
  genreIds: number[];
}

export interface TmdbSearchResponse {
  hasTmdbKey: boolean;
  results: TmdbSearchResult[];
}

export interface SettingsUpdateInput {
  tmdbKey?: string;
  sgdbKey?: string;
}

export interface AppSettings {
  hasTmdbKey: boolean;
  maskedTmdbKey?: string;
  hasSgdbKey: boolean;
  maskedSgdbKey?: string;
}

export interface PosterResolveInput {
  imdbId: string;
  title: string;
  bucket?: Bucket;
  year?: number;
  force?: boolean;
}

export interface PosterProgress {
  done: number;
  total: number;
  imdbId: string;
  title?: string;
  overview?: string;
  posterState: PosterState;
  tmdbIdentity?: TmdbIdentity;
  sgdbId?: number;
}

export interface PosterProgressEvent extends PosterProgress {
  requestId: string;
}

export interface JpgFilePayload {
  filename: string;
  bytes: Uint8Array;
}

export interface StoredLibrary {
  version: 1;
  lists: unknown[];
  order: string[];
  activeId: string | null;
}

export type MenuAction = 'settings' | 'import' | 'export' | 'save-backup' | 'load-backup';

export const IpcErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  FILE_NOT_FOUND: 'FILE_NOT_FOUND',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  DISK_FULL: 'DISK_FULL',
  NETWORK_ERROR: 'NETWORK_ERROR',
  TIMEOUT: 'TIMEOUT',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
} as const;

export type IpcErrorCode = (typeof IpcErrorCode)[keyof typeof IpcErrorCode];

export interface SerializedIpcError {
  code: IpcErrorCode;
  message: string;
  details?: unknown;
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: SerializedIpcError };

export function ipcOk<T>(data: T): IpcResult<T> {
  return { ok: true, data };
}

export function ipcErr<T = never>(
  message: string,
  code: IpcErrorCode = IpcErrorCode.UNKNOWN_ERROR,
  details?: unknown
): IpcResult<T> {
  return { ok: false, error: { code, message, details } };
}

export type IpcChannelMap = {
  'library:load': {
    args: [];
    return: StoredLibrary;
  };
  'library:save': {
    args: [library: StoredLibrary];
    return: void;
  };
  'settings:get': {
    args: [];
    return: AppSettings;
  };
  'settings:set': {
    args: [input: SettingsUpdateInput];
    return: AppSettings;
  };
  'settings:testTmdb': {
    args: [tmdbKey?: string];
    return: { ok: boolean; message: string };
  };
  'settings:testSgdb': {
    args: [sgdbKey?: string];
    return: { ok: boolean; message: string };
  };
  'sgdb:search': {
    args: [query: string];
    return: SgdbSearchResponse;
  };
  'sgdb:thumbnail': {
    args: [url: string];
    return: Uint8Array | null;
  };
  'sgdb:downloadPoster': {
    args: [imdbId: string, url: string];
    return: { ok: boolean; bytes?: Uint8Array };
  };
  'tmdb:search': {
    args: [query: string];
    return: TmdbSearchResponse;
  };
  'tmdb:externalIds': {
    args: [mediaType: TmdbSearchMediaType, tmdbId: number];
    return: { imdbId: string | null };
  };
  'tmdb:thumbnail': {
    args: [posterPath: string];
    return: Uint8Array | null;
  };
  'tmdb:downloadPoster': {
    args: [imdbId: string, posterPath: string];
    return: { ok: boolean; bytes?: Uint8Array };
  };
  'dialog:openCsv': {
    args: [];
    return: { name: string; content: string } | null;
  };
  'dialog:openJson': {
    args: [];
    return: { name: string; content: string } | null;
  };
  'dialog:saveJson': {
    args: [library: StoredLibrary, suggestedName: string];
    return: { savedPath: string | null };
  };
  'dialog:saveJpg': {
    args: [bytes: Uint8Array, suggestedName: string];
    return: { savedPath: string | null };
  };
  'dialog:saveJpgSet': {
    args: [files: JpgFilePayload[], suggestedFolder: string];
    return: { savedPaths: string[]; folder: string | null };
  };
  'posters:resolve': {
    args: [items: PosterResolveInput[], requestId?: string];
    return: PosterProgress[];
  };
  'posters:read': {
    args: [imdbId: string];
    return: Uint8Array | null;
  };
  'posters:replace': {
    args: [imdbId: string];
    return: { ok: boolean; bytes?: Uint8Array };
  };
  'gallery:list': {
    args: [imdbId: string, identity?: TmdbIdentity, options?: GalleryListOptions];
    return: GalleryListResult;
  };
  'gallery:readImage': {
    args: [
      imdbId: string,
      imageId: string,
      variant: GalleryImageVariant,
      filePath?: string,
      kind?: GalleryImageKind,
      url?: string,
    ];
    return: Uint8Array | null;
  };
  'gallery:addLocal': {
    args: [imdbId: string];
    return: { ok: boolean; image?: GalleryImage; bytes?: Uint8Array };
  };
  'gallery:removeLocal': {
    args: [imdbId: string, imageId: string];
    return: { ok: boolean };
  };
  'gallery:setAsPoster': {
    args: [imdbId: string, imageId: string, filePath?: string, url?: string];
    return: { ok: boolean; bytes?: Uint8Array };
  };
};

export type IpcEventMap = {
  'posters:progress': [progress: PosterProgressEvent];
  'menu:action': [action: MenuAction];
};
