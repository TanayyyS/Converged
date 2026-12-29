/**
 * Pure export planning: decides which photograph goes to which archive path,
 * how names collide, and what gets excluded. No browser APIs, so the whole
 * policy is unit-testable in Node.
 */
import type { Folder, PhotoMeta, Preferences, SimilarGroup } from '@/types/photo';
import { PathRegistry, safeSegment, splitExtension } from '@/utilities/sanitize';

export type ExportSkipReason = 'duplicate' | 'excluded' | 'unreadable' | 'missing';

export type ExportSkip = { photoId: string; name: string; reason: ExportSkipReason; folderTitle: string };

export type ExportEntry = {
  photoId: string;
  name: string;
  /** Full archive path, already sanitised and de-duplicated. */
  path: string;
  folderId: string;
  folderTitle: string;
  size: number;
  mime: string;
};

export type ExportPlan = {
  rootName: string;
  entries: ExportEntry[];
  skipped: ExportSkip[];
  totalBytes: number;
  folderCount: number;
};

export type ExportPlanInput = {
  collectionName: string;
  folders: Folder[];
  photos: Record<string, PhotoMeta>;
  prefs: Pick<Preferences, 'excludeDuplicates' | 'sequentialNames' | 'stripMetadata' | 'includeDateSubfolders'>;
  similarGroups?: SimilarGroup[];
};

/** Keeps the original extension (or derives a safe one from the MIME type). */
export function extensionFor(photo: Pick<PhotoMeta, 'name' | 'type'>): string {
  const { ext } = splitExtension(photo.name);
  if (ext) return ext;
  if (/png/i.test(photo.type)) return '.png';
  if (/webp/i.test(photo.type)) return '.webp';
  if (/avif/i.test(photo.type)) return '.avif';
  return '.jpg';
}

export function rootFolderName(collectionName: string): string {
  const base = safeSegment(collectionName.trim() || 'My collection', 'Converged', 60);
  return `${base} - Organised`;
}

/**
 * Builds the deterministic export tree.
 * Rules, in priority order:
 *   1. The Duplicates folder is omitted entirely when excludeDuplicates is on
 *      (default) — byte-identical copies are never exported unless opted in.
 *   2. Photos the user excluded during similarity review are omitted.
 *   3. Originals keep their filename by default; collisions get " (2)".
 *   4. Sequential naming produces 0001.jpg, 0002.jpg… inside each folder.
 *   5. Nested date labels (smart mode + group by date) become real subfolders.
 */
export function buildExportPlan(input: ExportPlanInput): ExportPlan {
  const { collectionName, folders, photos, prefs, similarGroups = [] } = input;
  const excluded = new Set<string>();
  for (const g of similarGroups) for (const id of g.excludedIds) excluded.add(id);

  const rootName = rootFolderName(collectionName);
  const registry = new PathRegistry();
  const entries: ExportEntry[] = [];
  const skipped: ExportSkip[] = [];
  const seen = new Set<string>();
  const folderIds = new Set<string>();
  let totalBytes = 0;

  for (const folder of folders) {
    const omitFolder = folder.kind === 'duplicates' && prefs.excludeDuplicates;
    let seq = 0;
    for (const photoId of folder.photoIds) {
      if (seen.has(photoId)) continue;
      const photo = photos[photoId];
      if (!photo) {
        skipped.push({ photoId, name: photoId, reason: 'missing', folderTitle: folder.title });
        continue;
      }
      if (omitFolder) {
        skipped.push({ photoId, name: photo.name, reason: 'duplicate', folderTitle: folder.title });
        seen.add(photoId);
        continue;
      }
      if (excluded.has(photoId)) {
        skipped.push({ photoId, name: photo.name, reason: 'excluded', folderTitle: folder.title });
        seen.add(photoId);
        continue;
      }
      if (photo.status === 'failed') {
        skipped.push({ photoId, name: photo.name, reason: 'unreadable', folderTitle: folder.title });
        seen.add(photoId);
        continue;
      }

      seq++;
      const folderSeg = safeSegment(folder.title, 'Untitled folder');
      const nestedLabel = folder.subfolders?.[photoId];
      const nested = nestedLabel ? safeSegment(nestedLabel, 'Day', 48) : '';
      const ext = extensionFor(photo);
      let filename: string;
      if (prefs.sequentialNames) {
        filename = `${String(seq).padStart(4, '0')}${ext}`;
      } else {
        const { base } = splitExtension(photo.name || `photo${ext}`);
        filename = `${safeSegment(base || 'photo', 'photo')}${ext}`;
      }
      const segments = [rootName, folderSeg];
      if (nested) segments.push(nested);
      segments.push(filename);
      const path = registry.unique(registry.join(...segments));
      folderIds.add(folder.id);
      entries.push({
        photoId,
        name: photo.name,
        path,
        folderId: folder.id,
        folderTitle: folder.title,
        size: photo.size,
        mime: photo.type || 'application/octet-stream',
      });
      totalBytes += photo.size;
      seen.add(photoId);
    }
  }

  return { rootName, entries, skipped, totalBytes, folderCount: folderIds.size };
}

/**
 * Removes EXIF/XMP/IPTC/comment segments from a JPEG bitstream without
 * touching entropy-coded image data. ICC colour profiles (APP2) and JFIF/Adobe
 * markers are kept so colours render identically. Non-JPEG data is returned
 * unchanged (PNG/WebP need a full rewrite, so the UI scopes the option to JPEG).
 */
export function stripJpegMetadata(input: Uint8Array): Uint8Array {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return input;
  const out: number[] = [0xff, 0xd8];
  let i = 2;
  const drop = (marker: number): boolean => {
    // APP1 (EXIF/XMP), APP3–APP13 (IPTC, Photoshop, etc.), APP15, COM.
    if (marker === 0xe1 || marker === 0xfe || marker === 0xef) return true;
    return marker >= 0xe3 && marker <= 0xed;
  };
  while (i < input.length) {
    if (input[i] !== 0xff) {
      // Defensive: unparseable tail — keep remaining bytes as-is.
      for (let k = i; k < input.length; k++) out.push(input[k]);
      break;
    }
    let j = i;
    while (j < input.length && input[j] === 0xff) j++;
    if (j >= input.length) break;
    const marker = input[j];
    const markerStart = j - 1;
    // Start of scan: copy marker and everything after it verbatim.
    if (marker === 0xda) {
      for (let k = markerStart; k < input.length; k++) out.push(input[k]);
      break;
    }
    // End of image / standalone markers.
    if (marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      for (let k = markerStart; k <= j; k++) out.push(input[k]);
      i = j + 1;
      if (marker === 0xd9) {
        for (let k = i; k < input.length; k++) out.push(input[k]);
        break;
      }
      continue;
    }
    if (j + 2 >= input.length) break;
    const len = (input[j + 1] << 8) | input[j + 2];
    const segmentEnd = Math.min(input.length, j + 1 + len);
    if (!drop(marker)) {
      for (let k = markerStart; k < segmentEnd; k++) out.push(input[k]);
    }
    i = segmentEnd;
  }
  return Uint8Array.from(out);
}
