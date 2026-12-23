import type {
  AppSettings,
  Bucket,
  GalleryImage,
  GalleryImageKind,
  GalleryImageSource,
  GalleryImageVariant,
  GalleryListOptions,
  GalleryListResult,
  JpgFilePayload,
  MenuAction,
  PosterProgress,
  PosterResolveInput,
  PosterState,
  SettingsUpdateInput,
  SgdbSearchResponse,
  SgdbSearchResult,
  TmdbIdentity,
  TmdbMediaType,
  TmdbSearchMediaType,
  TmdbSearchResponse,
  TmdbSearchResult,
} from '../shared/ipc';

export type {
  AppSettings,
  Bucket,
  GalleryImage,
  GalleryImageKind,
  GalleryImageSource,
  GalleryImageVariant,
  GalleryListOptions,
  GalleryListResult,
  JpgFilePayload,
  MenuAction,
  PosterProgress,
  PosterResolveInput,
  PosterState,
  SettingsUpdateInput,
  SgdbSearchResponse,
  SgdbSearchResult,
  TmdbIdentity,
  TmdbMediaType,
  TmdbSearchMediaType,
  TmdbSearchResponse,
  TmdbSearchResult,
};

export interface Item {
  imdbId: string;
  title: string;
  year?: number;
  titleType: string;
  genres: string[];
  rating?: number;
  runtime?: number;
  directors?: string;
  overview?: string;
  posterState: PosterState;
  tmdbId?: number;
  tmdbMediaType?: TmdbMediaType;
  tmdbSeason?: number;
  tmdbEpisode?: number;
  sgdbId?: number;
}

export interface Tier {
  id: string;
  label: string;
  subtitle?: string;
  color: string;
  itemIds: string[];
}

export interface TrashedItem {
  item: Item;
  removedAt: number;
  fromTierId?: string;
}

export interface TierList {
  id: string;
  name: string;
  bucket: Bucket;
  paletteId?: string;
  items: Record<string, Item>;
  tiers: Tier[];
  pool: string[];
  trash?: TrashedItem[];
  updatedAt: number;
}

export interface Library {
  version: 1;
  lists: TierList[];
  order: string[];
  activeId: string | null;
}

export interface SkippedRow {
  imdbId: string;
  title: string;
  titleType: string;
  reason: string;
}

export interface ImportSummary {
  sourceName: string;
  totalRows: number;
  duplicatesSkipped: number;
  counts: Record<Bucket, number>;
  skipped: SkippedRow[];
}

export interface ElectronApi {
  isElectron: boolean;
  library: {
    load: () => Promise<Library>;
    save: (library: Library) => Promise<void>;
  };
  settings: {
    get: () => Promise<AppSettings>;
    set: (input: SettingsUpdateInput) => Promise<AppSettings>;
    testTmdb: (tmdbKey?: string) => Promise<{ ok: boolean; message: string }>;
    testSgdb: (sgdbKey?: string) => Promise<{ ok: boolean; message: string }>;
  };
  sgdb: {
    search: (query: string) => Promise<SgdbSearchResponse>;
    thumbnail: (url: string) => Promise<Uint8Array | null>;
    downloadPoster: (imdbId: string, url: string) => Promise<{ ok: boolean; bytes?: Uint8Array }>;
  };
  tmdb: {
    search: (query: string) => Promise<TmdbSearchResponse>;
    externalIds: (mediaType: TmdbSearchMediaType, tmdbId: number) => Promise<{ imdbId: string | null }>;
    thumbnail: (posterPath: string) => Promise<Uint8Array | null>;
    downloadPoster: (imdbId: string, posterPath: string) => Promise<{ ok: boolean; bytes?: Uint8Array }>;
  };
  dialog: {
    openCsv: () => Promise<{ name: string; content: string } | null>;
    openJson: () => Promise<{ name: string; content: string } | null>;
    saveJson: (library: Library, suggestedName: string) => Promise<{ savedPath: string | null }>;
    saveJpg: (bytes: Uint8Array, suggestedName: string) => Promise<{ savedPath: string | null }>;
    saveJpgSet: (
      files: JpgFilePayload[],
      suggestedFolder: string
    ) => Promise<{ savedPaths: string[]; folder: string | null }>;
  };
  posters: {
    resolve: (
      items: PosterResolveInput[],
      onProgress: (progress: PosterProgress) => void
    ) => Promise<PosterProgress[]>;
    read: (imdbId: string) => Promise<Uint8Array | null>;
    replace: (imdbId: string) => Promise<{ ok: boolean; bytes?: Uint8Array }>;
  };
  gallery: {
    list: (
      imdbId: string,
      identity?: TmdbIdentity,
      options?: GalleryListOptions
    ) => Promise<GalleryListResult>;
    readImage: (
      imdbId: string,
      imageId: string,
      variant: GalleryImageVariant,
      filePath?: string,
      kind?: GalleryImageKind,
      url?: string
    ) => Promise<Uint8Array | null>;
    addLocal: (
      imdbId: string
    ) => Promise<{ ok: boolean; image?: GalleryImage; bytes?: Uint8Array }>;
    removeLocal: (imdbId: string, imageId: string) => Promise<{ ok: boolean }>;
    setAsPoster: (
      imdbId: string,
      imageId: string,
      filePath?: string,
      url?: string
    ) => Promise<{ ok: boolean; bytes?: Uint8Array }>;
  };
  onMenuAction?: (handler: (action: MenuAction) => void) => () => void;
}
