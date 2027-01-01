import { create } from 'zustand';
import { buildFolders } from '@/features/sorting/folders';
import {
  DEFAULT_PREFERENCES,
  type DuplicateGroup,
  type Folder,
  type ModelState,
  type Phase,
  type PhotoMeta,
  type Preferences,
  type Progress,
  type SimilarGroup,
  type Stage,
  type ToastMessage,
} from '@/types/photo';

export type PerformanceRecord = {
  analysisMs: number | null;
  classificationMs: number | null;
  totalMs: number | null;
  peakAnimated: number;
  sampledFps: number | null;
  engine: 'clip' | 'heuristic' | null;
  animatedCount: number;
};

export type ExportState = {
  active: boolean;
  done: number;
  total: number;
  label: string;
  error: string | null;
};

/**
 * Duplicate bookkeeping captured alongside every folder-history snapshot, so
 * undoing a keeper change (or undoing a folder edit made after one) restores
 * the matching Duplicates folder, keeper and copy flags together.
 */
export type KeeperSnapshot = {
  duplicates: DuplicateGroup[];
  copyFlags: Record<string, boolean>;
};

export type SessionState = {
  stage: Stage;
  lastExport: string | null;
  flightIds: string[];
  compactWaves: boolean;
  waveIndex: number;
  skipMotion: boolean;
  pendingFiles: File[];
  phase: Phase;
  collectionName: string;
  photos: Record<string, PhotoMeta>;
  photoOrder: string[];
  prefs: Preferences;
  folders: Folder[];
  past: Folder[][];
  future: Folder[][];
  pastDup: KeeperSnapshot[];
  futureDup: KeeperSnapshot[];
  duplicates: DuplicateGroup[];
  similarGroups: SimilarGroup[];
  /** Folder id → photo ids in the order they landed during the animation. */
  landedByFolder: Record<string, string[]>;
  /** Bumped whenever landing progress changes, for cheap subscriptions. */
  landingTick: number;
  progress: Progress;
  importing: boolean;
  modelState: ModelState;
  modelProgress: number;
  modelError: string | null;
  activeFolderId: string | null;
  toasts: ToastMessage[];
  soundOn: boolean;
  /** Cinematic animation preference (can be turned off even without OS reduced-motion). */
  animate: boolean;
  reducedMotion: boolean;
  lightweight: boolean;
  exportState: ExportState;
  error: string | null;
  demoLoaded: boolean;
  /** False when WebGL is unavailable — the flow then runs without the canvas. */
  sceneAvailable: boolean;
  performance: PerformanceRecord;
  startedAt: number | null;
  completedAt: number | null;

  // actions
  reset: () => void;
  setStage: (stage: Stage) => void;
  setPhase: (phase: Phase) => void;
  setCollectionName: (name: string) => void;
  addPhotos: (photos: PhotoMeta[]) => void;
  patchPhoto: (id: string, patch: Partial<PhotoMeta>) => void;
  patchPhotos: (patches: Record<string, Partial<PhotoMeta>>) => void;
  setPrefs: (patch: Partial<Preferences>) => void;
  setFolders: (folders: Folder[], opts?: { history?: boolean }) => void;
  undo: () => void;
  redo: () => void;
  recordLanding: (folderId: string, photoId: string) => void;
  resetLanding: () => void;
  setDuplicates: (groups: DuplicateGroup[]) => void;
  setSimilarGroups: (groups: SimilarGroup[]) => void;
  setExcludedFromGroup: (groupId: string, excluded: string[]) => void;
  setDuplicateKeeper: (groupId: string, keepId: string) => void;
  setProgress: (patch: Partial<Progress>) => void;
  setImporting: (v: boolean) => void;
  setModel: (state: ModelState, progress?: number, error?: string | null) => void;
  setActiveFolder: (id: string | null) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'> & { id?: string }) => void;
  dismissToast: (id: string) => void;
  toggleSound: () => void;
  setAnimate: (v: boolean) => void;
  setReducedMotion: (v: boolean) => void;
  setLightweight: (v: boolean) => void;
  setExportState: (patch: Partial<ExportState>) => void;
  setError: (message: string | null) => void;
  setDemoLoaded: (v: boolean) => void;
  setSceneAvailable: (v: boolean) => void;
  setPerformance: (patch: Partial<PerformanceRecord>) => void;
  setTimestamps: (startedAt: number | null, completedAt?: number | null) => void;
};

const EMPTY_PROGRESS: Progress = { total: 0, analysed: 0, classified: 0, failed: 0, message: '', ratio: 0 };

let toastSeq = 0;

function cloneFolders(folders: Folder[]): Folder[] {
  return folders.map((f) => ({
    ...f,
    photoIds: [...f.photoIds],
    ...(f.subfolders ? { subfolders: { ...f.subfolders } } : {}),
  }));
}

function cloneDuplicates(duplicates: DuplicateGroup[]): DuplicateGroup[] {
  return duplicates.map((g) => ({ ...g, photoIds: [...g.photoIds] }));
}

function keeperSnapshot(s: Pick<SessionState, 'duplicates' | 'photos' | 'photoOrder'>): KeeperSnapshot {
  const copyFlags: Record<string, boolean> = {};
  for (const id of s.photoOrder) copyFlags[id] = Boolean(s.photos[id]?.isDuplicateCopy);
  return { duplicates: cloneDuplicates(s.duplicates), copyFlags };
}

/** Applies a keeper snapshot to the photos map (flags only; no-op for unknown ids). */
function applyKeeperSnapshot(
  photos: Record<string, PhotoMeta>,
  snap: KeeperSnapshot | undefined,
): Record<string, PhotoMeta> {
  if (!snap) return photos;
  let changed = false;
  const next = { ...photos };
  for (const [id, isCopy] of Object.entries(snap.copyFlags)) {
    const p = next[id];
    if (p && Boolean(p.isDuplicateCopy) !== isCopy) {
      next[id] = { ...p, isDuplicateCopy: isCopy };
      changed = true;
    }
  }
  return changed ? next : photos;
}

export const useSession = create<SessionState>((set) => ({
  stage: 'landing',
  lastExport: null,
  flightIds: [],
  compactWaves: false,
  waveIndex: 0,
  skipMotion: false,
  pendingFiles: [],
  phase: 'idle',
  collectionName: 'My collection',
  photos: {},
  photoOrder: [],
  prefs: { ...DEFAULT_PREFERENCES },
  folders: [],
  past: [],
  future: [],
  pastDup: [],
  futureDup: [],
  duplicates: [],
  similarGroups: [],
  landedByFolder: {},
  landingTick: 0,
  progress: { ...EMPTY_PROGRESS },
  importing: false,
  modelState: 'idle',
  modelProgress: 0,
  modelError: null,
  activeFolderId: null,
  toasts: [],
  soundOn: false,
  animate: true,
  reducedMotion: false,
  lightweight: false,
  exportState: { active: false, done: 0, total: 0, label: '', error: null },
  error: null,
  demoLoaded: false,
  sceneAvailable: true,
  performance: {
    analysisMs: null,
    classificationMs: null,
    totalMs: null,
    peakAnimated: 0,
    sampledFps: null,
    engine: null,
    animatedCount: 0,
  },
  startedAt: null,
  completedAt: null,

  reset: () =>
    set({
      stage: 'landing',
      lastExport: null,
      flightIds: [],
      compactWaves: false,
      waveIndex: 0,
      skipMotion: false,
      pendingFiles: [],
      phase: 'idle',
      collectionName: 'My collection',
      photos: {},
      photoOrder: [],
      prefs: { ...DEFAULT_PREFERENCES },
      folders: [],
      past: [],
      future: [],
      pastDup: [],
      futureDup: [],
      duplicates: [],
      similarGroups: [],
      landedByFolder: {},
      landingTick: 0,
      progress: { ...EMPTY_PROGRESS },
      importing: false,
      modelState: 'idle',
      modelProgress: 0,
      modelError: null,
      activeFolderId: null,
      toasts: [],
      exportState: { active: false, done: 0, total: 0, label: '', error: null },
      error: null,
      demoLoaded: false,
      performance: {
        analysisMs: null,
        classificationMs: null,
        totalMs: null,
        peakAnimated: 0,
        sampledFps: null,
        engine: null,
        animatedCount: 0,
      },
      startedAt: null,
      completedAt: null,
    }),
  setStage: (stage) => set({ stage }),
  setPhase: (phase) => set({ phase }),
  setCollectionName: (collectionName) => set({ collectionName }),
  addPhotos: (incoming) =>
    set((s) => {
      const photos = { ...s.photos };
      const order = [...s.photoOrder];
      for (const p of incoming) {
        if (!photos[p.id]) order.push(p.id);
        photos[p.id] = p;
      }
      return { photos, photoOrder: order };
    }),
  patchPhoto: (id, patch) =>
    set((s) => (s.photos[id] ? { photos: { ...s.photos, [id]: { ...s.photos[id], ...patch } } } : s)),
  patchPhotos: (patches) =>
    set((s) => {
      const photos = { ...s.photos };
      let changed = false;
      for (const [id, patch] of Object.entries(patches)) {
        if (!photos[id]) continue;
        photos[id] = { ...photos[id], ...patch };
        changed = true;
      }
      return changed ? { photos } : s;
    }),
  setPrefs: (patch) => set((s) => ({ prefs: { ...s.prefs, ...patch } })),
  setFolders: (folders, opts) =>
    set((s) => {
      const next = cloneFolders(folders);
      if (opts?.history === false) return { folders: next };
      const snapshot = cloneFolders(s.folders);
      return {
        folders: next,
        past: [...s.past.slice(-29), snapshot],
        future: [],
        pastDup: [...s.pastDup.slice(-29), keeperSnapshot(s)],
        futureDup: [],
      };
    }),
  undo: () =>
    set((s) => {
      if (s.past.length === 0) return s;
      const prev = s.past[s.past.length - 1];
      const prevDup = s.pastDup[s.pastDup.length - 1];
      const current = cloneFolders(s.folders);
      return {
        folders: cloneFolders(prev),
        past: s.past.slice(0, -1),
        future: [current, ...s.future].slice(0, 30),
        ...(prevDup
          ? { duplicates: cloneDuplicates(prevDup.duplicates), photos: applyKeeperSnapshot(s.photos, prevDup) }
          : {}),
        pastDup: prevDup ? s.pastDup.slice(0, -1) : s.pastDup,
        futureDup: prevDup ? [keeperSnapshot(s), ...s.futureDup].slice(0, 30) : s.futureDup,
      };
    }),
  redo: () =>
    set((s) => {
      if (s.future.length === 0) return s;
      const next = s.future[0];
      const nextDup = s.futureDup[0];
      const current = cloneFolders(s.folders);
      return {
        folders: cloneFolders(next),
        past: [...s.past, current],
        future: s.future.slice(1),
        ...(nextDup
          ? { duplicates: cloneDuplicates(nextDup.duplicates), photos: applyKeeperSnapshot(s.photos, nextDup) }
          : {}),
        pastDup: nextDup ? [...s.pastDup, keeperSnapshot(s)].slice(-30) : s.pastDup,
        futureDup: nextDup ? s.futureDup.slice(1) : s.futureDup,
      };
    }),
  recordLanding: (folderId, photoId) =>
    set((s) => {
      const prev = s.landedByFolder[folderId] ?? [];
      if (prev.includes(photoId)) return s;
      return {
        landedByFolder: { ...s.landedByFolder, [folderId]: [...prev, photoId] },
        landingTick: s.landingTick + 1,
      };
    }),
  resetLanding: () => set({ landedByFolder: {}, landingTick: 0 }),
  setDuplicates: (duplicates) =>
    set((s) => {
      const patches: Record<string, Partial<PhotoMeta>> = {};
      const copyIds = new Set<string>();
      for (const g of duplicates) {
        for (const id of g.photoIds) {
          patches[id] = { duplicateGroupId: g.id };
          if (id !== g.keepId) copyIds.add(id);
        }
      }
      for (const id of s.photoOrder) {
        const patch = patches[id];
        patches[id] = patch
          ? { ...patch, isDuplicateCopy: copyIds.has(id) }
          : { isDuplicateCopy: false, duplicateGroupId: undefined };
      }
      const photos = { ...s.photos };
      for (const [id, patch] of Object.entries(patches)) if (photos[id]) photos[id] = { ...photos[id], ...patch };
      return { duplicates, photos };
    }),
  setSimilarGroups: (similarGroups) => set({ similarGroups }),
  setExcludedFromGroup: (groupId, excluded) =>
    set((s) => ({
      similarGroups: s.similarGroups.map((g) => (g.id === groupId ? { ...g, excludedIds: excluded } : g)),
    })),
  setDuplicateKeeper: (groupId, keepId) =>
    set((s) => {
      const group = s.duplicates.find((g) => g.id === groupId);
      const keeper = s.photos[keepId];
      if (!group || !keeper || !group.photoIds.includes(keepId)) return s;
      const memberIds = new Set(group.photoIds);
      const copies = group.photoIds.filter((id) => id !== keepId);

      // Rebuild folder membership for the group from scratch so the new keeper
      // leaves Duplicates and returns to the folder its category belongs to.
      const folders = cloneFolders(s.folders).map((f) => ({
        ...f,
        photoIds: f.photoIds.filter((id) => !memberIds.has(id)),
      }));
      const dupIdx = folders.findIndex((f) => f.kind === 'duplicates');
      if (dupIdx >= 0) {
        folders[dupIdx] = { ...folders[dupIdx], photoIds: [...folders[dupIdx].photoIds, ...copies] };
      } else if (copies.length > 0) {
        folders.push({
          id: 'f_duplicates_duplicates',
          title: 'Duplicates',
          kind: 'duplicates',
          photoIds: [...copies],
          createdAt: Date.now(),
          hint: 'Byte-identical copies · excluded from export by default',
        });
      }
      // Keep the user's chosen folder and nesting even after a rename or merge.
      const previous = s.folders.find((f) => f.kind !== 'duplicates' && f.photoIds.includes(group.keepId));
      const restored = folders.find((f) => f.id === previous?.id);
      if (previous && restored) {
        restored.photoIds.splice(previous.photoIds.indexOf(group.keepId), 0, keepId);
        if (restored.coverId === group.keepId) restored.coverId = keepId;
        if (restored.subfolders?.[group.keepId]) {
          restored.subfolders[keepId] = restored.subfolders[group.keepId];
          delete restored.subfolders[group.keepId];
        }
      } else if (keeper.category) {
        const targetList = buildFolders({
          photos: [{ ...keeper, status: 'analysed', isDuplicateCopy: false }],
          prefs: s.prefs,
          duplicates: [],
          collectionName: s.collectionName,
        });
        const target = targetList[0];
        if (target) {
          const existing = folders.find((f) => f.kind === target.kind && f.title === target.title);
          if (existing) {
            existing.photoIds.push(keepId);
            if (target.subfolders?.[keepId]) {
              existing.subfolders = { ...(existing.subfolders ?? {}), [keepId]: target.subfolders[keepId] };
            }
          } else {
            const created: Folder = {
              ...target,
              id: `f_${target.kind}_${Date.now().toString(36)}`,
              createdAt: Date.now(),
            };
            const insertAt = folders.findIndex((f) => f.kind === 'duplicates' || f.title === 'Needs Review');
            if (insertAt >= 0) folders.splice(insertAt, 0, created);
            else folders.push(created);
          }
        }
      }

      const photos = { ...s.photos };
      for (const id of group.photoIds) {
        if (photos[id]) photos[id] = { ...photos[id], duplicateGroupId: group.id, isDuplicateCopy: id !== keepId };
      }
      const reclaimableBytes = copies.reduce((n, id) => n + (photos[id]?.size ?? 0), 0);
      const duplicates = s.duplicates.map((g) => (g.id === groupId ? { ...g, keepId, reclaimableBytes } : g));
      return {
        duplicates,
        photos,
        folders,
        past: [...s.past.slice(-29), cloneFolders(s.folders)],
        future: [],
        pastDup: [...s.pastDup.slice(-29), keeperSnapshot(s)],
        futureDup: [],
        landedByFolder: {},
        landingTick: s.landingTick + 1,
      };
    }),
  setProgress: (patch) => set((s) => ({ progress: { ...s.progress, ...patch } })),
  setImporting: (importing) => set({ importing }),
  setModel: (modelState, modelProgress, modelError = null) =>
    set((s) => ({ modelState, modelProgress: modelProgress ?? s.modelProgress, modelError })),
  setActiveFolder: (activeFolderId) => set({ activeFolderId }),
  pushToast: (toast) => {
    const id = toast.id ?? `toast_${++toastSeq}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    if (typeof window !== 'undefined') {
      window.setTimeout(
        () => {
          useSession.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
        },
        toast.tone === 'error' ? 8000 : 4600,
      );
    }
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
  setAnimate: (animate) => set({ animate }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setLightweight: (lightweight) => set({ lightweight }),
  setExportState: (patch) => set((s) => ({ exportState: { ...s.exportState, ...patch } })),
  setError: (error) => set({ error }),
  setDemoLoaded: (demoLoaded) => set({ demoLoaded }),
  setSceneAvailable: (sceneAvailable) => set({ sceneAvailable }),
  setPerformance: (patch) => set((s) => ({ performance: { ...s.performance, ...patch } })),
  setTimestamps: (startedAt, completedAt) =>
    set((s) => ({ startedAt, completedAt: completedAt === undefined ? s.completedAt : completedAt })),
}));

export function exportSnapshot(s: SessionState) {
  return JSON.stringify([s.collectionName, s.folders, s.prefs, s.similarGroups.map((group) => group.excludedIds)]);
}
export function needsWarning(s: SessionState) {
  return (
    !s.demoLoaded &&
    s.photoOrder.some((id) => s.photos[id].status !== 'failed') &&
    (s.phase !== 'complete' || s.lastExport !== exportSnapshot(s))
  );
}
