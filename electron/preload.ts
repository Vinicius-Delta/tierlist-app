import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  GalleryImageKind,
  GalleryImageVariant,
  GalleryListOptions,
  IpcChannelMap,
  IpcErrorCode,
  IpcEventMap,
  IpcResult,
  JpgFilePayload,
  MenuAction,
  PosterProgress,
  PosterResolveInput,
  SettingsUpdateInput,
  StoredLibrary,
  TmdbIdentity,
  TmdbSearchMediaType,
} from '../shared/ipc';

class PreloadIpcError extends Error {
  readonly code: IpcErrorCode;
  readonly details?: unknown;

  constructor(message: string, code: IpcErrorCode, details?: unknown) {
    super(message);
    this.name = 'IpcError';
    this.code = code;
    this.details = details;
  }
}

async function typedInvoke<K extends keyof IpcChannelMap>(
  channel: K,
  ...args: IpcChannelMap[K]['args']
): Promise<IpcChannelMap[K]['return']> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<
    IpcChannelMap[K]['return']
  >;
  if (result && typeof result === 'object' && 'ok' in result) {
    if (result.ok) {
      return result.data;
    }
    throw new PreloadIpcError(result.error.message, result.error.code, result.error.details);
  }
  return result as unknown as IpcChannelMap[K]['return'];
}

function typedOn<K extends keyof IpcEventMap>(
  channel: K,
  handler: (...args: IpcEventMap[K]) => void
): () => void {
  const listener = (_event: IpcRendererEvent, ...args: unknown[]) => {
    handler(...(args as IpcEventMap[K]));
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

let fallbackRequestSeq = 0;
function nextRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  fallbackRequestSeq += 1;
  return `req-${Date.now()}-${fallbackRequestSeq}`;
}

const electronApi = {
  isElectron: true,
  library: {
    load: () => typedInvoke('library:load'),
    save: (library: StoredLibrary) => typedInvoke('library:save', library),
  },
  settings: {
    get: () => typedInvoke('settings:get'),
    set: (input: SettingsUpdateInput) => typedInvoke('settings:set', input),
    testTmdb: (tmdbKey?: string) => typedInvoke('settings:testTmdb', tmdbKey),
    testSgdb: (sgdbKey?: string) => typedInvoke('settings:testSgdb', sgdbKey),
  },
  sgdb: {
    search: (query: string) => typedInvoke('sgdb:search', query),
    thumbnail: (url: string) => typedInvoke('sgdb:thumbnail', url),
    downloadPoster: (imdbId: string, url: string) =>
      typedInvoke('sgdb:downloadPoster', imdbId, url),
  },
  tmdb: {
    search: (query: string) => typedInvoke('tmdb:search', query),
    externalIds: (mediaType: TmdbSearchMediaType, tmdbId: number) =>
      typedInvoke('tmdb:externalIds', mediaType, tmdbId),
    thumbnail: (posterPath: string) => typedInvoke('tmdb:thumbnail', posterPath),
    downloadPoster: (imdbId: string, posterPath: string) =>
      typedInvoke('tmdb:downloadPoster', imdbId, posterPath),
  },
  dialog: {
    openCsv: () => typedInvoke('dialog:openCsv'),
    openJson: () => typedInvoke('dialog:openJson'),
    saveJson: (library: StoredLibrary, suggestedName: string) =>
      typedInvoke('dialog:saveJson', library, suggestedName),
    saveJpg: (bytes: Uint8Array, suggestedName: string) =>
      typedInvoke('dialog:saveJpg', bytes, suggestedName),
    saveJpgSet: (files: JpgFilePayload[], suggestedFolder: string) =>
      typedInvoke('dialog:saveJpgSet', files, suggestedFolder),
  },
  posters: {
    resolve: async (
      items: PosterResolveInput[],
      onProgress: (progress: PosterProgress) => void
    ) => {
      const requestId = nextRequestId();
      const unsubscribe = typedOn('posters:progress', (event) => {
        if (event.requestId !== requestId) return;
        const { requestId: _ignored, ...progress } = event;
        onProgress(progress);
      });
      try {
        return await typedInvoke('posters:resolve', items, requestId);
      } finally {
        unsubscribe();
      }
    },
    read: (imdbId: string) => typedInvoke('posters:read', imdbId),
    replace: (imdbId: string) => typedInvoke('posters:replace', imdbId),
  },
  gallery: {
    list: (imdbId: string, identity?: TmdbIdentity, options?: GalleryListOptions) =>
      typedInvoke('gallery:list', imdbId, identity, options),
    readImage: (
      imdbId: string,
      imageId: string,
      variant: GalleryImageVariant,
      filePath?: string,
      kind?: GalleryImageKind,
      url?: string
    ) => typedInvoke('gallery:readImage', imdbId, imageId, variant, filePath, kind, url),
    addLocal: (imdbId: string) => typedInvoke('gallery:addLocal', imdbId),
    removeLocal: (imdbId: string, imageId: string) =>
      typedInvoke('gallery:removeLocal', imdbId, imageId),
    setAsPoster: (imdbId: string, imageId: string, filePath?: string, url?: string) =>
      typedInvoke('gallery:setAsPoster', imdbId, imageId, filePath, url),
  },
  onMenuAction: (handler: (action: MenuAction) => void) => typedOn('menu:action', handler),
};

contextBridge.exposeInMainWorld('api', electronApi);
