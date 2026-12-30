/** Shared domain types. Kept framework-free so engines are testable in Node. */

export type CategoryId =
  | 'people'
  | 'group'
  | 'nature'
  | 'water'
  | 'sunset'
  | 'food'
  | 'travel'
  | 'architecture'
  | 'city'
  | 'animals'
  | 'flowers'
  | 'vehicles'
  | 'adventure'
  | 'events'
  | 'interior'
  | 'art'
  | 'documents'
  | 'screenshots'
  | 'memes'
  | 'study'
  | 'night'
  | 'other'
  | 'needs-review';

export type CategorySuggestion = {
  id: CategoryId;
  /** Calibrated CLIP similarity after softmax — never shown as a % guarantee. */
  score: number;
};

export type CategoryResult = {
  primary: CategoryId;
  suggestions: CategorySuggestion[];
  /** Top-1 softmax probability (model score, not accuracy). */
  topScore: number;
  /** Difference between top-1 and top-2. */
  margin: number;
  needsReview: boolean;
  /** Which engine produced this classification. */
  engine: 'clip' | 'heuristic';
  /** Short descriptive tags, safe/non-sensitive. */
  tags: string[];
};

export type GpsPoint = { lat: number; lon: number };

export type PhotoMeta = {
  id: string;
  name: string;
  size: number;
  type: string;
  lastModified: number;
  /** Original file handle. Never copied, mutated or uploaded. */
  file: File;
  status: 'pending' | 'ready' | 'analysed' | 'failed';
  error?: string;

  /** Presentation */
  thumbBlob?: Blob;
  thumbUrl?: string;
  width?: number;
  height?: number;
  isDemo?: boolean;

  /** Exact duplicate detection (SHA-256 of original bytes) */
  sha256?: string;
  /** 64-bit difference hash, 16 hex chars */
  dhash?: string;

  /** On-device CLIP embedding, L2-normalised (512 floats). */
  embedding?: Float32Array;
  colorStats?: ColorStats;
  /** Laplacian sharpness estimate 0..1 (from the 32×32 sample). */
  sharpness?: number;

  /** Classification */
  category?: CategoryId;
  categoryResult?: CategoryResult;
  /** User override — protected from re-classification. */
  categoryLocked?: boolean;
  /** Multiple descriptive tags (category names) */
  tags?: CategoryId[];

  /** Metadata */
  dateTaken?: number | null;
  dateSource?: 'exif' | 'file' | 'unknown';
  gps?: GpsPoint | null;
  camera?: string;

  /** Duplicate/similar bookkeeping */
  duplicateGroupId?: string;
  isDuplicateCopy?: boolean;
  /** Set by the on-device screenshot heuristic. */
  isScreenshot?: boolean;
};

export type ColorStats = {
  brightness: number;
  saturation: number;
  /** Density of sharp luminance edges — text-heavy images score high. */
  edgeDensity: number;
  /** Share of near-white / near-black flat pixels. */
  flatRatio: number;
  colorfulness: number;
  /** Mean channel imbalances: G−R and B−R in −1..1. */
  greenDominance: number;
  blueDominance: number;
};

export type FolderKind = 'category' | 'date' | 'location' | 'duplicates' | 'review' | 'custom';

export type Folder = {
  id: string;
  title: string;
  kind: FolderKind;
  photoIds: string[];
  createdAt: number;
  /** Small secondary line: date range, capture note, etc. */
  hint?: string;
  /** Optional per-photo nested subfolder label used for export paths. */
  subfolders?: Record<string, string>;
  /** Folder title is meaningful even when empty (user created). */
  userCreated?: boolean;
  coverId?: string;
};

export type SortMode = 'smart' | 'category' | 'date' | 'location' | 'date-category' | 'custom';

export type Preferences = {
  mode: SortMode;
  detectExactDuplicates: boolean;
  findSimilar: boolean;
  groupByDate: boolean;
  flatDates?: boolean;
  useLocation: boolean;
  screenshotsSeparate: boolean;
  reviewUncertain: boolean;
  customName: string;
  /** Export options */
  excludeDuplicates: boolean;
  sequentialNames: boolean;
  stripMetadata: boolean;
  includeDateSubfolders: boolean;
};

export const DEFAULT_PREFERENCES: Preferences = {
  mode: 'smart',
  detectExactDuplicates: true,
  findSimilar: true,
  groupByDate: false,
  useLocation: false,
  screenshotsSeparate: true,
  reviewUncertain: true,
  customName: '',
  excludeDuplicates: true,
  sequentialNames: false,
  stripMetadata: false,
  includeDateSubfolders: false,
};

export type DuplicateGroup = {
  id: string;
  /** SHA-256 shared by every member */
  hash: string;
  photoIds: string[];
  /** Bytes that could be saved by keeping one copy. */
  reclaimableBytes: number;
  /** Suggested original: earliest capture / largest file. */
  keepId: string;
};

export type SimilarityKind = 'similar' | 'burst' | 'edited' | 'uncertain';

export type SimilarGroup = {
  id: string;
  kind: SimilarityKind;
  photoIds: string[];
  /** Best pairwise evidence, for explanation in the UI */
  evidence: { a: string; b: string; cosine: number; hamming: number; secondsApart: number | null }[];
  suggestedKeepId: string;
  /** User decisions: excluded ids */
  excludedIds: string[];
};

export type Phase =
  | 'idle'
  | 'importing'
  | 'preparing'
  | 'orbiting'
  | 'absorbing'
  | 'analysing'
  | 'classifying'
  | 'distributing'
  | 'review'
  | 'exporting'
  | 'complete'
  | 'cancelled'
  | 'error';

export type Stage = 'landing' | 'workspace';

export type ModelState = 'idle' | 'loading' | 'ready' | 'unavailable';

export type Progress = {
  total: number;
  analysed: number;
  classified: number;
  failed: number;
  /** Human readable real event */
  message: string;
  /** 0..1 for the current heavy step (model download / analysis) */
  ratio: number;
};

export type ToastMessage = {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
};
