/**
 * Session controller — the orchestration layer between UI events, the
 * processing engines and the animation state machine.
 *
 * Processing and animation are deliberately decoupled: the analysis pipeline
 * never waits for a frame, and the cinematic timeline never blocks results.
 * They meet at two points only:
 *   • results ready → finish any remaining capture or go straight to review
 *   • capture done → distribute representatives to the assigned folders
 * Watchdogs guarantee those handshakes can never deadlock the app.
 */
import { representatives } from './representatives';
import { sound } from '@/audio/soundEngine';
import { ClassifierClient } from '@/features/classification/client';
import { classifyPhoto } from '@/features/classification/classify';
import { screenshotLikelihood } from '@/features/classification/heuristics';
import { analyseFiles, type ImageAnalysisResult } from '@/features/import/analysis';
import { SIMILARITY_DEFAULTS, buildDuplicateGroups, buildSimilarGroups } from '@/features/duplicates/similarity';
import { buildFolders } from '@/features/sorting/folders';
import { useSession } from '@/store/session';
import type { CategoryId, Folder, Phase, PhotoMeta } from '@/types/photo';
import { uid } from '@/utilities/format';

const ACTIVE_PHASES: Phase[] = [
  'importing',
  'preparing',
  'orbiting',
  'absorbing',
  'analysing',
  'classifying',
  'distributing',
];

let importAbort: AbortController | null = null;
let sortAbort: AbortController | null = null;
let classifier: ClassifierClient | null = null;
let modelLoad: Promise<boolean> | null = null;
let absorbedWaiter: (() => void) | null = null;
let distributedWaiter: (() => void) | null = null;

let lastPhaseAt = 0;

export function isActivePhase(phase: Phase): boolean {
  return ACTIVE_PHASES.includes(phase);
}

export function skipAnimation() {
  sound.fade();
  useSession.setState({ skipMotion: true });
  notifyAbsorbed();
  notifyDistributed();
}

function waitForHandshake(kind: 'absorbed' | 'distributed', timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    if (kind === 'absorbed') absorbedWaiter = finish;
    else distributedWaiter = finish;
  });
}

/** Called by the animation director when every thumbnail has been absorbed. */
export function notifyAbsorbed(): void {
  absorbedWaiter?.();
  absorbedWaiter = null;
}

/** Called by the animation director when every thumbnail has landed in a folder. */
export function notifyDistributed(): void {
  distributedWaiter?.();
  distributedWaiter = null;
}

function cinematicActive(): boolean {
  const s = useSession.getState();
  return !document.hidden && !s.skipMotion && s.animate && !s.reducedMotion && s.sceneAvailable;
}

function guessCollectionName(files: File[]): string {
  for (const f of files) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
    if (rel && rel.includes('/')) {
      const top = rel.split('/')[0].trim();
      if (top) return top.slice(0, 60);
    }
  }
  return 'My collection';
}

/* ------------------------------------------------------------------ import */

function applyAnalysis(id: string, result: ImageAnalysisResult): void {
  const store = useSession.getState();
  const photo = store.photos[id];
  if (!photo) {
    if (result.ok) result.thumbBitmap.close();
    return;
  }
  if (!result.ok) {
    store.patchPhoto(id, { status: 'failed', error: result.message });
    return;
  }
  const thumbUrl = URL.createObjectURL(result.previewBlob);
  const signals = {
    width: result.width,
    height: result.height,
    type: photo.type || 'image/jpeg',
    stats: result.stats,
    sharpness: result.sharpness,
  };
  store.patchPhoto(id, {
    status: 'ready',
    thumbBlob: result.thumbBlob,
    thumbUrl,
    width: result.width,
    height: result.height,
    sha256: result.sha256,
    dhash: result.dhash,
    colorStats: result.stats,
    sharpness: result.sharpness,
    isScreenshot: screenshotLikelihood(signals) >= 0.72,
    dateTaken: result.dateTaken ?? photo.lastModified,
    dateSource: result.dateTaken ? 'exif' : 'file',
    gps: result.gps,
    camera: result.camera,
  });
  result.thumbBitmap.close();
}

/**
 * Adds files to the session and analyses them with the worker pool.
 * With `autoStart` (or when re-sorting an existing organised session) the
 * gravitational sort begins as soon as the import completes.
 */
export async function importFiles(
  files: File[],
  opts: { demo?: boolean; autoStart?: boolean; confirmed?: boolean } = {},
): Promise<void> {
  if (files.length === 0) return;
  const current = useSession.getState();
  if (current.phase === 'exporting' || (opts.demo && current.photoOrder.length)) return;
  if (
    !opts.confirmed &&
    !opts.demo &&
    (current.demoLoaded || current.past.length > 0 || current.similarGroups.some((g) => g.excludedIds.length))
  ) {
    useSession.setState({ pendingFiles: files });
    return;
  }
  if (isActivePhase(current.phase)) {
    current.pushToast({
      tone: 'info',
      title: 'One moment',
      detail: 'Finish or cancel the current sort before adding more photos.',
    });
    return;
  }
  useSession.setState({ skipMotion: false });
  sound.fade();
  sound.tick();
  const hadResults = current.folders.length > 0;
  if (hadResults) {
    current.pushToast({
      tone: 'info',
      title: 'Sorting again with the new photos',
      detail: 'Folder changes you made by hand will be replaced by fresh suggestions.',
    });
  }
  importAbort?.abort();
  importAbort = new AbortController();
  const signal = importAbort.signal;

  const existingIds = new Set(current.photoOrder);
  const fresh: PhotoMeta[] = [];
  for (const file of files) {
    const id = uid('p');
    if (existingIds.has(id)) continue;
    fresh.push({
      id,
      name: file.name || 'photo',
      size: file.size,
      type: file.type,
      lastModified: file.lastModified || Date.now(),
      file,
      status: 'pending',
      isDemo: opts.demo,
    });
  }

  useSession.setState({
    stage: 'workspace',
    demoLoaded: Boolean(opts.demo),
    phase: 'importing',
    error: null,
    activeFolderId: null,
    folders: hadResults ? [] : current.folders,
    past: hadResults ? [] : current.past,
    future: hadResults ? [] : current.future,
    pastDup: hadResults ? [] : current.pastDup,
    futureDup: hadResults ? [] : current.futureDup,
    duplicates: hadResults ? [] : current.duplicates,
    similarGroups: hadResults ? [] : current.similarGroups,
    landedByFolder: {},
    collectionName:
      current.photoOrder.length === 0
        ? opts.demo
          ? 'Sample collection (demo)'
          : guessCollectionName(files)
        : current.collectionName,
  });
  useSession.getState().addPhotos(fresh);
  useSession.getState().setImporting(true);
  const total = useSession.getState().photoOrder.length;
  useSession.getState().setProgress({
    total,
    analysed: 0,
    classified: 0,
    failed: 0,
    message: 'Reading your photos on this device',
    ratio: 0,
  });
  const t0 = performance.now();
  let doneCount = 0;
  let failedCount = 0;

  try {
    await analyseFiles(
      fresh.map((p) => ({ id: p.id, file: p.file })),
      {
        signal,
        onResult: (id, result) => {
          if (signal.aborted) {
            if (result.ok) result.thumbBitmap.close();
            return;
          }
          applyAnalysis(id, result);
          if (!result.ok) failedCount++;
          doneCount++;
          useSession.getState().setProgress({
            total: fresh.length,
            analysed: doneCount - failedCount,
            failed: failedCount,
            message: 'Reading your photos',
            ratio: fresh.length ? doneCount / fresh.length : 1,
          });
        },
      },
    );
  } catch (err) {
    if (!signal.aborted)
      useSession.getState().setError(err instanceof Error ? err.message : 'Import failed unexpectedly.');
  }

  if (signal.aborted) {
    // Roll back only this import. A newer session may already be running.
    if (signal !== importAbort?.signal) return;
    const live = useSession.getState();
    for (const p of fresh) {
      const url = live.photos[p.id]?.thumbUrl;
      if (url) URL.revokeObjectURL(url);
    }
    useSession.setState({
      photos: current.photos,
      photoOrder: current.photoOrder,
      folders: current.folders,
      phase: current.phase,
      stage: current.stage,
      importing: false,
      demoLoaded: current.demoLoaded,
      past: current.past,
      future: current.future,
      pastDup: current.pastDup,
      futureDup: current.futureDup,
      duplicates: current.duplicates,
      similarGroups: current.similarGroups,
      progress: current.progress,
    });
    return;
  }

  const store = useSession.getState();
  store.setImporting(false);
  store.setPhase('idle');
  store.setPerformance({ analysisMs: performance.now() - t0 });

  const all = store.photoOrder.map((id) => store.photos[id]).filter(Boolean);
  const ready = all.filter((p) => p.status === 'ready' || p.status === 'analysed');
  const failed = all.filter((p) => p.status === 'failed');
  store.setProgress({ total: all.length, analysed: ready.length, failed: failed.length, message: '', ratio: 1 });

  if (failed.length > 0) {
    const unsupported = failed.filter((p) => /HEIC|HEIF|GIF|SVG|not supported|not a supported/i.test(p.error ?? ''));
    store.pushToast({
      tone: 'warning',
      title: `${failed.length} ${failed.length === 1 ? 'file was' : 'files were'} skipped`,
      detail:
        unsupported.length > 0 ? unsupported[0].error : `${failed[0].name}: ${failed[0].error ?? 'could not be read'}`,
    });
  }

  if (ready.length === 0) {
    store.setPhase('error');
    store.setError('None of the selected files could be read as photographs.');
    store.pushToast({
      tone: 'error',
      title: 'No readable photographs',
      detail: 'Supported formats are JPEG, PNG, WebP and AVIF. HEIC files need converting first.',
    });
    return;
  }

  if (hadResults && !fresh.some((p) => store.photos[p.id]?.status === 'ready')) {
    useSession.setState({
      phase: 'complete',
      folders: current.folders,
      past: current.past,
      future: current.future,
      pastDup: current.pastDup,
      futureDup: current.futureDup,
      duplicates: current.duplicates,
      similarGroups: current.similarGroups,
    });
    return;
  }
  if (opts.autoStart || hadResults) {
    await startSorting();
  } else {
    store.setPhase('idle');
  }
}

/* -------------------------------------------------------------- classifier */

function ensureModel(): Promise<boolean> {
  if (modelLoad) return modelLoad;
  if (!classifier) classifier = new ClassifierClient();
  const store = useSession.getState();
  store.setModel('loading', 0, null);
  const client = classifier;
  modelLoad = client
    .init({
      onProgress: (ratio) => {
        useSession.getState().setModel('loading', ratio, null);
      },
      onReady: () => {
        useSession.getState().setModel('ready', 1, null);
      },
      onError: (message) => {
        useSession.getState().setModel('unavailable', 0, message);
      },
    })
    .then((ok) => {
      if (!ok && classifier === client) {
        client.dispose();
        classifier = null;
        modelLoad = null;
      }
      return ok;
    })
    .catch(() => {
      if (client !== classifier) return false;
      useSession.getState().setModel('unavailable', 0, 'The on-device model could not start.');
      modelLoad = null;
      return false;
    });
  return modelLoad;
}

/* -------------------------------------------------------------- processing */

type ProcessingResult = { ok: boolean; engine: 'clip' | 'heuristic' | null; folders: Folder[] };

async function runProcessing(signal: AbortSignal): Promise<ProcessingResult> {
  const store = useSession.getState();
  const currentPhotos = () => {
    const s = useSession.getState();
    return s.photoOrder.map((id) => s.photos[id]).filter((p): p is PhotoMeta => Boolean(p));
  };
  const analysed = currentPhotos().filter((p) => p.status === 'ready' || p.status === 'analysed');
  if (analysed.length === 0) return { ok: false, engine: null, folders: [] };

  // 1 — exact duplicates (SHA-256 already computed in the workers)
  store.setProgress({ message: 'Finding exact duplicates' });
  const dupGroups = useSession.getState().prefs.detectExactDuplicates ? buildDuplicateGroups(analysed) : [];
  useSession.getState().setDuplicates(dupGroups);
  if (signal.aborted) return { ok: false, engine: null, folders: [] };

  // 2 — on-device CLIP embeddings
  store.setProgress({ message: 'Starting the on-device vision model', ratio: 0 });
  const classStart = performance.now();
  const modelOk = await ensureModel();
  if (signal.aborted) return { ok: false, engine: null, folders: [] };

  const embeddings = new Map<string, Float32Array>();
  const byHash = new Map<string, Float32Array>();
  let engine: 'clip' | 'heuristic' = 'heuristic';
  if (modelOk && classifier) {
    engine = 'clip';
    const ids = analysed.filter((p) => p.thumbBlob).map((p) => p.id);
    let done = 0;
    for (const id of ids) {
      if (signal.aborted) break;
      const photo = useSession.getState().photos[id];
      if (!photo?.thumbBlob) continue;
      try {
        const emb =
          photo.embedding ??
          (photo.sha256 ? byHash.get(photo.sha256) : undefined) ??
          (await classifier.embed(photo.thumbBlob));
        if (signal.aborted) break;
        embeddings.set(id, emb);
        if (photo.sha256) byHash.set(photo.sha256, emb);
      } catch {
        // A single failed inference simply routes that photo through heuristics.
      }
      if (signal.aborted) break;
      done++;
      useSession.getState().setProgress({
        message: 'Recognising scenes on this device',
        ratio: ids.length ? done / ids.length : 1,
        classified: done,
      });
    }
    if (embeddings.size === 0) engine = 'heuristic';
  }
  if (signal.aborted) return { ok: false, engine, folders: [] };

  // 3 — classification + routing decisions (pure, instant)
  useSession.getState().setProgress({ message: 'Labelling scenes and uncertain results' });
  const patches: Record<string, Partial<PhotoMeta>> = {};
  for (const p of analysed) {
    const cur = useSession.getState().photos[p.id] ?? p;
    if (!cur.colorStats) continue;
    const signals = {
      width: cur.width ?? 1,
      height: cur.height ?? 1,
      type: cur.type,
      stats: cur.colorStats,
      sharpness: cur.sharpness ?? 0,
    };
    const result = classifyPhoto({ embedding: embeddings.get(p.id) ?? null, signals });
    patches[p.id] = {
      embedding: embeddings.get(p.id),
      category: result.primary,
      categoryResult: result,
      tags: result.tags as CategoryId[],
      status: 'analysed',
      isScreenshot: result.primary === 'screenshots' || screenshotLikelihood(signals) >= 0.72,
    };
  }
  useSession.getState().patchPhotos(patches);
  const labelled = currentPhotos().filter((p) => p.status === 'analysed');

  // 4 — similar-photo grouping (embedding LSH + dHash)
  if (signal.aborted) return { ok: false, engine, folders: [] };
  const prefs = useSession.getState().prefs;
  const simGroups = prefs.findSimilar ? buildSimilarGroups(labelled, SIMILARITY_DEFAULTS, dupGroups) : [];
  useSession.getState().setSimilarGroups(simGroups);

  // 5 — build folders from real results
  useSession.getState().setProgress({ message: 'Creating your folders' });
  const folders = buildFolders({
    photos: labelled,
    prefs,
    duplicates: dupGroups,
    collectionName: useSession.getState().collectionName,
  });
  // Choose real covers from the same representative set used for the plunge.
  const sampled = new Set(useSession.getState().flightIds);
  for (const f of folders) f.coverId = f.photoIds.find((id) => sampled.has(id)) ?? f.coverId;
  useSession.getState().setFolders(folders, { history: false });
  useSession.getState().setPerformance({ engine, classificationMs: performance.now() - classStart });
  return { ok: folders.length > 0, engine, folders };
}

/* ------------------------------------------------------------------ sorting */

export async function startSorting(): Promise<void> {
  const s = useSession.getState();
  if (isActivePhase(s.phase)) return;
  const ready = s.photoOrder
    .map((id) => s.photos[id])
    .filter((p) => p && (p.status === 'ready' || p.status === 'analysed'));
  if (ready.length === 0) {
    s.pushToast({ tone: 'warning', title: 'Nothing to sort yet', detail: 'Add a few photographs first.' });
    return;
  }

  sortAbort?.abort();
  sortAbort = new AbortController();
  const signal = sortAbort.signal;

  useSession.setState({ waveIndex: 0, flightIds: representatives(ready, window.innerWidth < 900 || s.lightweight) });
  const start = performance.now();
  lastPhaseAt = Date.now();
  useSession.getState().resetLanding();
  useSession.setState({ error: null, completedAt: null, startedAt: start });
  useSession.getState().setProgress({
    total: s.photoOrder.length,
    analysed: ready.length,
    classified: 0,
    failed: s.photoOrder.filter((id) => s.photos[id]?.status === 'failed').length,
    message: 'Preparing your photos',
    ratio: 0,
  });

  useSession.getState().setPhase('orbiting');
  if (cinematicActive()) sound.capture();
  else sound.tick();
  const result = await runProcessing(signal).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'Unknown processing error';
    if (!signal.aborted) useSession.getState().setError(message);
    return { ok: false, engine: null, folders: [] } as ProcessingResult;
  });

  if (signal.aborted) return;
  if (!result.ok) {
    useSession.getState().setPhase('error');
    useSession.getState().setError('The photos could not be organised this time.');
    useSession.getState().pushToast({
      tone: 'error',
      title: 'Sorting stopped',
      detail: 'Your photos are still here. Try again, or reload if this keeps happening.',
    });
    return;
  }

  if (cinematicActive()) {
    useSession.getState().setPhase('absorbing');
    await waitForHandshake('absorbed', 5500);
    if (signal.aborted) return;
  }
  if (cinematicActive()) {
    sound.shuffle();
    useSession.setState({ phase: 'distributing', compactWaves: window.innerWidth < 900 });
    await waitForHandshake('distributed', 9400);
    if (signal.aborted) return;
  }

  finishSorting(start);
}

function finishSorting(start: number): void {
  const s = useSession.getState();
  useSession.setState({ skipMotion: false });
  s.setPhase('complete');
  s.setTimestamps(start, Date.now());
  s.setPerformance({ totalMs: performance.now() - start });
  s.setProgress({ message: '', ratio: 1 });
  sound.complete();
}

/** Stops processing safely; imported photos and thumbnails are kept. */
export function cancelSorting(): void {
  if (!isActivePhase(useSession.getState().phase)) return;
  useSession.setState({ skipMotion: false });
  sound.cancel();
  sortAbort?.abort();
  absorbedWaiter?.();
  distributedWaiter?.();
  absorbedWaiter = null;
  distributedWaiter = null;

  const s = useSession.getState();
  useSession.setState({ folders: [], waveIndex: 0, flightIds: [] });
  s.setPhase('idle');
  s.setProgress({ message: '', ratio: 0 });
  s.setError(null);
  s.pushToast({ tone: 'info', title: 'Sorting stopped', detail: 'Your photos and originals are untouched.' });
}

/** Cancels an in-flight import (worker pool is terminated by the abort signal). */
export function cancelImport(): void {
  if (useSession.getState().importing) {
    sound.cancel();
    importAbort?.abort();
  }
}

/** Re-runs the organiser after preference changes (from the results view). */
export async function reorganise(): Promise<void> {
  const s = useSession.getState();
  if (isActivePhase(s.phase)) return;
  const labelled = s.photoOrder
    .map((id) => s.photos[id])
    .filter((p): p is PhotoMeta => Boolean(p && p.status === 'analysed'));
  if (labelled.length === 0) return;
  const dupGroups = s.prefs.detectExactDuplicates ? buildDuplicateGroups(labelled) : [];
  s.setDuplicates(dupGroups);
  const simGroups = s.prefs.findSimilar ? buildSimilarGroups(labelled, SIMILARITY_DEFAULTS, dupGroups) : [];
  s.setSimilarGroups(simGroups);
  const folders = buildFolders({
    photos: labelled,
    prefs: s.prefs,
    duplicates: dupGroups,
    collectionName: s.collectionName,
  });
  s.setFolders(folders);
  s.resetLanding();
  s.pushToast({
    tone: 'success',
    title: 'Folders rebuilt',
    detail: `${folders.length} folders from ${labelled.length} photos.`,
  });
}

/* --------------------------------------------------------------------- demo */

const DEMO_NAMES = [
  'mountains-01.jpg',
  'mountains-02.jpg',
  'mountains-03.jpg',
  'landscape-01.jpg',
  'landscape-02.jpg',
  'water-01.jpg',
  'portrait-01.jpg',
  'portrait-02.jpg',
  'food-01.jpg',
  'food-02.jpg',
  'coffee-01.jpg',
  'animal-01.jpg',
  'animal-02.jpg',
  'city-01.jpg',
  'city-02.jpg',
  'interior-01.jpg',
  'interior-02.jpg',
  'study-01.jpg',
  'flower-01.jpg',
  'sunset-01.jpg',
];

async function editedCopy(
  file: File,
  name: string,
  crop: number,
  brightness: number,
  quality: number,
): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const w = Math.round(bitmap.width * crop);
    const h = Math.round(bitmap.height * crop);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.filter = `brightness(${brightness})`;
    ctx.drawImage(bitmap, (bitmap.width - w) / 2, (bitmap.height - h) / 2, w, h, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return null;
    return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return null;
  }
}

let demoLoading = false;

export async function loadDemo(): Promise<void> {
  if (demoLoading || useSession.getState().photoOrder.length || isActivePhase(useSession.getState().phase)) return;
  demoLoading = true;
  try {
    const { pushToast } = useSession.getState();
    const files: File[] = [];
    const base = Date.now() - 1000 * 60 * 60 * 24 * 5;
    const results = await Promise.all(
      DEMO_NAMES.map(async (name, i) => {
        try {
          const res = await fetch(`/demo/${name}`);
          if (!res.ok) return null;
          const blob = await res.blob();
          return new File([blob], name, { type: blob.type || 'image/jpeg', lastModified: base + i * 3_600_000 });
        } catch {
          return null;
        }
      }),
    );
    const loaded = results.filter((f): f is File => Boolean(f));
    if (loaded.length === 0) {
      pushToast({
        tone: 'error',
        title: 'Demo photos are unavailable',
        detail: 'Check your connection or run the app from its deployment.',
      });
      return;
    }
    files.push(...loaded);

    // Synthetic-but-real variants: an exact byte copy and two edited versions.
    const mountain = loaded.find((f) => f.name === 'mountains-01.jpg');
    if (mountain) {
      files.push(
        new File([mountain], 'mountains-01 copy.jpg', {
          type: mountain.type,
          lastModified: mountain.lastModified + 60_000,
        }),
      );
    }
    const sunset = loaded.find((f) => f.name === 'sunset-01.jpg');
    if (sunset) {
      const edit = await editedCopy(sunset, 'sunset-01-edit.jpg', 0.9, 1.06, 0.78);
      if (edit) files.push(edit);
    }
    const food = loaded.find((f) => f.name === 'food-01.jpg');
    if (food) {
      const edit = await editedCopy(food, 'food-01-edit.jpg', 0.88, 0.96, 0.72);
      if (edit) files.push(edit);
    }
    // Optional real screenshot sample (generated at build time).
    try {
      const shot = await fetch('/demo/screenshot-01.png');
      // Single-page hosts answer unknown paths with index.html and status 200,
      // so only accept a response that really is an image.
      if (shot.ok && (shot.headers.get('content-type') ?? '').startsWith('image/')) {
        const blob = await shot.blob();
        files.push(new File([blob], 'screenshot-01.png', { type: 'image/png', lastModified: base + 32 * 3_600_000 }));
      }
    } catch {
      /* optional */
    }

    // Shuffle deterministically so the demo does not arrive pre-sorted.
    for (let i = files.length - 1; i > 0; i--) {
      const j = (i * 7 + 3) % (i + 1);
      [files[i], files[j]] = [files[j], files[i]];
    }

    if (useSession.getState().stage !== 'landing') return;
    await importFiles(files, { demo: true, autoStart: true });
  } catch (err) {
    useSession.getState().pushToast({
      tone: 'error',
      title: 'Could not start the demo',
      detail: err instanceof Error ? err.message : 'Unexpected error',
    });
  } finally {
    demoLoading = false;
  }
}

/* ------------------------------------------------------------------ cleanup */

/** Releases every resource held by the session. Originals on disk are never touched. */
export function clearSession(): void {
  importAbort?.abort();
  sound.fade();
  importAbort = null;
  sortAbort?.abort();

  absorbedWaiter?.();
  distributedWaiter?.();
  absorbedWaiter = null;
  distributedWaiter = null;
  classifier?.dispose();
  classifier = null;
  modelLoad = null;
  const s = useSession.getState();
  for (const id of s.photoOrder) {
    const url = s.photos[id]?.thumbUrl;
    if (url) URL.revokeObjectURL(url);
  }
  s.reset();
}

/** Returns to the landing page but keeps nothing in memory. */
export function returnToLanding(): void {
  const s = useSession.getState();
  if (isActivePhase(s.phase)) {
    s.pushToast({
      tone: 'info',
      title: 'Finish or cancel sorting first',
      detail: 'Use Cancel in the workspace header to stop safely.',
    });
    return;
  }
  if (s.folders.length > 0 || s.photoOrder.length > 0) {
    // Clearing is the honest option: browser memory is released, nothing lingers.
    clearSession();
  }
  useSession.getState().setStage('landing');
  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function getLastPhaseAt(): number {
  return lastPhaseAt;
}

// Apply selection changes only before processing. Never mutate source Files.
export function removeFromSelection(ids: string[]) {
  const s = useSession.getState();
  if (s.stage !== 'workspace' || s.phase !== 'idle' || s.folders.length || !ids.length) return;
  const photos = { ...s.photos };
  for (const id of ids) {
    const url = photos[id]?.thumbUrl;
    if (url) URL.revokeObjectURL(url);
    delete photos[id];
  }
  const photoOrder = s.photoOrder.filter((id) => photos[id]);
  useSession.setState({ photos, photoOrder, duplicates: [], similarGroups: [], landedByFolder: {} });
}
