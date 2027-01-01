/**
 * Export drivers. Both streams read one original File at a time, so peak
 * memory stays bounded by the largest single photograph (plus the assembled
 * ZIP blob for the browser-download path).
 *
 *   • ZIP: fflate Zip + ZipPassThrough (compression level 0 = store).
 *     Photograph bytes are copied verbatim into the archive; JPEGs are only
 *     altered when the user explicitly enables metadata removal.
 *   • Directory: File System Access API writes each original straight into
 *     real nested folders — no archive, no full-collection memory spike.
 */

import { Zip, ZipPassThrough } from 'fflate';
import type { PhotoMeta, Preferences } from '@/types/photo';
import { stripJpegMetadata, type ExportPlan } from './plan';

async function demoCredits() {
  const response = await fetch('/demo/ATTRIBUTION.md');
  if (!response.ok) throw new Error('Sample photo credits are unavailable. Please retry.');
  return new Uint8Array(await response.arrayBuffer());
}

export class ExportAbortedError extends Error {
  constructor() {
    super('Export cancelled');
    this.name = 'ExportAbortedError';
  }
}

export class ExportLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportLimitError';
  }
}

/** Classic ZIP32 is safe below 4 GiB; browsers also vary in max Blob size. */
export const ZIP_SOFT_LIMIT_BYTES = 3_600_000_000;

export type ExportOptions = {
  stripMetadata: boolean;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, label: string) => void;
};

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function bytesForExport(photo: PhotoMeta, stripMetadata: boolean): Promise<Uint8Array> {
  const raw = new Uint8Array(await photo.file.arrayBuffer());
  if (stripMetadata && /jpe?g/i.test(photo.type || photo.name)) {
    return stripJpegMetadata(raw);
  }
  return raw;
}

export type ZipResult = { blob: Blob; bytes: number; entries: number };

/**
 * Builds a stored (uncompressed) ZIP entirely in the browser.
 * `plan.entries` must already be sanitised and collision-resolved.
 */
export async function buildZip(
  plan: ExportPlan,
  photos: Record<string, PhotoMeta>,
  options: ExportOptions,
): Promise<ZipResult> {
  if (plan.totalBytes > ZIP_SOFT_LIMIT_BYTES) {
    throw new ExportLimitError(
      'This collection is larger than the ~3.6 GB safe range for browser ZIP downloads. Save directly to a folder instead, or export in smaller collections.',
    );
  }
  const { signal, stripMetadata, onProgress } = options;
  const chunks: Uint8Array[] = [];
  let failure: Error | null = null;
  let finished!: () => void;
  const done = new Promise<void>((resolve) => {
    finished = resolve;
  });

  const zip = new Zip((err, chunk, final) => {
    if (err) {
      failure = err;
      finished();
      return;
    }
    // fflate may reuse its internal chunk buffer; copy before keeping it.
    chunks.push(chunk.slice());
    if (final) finished();
  });

  const totalEntries = plan.entries.length;
  for (let i = 0; i < totalEntries; i++) {
    if (signal?.aborted) throw new ExportAbortedError();
    const entry = plan.entries[i];
    const photo = photos[entry.photoId];
    if (!photo) continue;
    onProgress?.(i, totalEntries, entry.path);
    await yieldToUi();
    const bytes = await bytesForExport(photo, stripMetadata);
    const pass = new ZipPassThrough(entry.path);
    zip.add(pass);
    // Push in 2 MiB slices so very large originals do not hit call-stack limits.
    const SLICE = 2 * 1024 * 1024;
    if (bytes.length <= SLICE) {
      pass.push(bytes, true);
    } else {
      for (let offset = 0; offset < bytes.length; offset += SLICE) {
        const end = Math.min(bytes.length, offset + SLICE);
        pass.push(bytes.subarray(offset, end), end === bytes.length);
      }
    }
    if (failure) throw failure;
  }
  if (plan.entries.some((entry) => photos[entry.photoId]?.isDemo)) {
    const credit = new ZipPassThrough(plan.rootName + '/Photo credits.md');
    zip.add(credit);
    credit.push(await demoCredits(), true);
  }
  zip.end();
  await done;
  if (failure) throw failure;
  if (signal?.aborted) throw new ExportAbortedError();

  onProgress?.(totalEntries, totalEntries, 'Packaging archive');
  const blob = new Blob(chunks as BlobPart[], { type: 'application/zip' });
  return { blob, bytes: blob.size, entries: totalEntries };
}

/** Triggers a normal browser download and releases the object URL afterwards. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/* ------------------------------------------------- File System Access API */

type WritableLike = {
  write: (data: Blob | Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort?: () => Promise<void>;
};
type FileHandleLike = { createWritable: () => Promise<WritableLike> };
type DirHandleLike = {
  name: string;
  getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<DirHandleLike>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<FileHandleLike>;
};

export function supportsDirectoryExport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

/** Asks the user for a destination directory. Must be called from a user gesture. */
export async function pickExportDirectory(): Promise<DirHandleLike> {
  const picker = (
    window as unknown as { showDirectoryPicker?: (opts?: { mode?: string; id?: string }) => Promise<DirHandleLike> }
  ).showDirectoryPicker;
  if (!picker)
    throw new ExportLimitError('This browser cannot write directly to a folder. Use the ZIP download instead.');
  return picker({ mode: 'readwrite', id: 'converged-export' });
}

/**
 * Writes the organised collection straight to disk. One file is read and
 * written at a time; closing the tab mid-way leaves a partial export that can
 * be removed by the user (we say so in the UI).
 */
export async function saveToDirectory(
  root: DirHandleLike,
  plan: ExportPlan,
  photos: Record<string, PhotoMeta>,
  options: ExportOptions,
): Promise<{ entries: number; bytes: number }> {
  const { signal, stripMetadata, onProgress } = options;
  if (signal?.aborted) throw new ExportAbortedError();
  // Do not overwrite originals or the contents of a previous direct export.
  let exists = true;
  try {
    await root.getDirectoryHandle(plan.rootName);
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'NotFoundError')) throw err;
    exists = false;
  }
  if (exists)
    throw new ExportLimitError(
      'A folder with this collection name already exists. Choose another destination or rename the collection.',
    );
  const collectionDir = await root.getDirectoryHandle(plan.rootName, { create: true });
  let written = 0;
  let bytesWritten = 0;
  const cache = new Map<string, DirHandleLike>();

  for (let i = 0; i < plan.entries.length; i++) {
    if (signal?.aborted) throw new ExportAbortedError();
    const entry = plan.entries[i];
    const photo = photos[entry.photoId];
    if (!photo) continue;
    onProgress?.(i, plan.entries.length, entry.path);
    await yieldToUi();
    const segments = entry.path.split('/');
    const filename = segments.pop()!;
    const dirs = segments.slice(1); // first segment is the collection root
    let cursor = collectionDir;
    let key = '';
    for (const seg of dirs) {
      key = key ? `${key}/${seg}` : seg;
      let next = cache.get(key);
      if (!next) {
        next = await cursor.getDirectoryHandle(seg, { create: true });
        cache.set(key, next);
      }
      cursor = next;
    }
    const data = await bytesForExport(photo, stripMetadata);
    const handle = await cursor.getFileHandle(filename, { create: true });
    const writable = await handle.createWritable();
    await writable.write(new Blob([data as BlobPart], { type: entry.mime }));
    await writable.close();
    written++;
    bytesWritten += data.byteLength;
  }
  if (plan.entries.some((entry) => photos[entry.photoId]?.isDemo)) {
    const handle = await collectionDir.getFileHandle('Photo credits.md', { create: true });
    const file = await handle.createWritable();
    await file.write(await demoCredits());
    await file.close();
  }
  onProgress?.(plan.entries.length, plan.entries.length, 'Done');
  return { entries: written, bytes: bytesWritten };
}

/** Preferences projection used by the export drivers. */
export type ExportPrefs = Pick<
  Preferences,
  'excludeDuplicates' | 'sequentialNames' | 'stripMetadata' | 'includeDateSubfolders'
>;
