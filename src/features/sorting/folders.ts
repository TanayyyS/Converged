import { CATEGORY_BY_ID } from '@/features/classification/categories';
import type { DuplicateGroup, Folder, FolderKind, PhotoMeta, Preferences } from '@/types/photo';
import { formatDate } from '@/utilities/format';

/** Local-midnight day key (YYYY-MM-DD) — grouping follows the viewer's timezone. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Only EXIF capture timestamps are treated as confirmed dates. */
export function confirmedCapture(photo: PhotoMeta): number | null {
  return photo.dateSource === 'exif' && photo.dateTaken ? photo.dateTaken : null;
}

export function locationLabel(lat: number, lon: number): string {
  const la = Math.abs(lat).toFixed(1);
  const lo = Math.abs(lon).toFixed(1);
  return `${la}°${lat >= 0 ? 'N' : 'S'}, ${lo}°${lon >= 0 ? 'E' : 'W'}`;
}

export function locationKey(photo: PhotoMeta): string | null {
  if (!photo.gps) return null;
  const lat = Math.round(photo.gps.lat * 10) / 10;
  const lon = Math.round(photo.gps.lon * 10) / 10;
  return `${lat.toFixed(1)},${lon.toFixed(1)}`;
}

export type DateLabel = { key: string; title: string; hint: string; short: string };

/**
 * Builds chronological day labels relative to the earliest confirmed capture.
 * Returns a map from dayKey → label plus the ordered list.
 */
export function buildDateLabels(photos: PhotoMeta[]): { byKey: Map<string, DateLabel>; ordered: DateLabel[] } {
  const days = new Map<string, number>();
  for (const p of photos) {
    const t = confirmedCapture(p);
    if (t === null) continue;
    const k = dayKey(t);
    const existing = days.get(k);
    const start = new Date(t);
    start.setHours(0, 0, 0, 0);
    if (existing === undefined || start.getTime() < existing) days.set(k, start.getTime());
  }
  const sorted = [...days.entries()].sort((a, b) => a[1] - b[1]);
  const multi = sorted.length > 1;
  const byKey = new Map<string, DateLabel>();
  const ordered: DateLabel[] = [];
  sorted.forEach(([key, ms], i) => {
    const short = formatDate(ms);
    const label: DateLabel = {
      key,
      title: multi ? `Day ${String(i + 1).padStart(2, '0')}` : formatDate(ms, true),
      hint: multi ? formatDate(ms, true) : 'Captured on this day',
      short,
    };
    byKey.set(key, label);
    ordered.push(label);
  });
  return { byKey, ordered };
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function makeFolder(
  kind: FolderKind,
  title: string,
  idHint: string,
  usedIds: Set<string>,
  extra: Partial<Folder> = {},
): Folder {
  const base = `f_${kind}_${idHint}`;
  let id = base;
  let n = 2;
  while (usedIds.has(id)) id = `${base}_${n++}`;
  usedIds.add(id);
  return { id, title, kind, photoIds: [], createdAt: Date.now(), ...extra };
}

export type BuildFoldersInput = {
  photos: PhotoMeta[];
  prefs: Preferences;
  duplicates: DuplicateGroup[];
  collectionName: string;
  /** When true, every photo lands in one folder (used for custom mode). */
  customTitle?: string;
};

/**
 * The folder planner. Pure and deterministic: identical input produces
 * identical folder ids, ordering and membership. That property is what lets the
 * animation engine fly each thumbnail to its real destination and lets the
 * counts reconcile with classification results.
 */
export function buildFolders({ photos, prefs, duplicates, collectionName, customTitle }: BuildFoldersInput): Folder[] {
  const accepted = photos.filter((p) => p.status === 'analysed' && p.category);
  if (accepted.length === 0) return [];

  const dupCopyToPrimary = new Map<string, string>();
  if (prefs.detectExactDuplicates) {
    for (const g of duplicates) {
      for (const id of g.photoIds) if (id !== g.keepId) dupCopyToPrimary.set(id, g.keepId);
    }
  }

  const usedIds = new Set<string>();
  const folders = new Map<string, Folder>();
  const ensure = (kind: FolderKind, title: string, idHint: string, extra: Partial<Folder> = {}) => {
    const key = `${kind}:${title}`;
    let f = folders.get(key);
    if (!f) {
      f = makeFolder(kind, title, idHint, usedIds, extra);
      folders.set(key, f);
    }
    return f;
  };

  const dated = accepted.filter((p) => confirmedCapture(p) !== null);
  const dateInfo = buildDateLabels(dated);
  const multipleDays = dateInfo.ordered.length > 1;

  const dates = accepted.map(confirmedCapture).filter((v): v is number => v !== null);
  void dates;

  const mode = prefs.mode === 'smart' ? 'smart' : prefs.mode;
  const custom = customTitle ?? prefs.customName ?? '';

  const add = (folder: Folder, photo: PhotoMeta, nested?: string) => {
    folder.photoIds.push(photo.id);
    if (nested) {
      folder.subfolders ??= {};
      folder.subfolders[photo.id] = nested;
    }
  };

  for (const photo of accepted) {
    const isDupCopy = dupCopyToPrimary.has(photo.id);
    if (isDupCopy) {
      const f = ensure('duplicates', 'Duplicates', 'duplicates', {
        hint: 'Byte-identical copies · excluded from export by default',
      });
      add(f, photo);
      continue;
    }

    let category = photo.category!;
    if (prefs.screenshotsSeparate && photo.isScreenshot) category = 'screenshots';
    if (
      prefs.reviewUncertain &&
      photo.categoryResult?.needsReview &&
      !photo.categoryLocked &&
      category !== 'screenshots'
    ) {
      category = 'needs-review';
    }
    const catTitle = CATEGORY_BY_ID[category].title;
    const catShort = category === 'needs-review' ? 'Needs Review' : catTitle;

    if (mode === 'custom') {
      const title = custom.replace(/\s+/g, ' ').trim() || collectionName.replace(/\s+/g, ' ').trim() || 'All Photos';
      add(ensure('custom', title, slug(title) || 'collection', { hint: 'One custom collection' }), photo);
      continue;
    }

    const cap = confirmedCapture(photo);
    const day = cap !== null ? dateInfo.byKey.get(dayKey(cap)) : undefined;
    // `useLocation` is the smart-mode toggle; explicit location mode always uses GPS.
    const locKey = prefs.useLocation || mode === 'location' ? locationKey(photo) : null;
    const locTitle = photo.gps && locKey ? locationLabel(photo.gps.lat, photo.gps.lon) : 'No location';

    switch (mode) {
      case 'date': {
        if (day) {
          add(ensure('date', day.title, day.key, { hint: day.hint }), photo, prefs.flatDates ? undefined : catTitle);
        } else {
          add(
            ensure('date', 'Undated', 'undated', { hint: 'No capture date in EXIF' }),
            photo,
            prefs.flatDates ? undefined : catTitle,
          );
        }
        break;
      }
      case 'date-category': {
        if (day) {
          add(ensure('date', day.title, day.key, { hint: day.hint }), photo, catTitle);
        } else {
          add(ensure('date', 'Undated', 'undated', { hint: 'No capture date in EXIF' }), photo, catTitle);
        }
        break;
      }
      case 'location': {
        if (locKey) {
          add(ensure('location', locTitle, locKey, { hint: 'GPS metadata cluster' }), photo, catTitle);
        } else {
          add(ensure('location', 'No location', 'none', { hint: 'No GPS metadata' }), photo, catTitle);
        }
        break;
      }
      default: {
        // smart / category
        if (mode === 'smart' && prefs.useLocation && locKey) {
          add(ensure('location', locTitle, locKey, { hint: 'GPS metadata cluster' }), photo, catShort);
          break;
        }
        const order = CATEGORY_BY_ID[category].order;
        const nested =
          mode === 'smart' && prefs.groupByDate && day && multipleDays ? `${day.title} · ${day.short}` : undefined;
        // Ensure id hint encodes order so folders sort predictably by creation.
        const f = ensure('category', catTitle, `${String(order).padStart(2, '0')}-${category}`, {
          hint: CATEGORY_BY_ID[category].blurb,
        });
        add(f, photo, nested);
        break;
      }
    }
  }

  const list = [...folders.values()];
  const rank = (f: Folder): number => {
    if (f.kind === 'category') {
      const id = f.id.split('_').pop() ?? '';
      const order = Number(id.split('-')[0]);
      return Number.isFinite(order) ? order + (f.id.includes('needs-review') ? 100 : 0) : 100;
    }
    if (f.kind === 'date') {
      if (f.title === 'Undated') return 5000;
      const idx = dateInfo.ordered.findIndex((d) => d.title === f.title);
      return idx >= 0 ? idx : 4000;
    }
    if (f.kind === 'location') {
      if (f.title === 'No location') return 5000;
      return 3000 + f.title.charCodeAt(0);
    }
    return 6000;
  };
  list.sort((a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt);

  // Move Duplicates and Needs Review to the end regardless of creation order.
  const tail = (f: Folder) => f.kind === 'duplicates' || f.title === CATEGORY_BY_ID['needs-review'].title;
  const main = list.filter((f) => !tail(f));
  const end = list.filter(tail).sort((a, b) => (a.kind === 'duplicates' ? 1 : 0) - (b.kind === 'duplicates' ? 1 : 0));

  return [...main, ...end];
}

/** Convenience for displaying a folder's date context. */
export function folderHint(folder: Folder): string {
  if (folder.kind === 'date') return folder.title === 'Undated' ? 'No EXIF capture date' : (folder.hint ?? '');
  if (folder.kind === 'duplicates') return 'Excluded from export by default';
  return folder.hint ?? '';
}
