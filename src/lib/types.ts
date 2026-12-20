export type Kind = 'image' | 'video';

export interface Item {
  /** Grok asset id (or demo id). */
  id: string;
  kind: Kind;
  prompt: string;
  /** Aspect ratio as integers, e.g. 2:3. */
  w: number;
  h: number;
  /** Epoch ms. */
  createdAt: number;
  model: string;
  mode: string | null;
  seed: number | null;
  fav: boolean;
  rating: number;
  /** Id of the source image this item was generated from (image → video chain). */
  parent: string | null;
  /** Variation group key; items sharing it are shown as variations. */
  variant: string | null;
  colls: string[];
  notes: string;
  /** Video duration, formatted m:ss. */
  dur: string | null;
  /** Full-size media URL (assets.grok.com/…), if known. */
  mediaUrl: string | null;
  /** Smaller preview URL, if the export carries one. */
  thumbUrl: string | null;
  /** Base64 thumbhash placeholder. */
  thumbhash: string | null;
  rRated: boolean;
  /** Hue for the striped placeholder (0–360). */
  hue: number;
  /** Link to the post on grok.com. */
  grokUrl: string;

  // ---- from Grok's asset data (optional: older libraries / exports lack them) ----
  /** Uploaded by you (input photos) or made by the model. */
  source?: 'generated' | 'upload';
  /** e.g. image/jpeg, video/mp4. */
  mime?: string | null;
  /** sourceConversationId: the Imagine conversation the asset was created in. */
  conv?: string | null;
  /** Title of that conversation, when the data carries one. */
  convTitle?: string | null;
  /** inputAssets: ids of the assets this one was generated from. */
  inputs?: string[];
  /** rootAssetId: first asset of the generation chain. */
  root?: string | null;
  /** responseId: one generation request (several images at once). */
  response?: string | null;
  /** Generation type from mediaGenInput, e.g. textToImage, imageToImage, imageToVideo. */
  gen?: string | null;
  /** When the full asset record (GET /rest/assets/<id>) was last fetched. */
  detailAt?: number;

  // ---- your decisions / archive state ----
  /** Review decision: kept (the take you want) or rejected (hidden everywhere unless asked for). */
  pick?: 'keep' | 'reject';
  /** Seen in a complete asset listing from Grok (so its absence later means it was deleted there). */
  listed?: boolean;
  /** Epoch ms when a complete listing no longer had it: deleted on Grok, kept here. */
  gone?: number;
  /**
   * Where the asset was made. Absent = Grok Imagine (everything so far). Lineage is generic:
   * `inputs` / `parent` point at the items an asset was made from, whatever the source.
   */
  origin?: Origin;
}

export type Origin = 'grok' | 'comfyui' | 'hf' | 'local';
export type SearchSort = 'newest' | 'oldest';

/**
 * A project (stored as a collection for compatibility): the assets you gathered for an idea,
 * the scenes planned from them, and the film those scenes make.
 */
export interface Collection {
  id: string;
  name: string;
  /** Free text, e.g. what this scene is about / where to take it next. */
  note?: string;
  /** Storyboard: scenes in film order (start frame from the project's assets → clip). */
  scenes?: Scene[];
  /** Grok conversations whose items belong here (auto-grouping adds new ones). */
  convs?: string[];
  /** Items taken out by hand: auto-grouping won't add them again. */
  removed?: string[];
}

/** Full-screen "pick an asset from the pool" overlay (scene start frame / clip). */
export interface AssetPick {
  title: string;
  items: Item[];
  /** Start on this filter. */
  kind?: 'all' | 'image' | 'video';
  run: (id: string) => void;
}

/** "Pick a collection" sheet (move / merge into / add to). */
export interface Picker {
  title: string;
  exclude: string[];
  /** Offer "New collection" at the bottom. */
  allowNew?: boolean;
  /** Name for a collection created from the picker (default "Collection N"). */
  newName?: string;
  run: (id: string) => void;
}

export interface ImportRecord {
  at: number;
  added: number;
  updated: number;
  source: string;
}

export interface Settings {
  layout: 'masonry' | 'grid';
  /** Legacy (smart groups were removed); kept so stored settings still load. */
  showSmartStrip?: boolean;
  hideRRated: boolean;
  loadMedia: boolean;
  /** Library view: by date, conversation, generation chain, or grouped (collections as stacks). */
  view: 'date' | 'dateConv' | 'chains' | 'videos' | 'grouped';
  /** Chains view: most recently updated or longest first. */
  chainSort?: 'recent' | 'longest';
  /** Sort direction for all views. */
  newestFirst: boolean;
  /** Tile height in px for the library / collection grids. */
  tileSize?: number;
  /** Library shows only items that aren't in any collection yet. */
  hideCollected?: boolean;
  /** A collection per conversation (2+ items); new items of it join automatically. */
  autoGroupConv?: boolean;
  /** Conversations whose auto collection was deleted: not created again. */
  autoSkip?: string[];
  /** Library shows only rejected items (to bring some back); otherwise rejected ones are hidden. */
  showRejected?: boolean;
  /** Home: items created after this were not looked at yet ("New"). */
  seenAt?: number;
  /** Search results: order (newest / oldest first, or by prompt type) and grouping by prompt. */
  searchSort?: SearchSort;
  searchGroup?: boolean;
  /** Prompt-type filters (text-to-image, image edit …); empty = all. Library views / search. */
  typeFilter?: string[];
  searchTypes?: string[];
}

/**
 * One shot of a film: a start frame from the pool (generated into a short video in Grok)
 * or a finished clip, plus the prompt / notes used to plan it.
 */
export interface Scene {
  id: string;
  /** Pool asset the video is made from (usually an image; a video if the clip is used as is). */
  start?: string;
  /** Prompt for the video generation (prefilled from the start asset). */
  prompt: string;
  note?: string;
  /** The generated clip chosen for this scene. */
  video?: string;
}

/** Legacy film (before projects): migrated into a project on load. */
export interface Film {
  id: string;
  name: string;
  /** Collection ids whose items form the pool. */
  pool: string[];
  scenes: Scene[];
  createdAt: number;
}

export interface Persisted {
  version: 1;
  items: Item[];
  colls: Collection[];
  films?: Film[];
  settings: Settings;
  history: ImportRecord[];
  recents: string[];
  lastImport: number | null;
  demo: boolean;
}

export type Screen = 'home' | 'library' | 'detail' | 'search' | 'collections' | 'collection' | 'review' | 'offline' | 'sync';
export type SourceFilter = 'all' | 'generated' | 'upload';
export type Scope = 'all' | 'prompt' | 'notes' | 'meta';
