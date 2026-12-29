import { describe, expect, it } from 'vitest';
import {
  buildDateLabels,
  buildFolders,
  confirmedCapture,
  dayKey,
  folderHint,
  locationKey,
  locationLabel,
} from '@/features/sorting/folders';
import { DEFAULT_PREFERENCES, type DuplicateGroup, type PhotoMeta, type Preferences } from '@/types/photo';
import { makePhoto } from './helpers';

const PREFS: Preferences = { ...DEFAULT_PREFERENCES };

function exifPhoto(id: string, category: PhotoMeta['category'], ms: number, extra: Partial<PhotoMeta> = {}): PhotoMeta {
  return makePhoto(id, {
    category,
    dateTaken: ms,
    dateSource: 'exif',
    ...extra,
  });
}

describe('date + location helpers', () => {
  it('formats local day keys', () => {
    const ms = new Date(2025, 4, 7, 13, 30).getTime();
    expect(dayKey(ms)).toBe('2025-05-07');
  });

  it('only treats EXIF dates as confirmed', () => {
    const exif = exifPhoto('a', 'nature', Date.UTC(2025, 0, 2));
    expect(confirmedCapture(exif)).toBe(exif.dateTaken);
    expect(confirmedCapture(makePhoto('b', { dateTaken: Date.UTC(2025, 0, 2), dateSource: 'file' }))).toBeNull();
    expect(confirmedCapture(makePhoto('c', { dateTaken: null, dateSource: 'exif' }))).toBeNull();
  });

  it('labels locations and rounds GPS keys to ~11 km', () => {
    expect(locationLabel(46.52, -7.99)).toBe('46.5°N, 8.0°W');
    expect(locationLabel(-33.86, 151.21)).toBe('33.9°S, 151.2°E');
    expect(locationKey(makePhoto('a', { gps: { lat: 46.521, lon: -7.987 } }))).toBe('46.5,-8.0');
    expect(locationKey(makePhoto('b', { gps: null }))).toBeNull();
  });

  it('builds chronological labels: Day 01… when multiple days exist', () => {
    const photos = [
      exifPhoto('a', 'nature', new Date(2025, 2, 10, 9).getTime()),
      exifPhoto('b', 'nature', new Date(2025, 2, 8, 17).getTime()),
      exifPhoto('c', 'nature', new Date(2025, 2, 10, 20).getTime()),
      makePhoto('undated', { category: 'nature' }),
    ];
    const { byKey, ordered } = buildDateLabels(photos);
    expect(ordered.map((d) => d.key)).toEqual(['2025-03-08', '2025-03-10']);
    expect(ordered[0].title).toBe('Day 01');
    expect(ordered[1].title).toBe('Day 02');
    expect(ordered[0].hint).toContain('2025');
    expect(byKey.get('2025-03-10')?.title).toBe('Day 02');
  });

  it('uses the real date as title for a single capture day', () => {
    const { ordered } = buildDateLabels([exifPhoto('a', 'nature', new Date(2025, 2, 10, 9).getTime())]);
    expect(ordered).toHaveLength(1);
    expect(ordered[0].title).toContain('2025');
    expect(ordered[0].hint).toBe('Captured on this day');
  });
});

describe('buildFolders', () => {
  it('returns no folders when nothing was accepted', () => {
    const photos = [makePhoto('pending', { status: 'pending', category: undefined })];
    expect(buildFolders({ photos, prefs: PREFS, duplicates: [], collectionName: 'C' })).toEqual([]);
  });

  it('is deterministic for identical input', () => {
    const photos = [
      exifPhoto('a', 'food', Date.UTC(2025, 0, 1, 12)),
      exifPhoto('b', 'nature', Date.UTC(2025, 0, 2, 12)),
      exifPhoto('c', 'food', Date.UTC(2025, 0, 2, 13)),
    ];
    const input = { photos, prefs: PREFS, duplicates: [], collectionName: 'Trip' };
    const first = buildFolders(input);
    const second = buildFolders(input);
    const shape = (folders: ReturnType<typeof buildFolders>) =>
      folders.map(({ id, title, kind, photoIds, subfolders }) => ({ id, title, kind, photoIds, subfolders }));
    expect(shape(second)).toEqual(shape(first));
    expect(first.map((f) => f.id)).toEqual(['f_category_03-nature', 'f_category_06-food']);
  });

  it('orders category folders by taxonomy order and puts Needs Review last', () => {
    const photos = [
      exifPhoto('food', 'food', Date.UTC(2025, 0, 1)),
      exifPhoto('nature', 'nature', Date.UTC(2025, 0, 1)),
      makePhoto('uncertain', {
        category: 'other',
        categoryResult: {
          primary: 'other',
          suggestions: [],
          topScore: 0.1,
          margin: 0.01,
          needsReview: true,
          engine: 'clip',
          tags: [],
        },
      }),
    ];
    const folders = buildFolders({ photos, prefs: PREFS, duplicates: [], collectionName: 'C' });
    expect(folders.map((f) => f.title)).toEqual(['Nature & Landscapes', 'Food & Drinks', 'Needs Review']);
    expect(folders[2].photoIds).toEqual(['uncertain']);
  });

  it('keeps uncertain results in their category when reviewUncertain is off or category is locked', () => {
    const uncertain = {
      primary: 'other' as const,
      suggestions: [],
      topScore: 0.1,
      margin: 0.01,
      needsReview: true,
      engine: 'clip' as const,
      tags: [],
    };
    const photos = [
      makePhoto('free', { category: 'other', categoryResult: uncertain }),
      makePhoto('locked', { category: 'food', categoryLocked: true, categoryResult: uncertain }),
    ];
    const off = buildFolders({
      photos,
      prefs: { ...PREFS, reviewUncertain: false },
      duplicates: [],
      collectionName: 'C',
    });
    expect(off.map((f) => f.title)).toEqual(['Food & Drinks', 'Other']);

    const on = buildFolders({ photos, prefs: PREFS, duplicates: [], collectionName: 'C' });
    expect(on.map((f) => f.title)).toEqual(['Food & Drinks', 'Needs Review']);
    expect(on.find((f) => f.title === 'Needs Review')?.photoIds).toEqual(['free']);
  });

  it('routes byte-identical copies to Duplicates at the end', () => {
    const photos = [
      makePhoto('orig', { category: 'food', sha256: 'a'.repeat(64), size: 500 }),
      makePhoto('copy', { category: 'food', sha256: 'a'.repeat(64), size: 500 }),
      makePhoto('nature', { category: 'nature', sha256: 'b'.repeat(64) }),
    ];
    const duplicates: DuplicateGroup[] = [
      { id: 'dup_aaaa', hash: 'a'.repeat(64), photoIds: ['orig', 'copy'], reclaimableBytes: 500, keepId: 'orig' },
    ];
    const folders = buildFolders({ photos, prefs: PREFS, duplicates, collectionName: 'C' });
    expect(folders.map((f) => f.title)).toEqual(['Nature & Landscapes', 'Food & Drinks', 'Duplicates']);
    expect(folders[1].photoIds).toEqual(['orig']);
    expect(folders[2].photoIds).toEqual(['copy']);
    expect(folders[2].kind).toBe('duplicates');
  });

  it('ignores duplicate groups when detectExactDuplicates is disabled', () => {
    const photos = [
      makePhoto('orig', { category: 'food', sha256: 'a'.repeat(64) }),
      makePhoto('copy', { category: 'food', sha256: 'a'.repeat(64) }),
    ];
    const duplicates: DuplicateGroup[] = [
      { id: 'dup_a', hash: 'a'.repeat(64), photoIds: ['orig', 'copy'], reclaimableBytes: 1024, keepId: 'orig' },
    ];
    const folders = buildFolders({
      photos,
      prefs: { ...PREFS, detectExactDuplicates: false },
      duplicates,
      collectionName: 'C',
    });
    expect(folders.map((f) => f.title)).toEqual(['Food & Drinks']);
    expect(folders[0].photoIds).toEqual(['orig', 'copy']);
  });

  it('separates screenshots only when the preference is on', () => {
    const photos = [makePhoto('shot', { category: 'city', isScreenshot: true })];
    const on = buildFolders({ photos, prefs: PREFS, duplicates: [], collectionName: 'C' });
    expect(on.map((f) => f.title)).toEqual(['Screenshots']);
    const off = buildFolders({ photos, prefs: { ...PREFS, screenshotsSeparate: false }, duplicates: [], collectionName: 'C' });
    expect(off.map((f) => f.title)).toEqual(['Streets & Cities']);
  });

  it('custom mode places everything in one named folder', () => {
    const photos = [
      makePhoto('a', { category: 'food' }),
      makePhoto('b', { category: 'nature' }),
      makePhoto('c', { category: 'city', isScreenshot: true }),
    ];
    const folders = buildFolders({
      photos,
      prefs: { ...PREFS, mode: 'custom', customName: '  Summer  Trip  ' },
      duplicates: [],
      collectionName: 'C',
    });
    expect(folders).toHaveLength(1);
    expect(folders[0].title).toBe('Summer Trip');
    expect(folders[0].photoIds).toEqual(['a', 'b', 'c']);
    expect(folders[0].kind).toBe('custom');
    expect(folders[0].id).toBe('f_custom_summer-trip');
  });

  it('custom mode falls back to the collection name', () => {
    const folders = buildFolders({
      photos: [makePhoto('a', { category: 'food' })],
      prefs: { ...PREFS, mode: 'custom', customName: '   ' },
      duplicates: [],
      collectionName: 'My collection',
    });
    expect(folders[0].title).toBe('My collection');
  });

  it('date mode groups by confirmed capture day with category subfolders', () => {
    const d1 = new Date(2025, 3, 1, 10).getTime();
    const d2 = new Date(2025, 3, 2, 10).getTime();
    const photos = [
      exifPhoto('a', 'food', d1),
      exifPhoto('b', 'nature', d1),
      exifPhoto('c', 'nature', d2),
      makePhoto('undated', { category: 'city' }),
    ];
    const folders = buildFolders({ photos, prefs: { ...PREFS, mode: 'date' }, duplicates: [], collectionName: 'C' });
    expect(folders.map((f) => f.title)).toEqual(['Day 01', 'Day 02', 'Undated']);
    expect(folders[0].kind).toBe('date');
    expect(folders[0].photoIds).toEqual(['a', 'b']);
    expect(folders[0].subfolders).toEqual({ a: 'Food & Drinks', b: 'Nature & Landscapes' });
    expect(folders[2].photoIds).toEqual(['undated']);
  });

  it('location mode clusters by rounded GPS and buckets missing GPS', () => {
    const photos = [
      makePhoto('a', { category: 'nature', gps: { lat: 46.52, lon: -7.98 } }),
      makePhoto('b', { category: 'food', gps: { lat: 46.54, lon: -7.95 } }),
      makePhoto('c', { category: 'city', gps: null }),
    ];
    const folders = buildFolders({ photos, prefs: { ...PREFS, mode: 'location' }, duplicates: [], collectionName: 'C' });
    expect(folders.map((f) => f.title)).toEqual(['46.5°N, 8.0°W', 'No location']);
    expect(folders[0].photoIds).toEqual(['a', 'b']);
    expect(folders[1].photoIds).toEqual(['c']);
  });

  it('smart mode prefers GPS folders only when useLocation is on', () => {
    const photos = [makePhoto('a', { category: 'nature', gps: { lat: 10.04, lon: 20.02 } })];
    const on = buildFolders({ photos, prefs: { ...PREFS, useLocation: true }, duplicates: [], collectionName: 'C' });
    expect(on.map((f) => f.title)).toEqual(['10.0°N, 20.0°E']);
    expect(on[0].kind).toBe('location');
    const off = buildFolders({ photos, prefs: PREFS, duplicates: [], collectionName: 'C' });
    expect(off.map((f) => f.title)).toEqual(['Nature & Landscapes']);
  });

  it('smart mode nests day labels as subfolders when groupByDate is on and multiple days exist', () => {
    const d1 = new Date(2025, 3, 1, 10).getTime();
    const d2 = new Date(2025, 3, 2, 10).getTime();
    const photos = [
      exifPhoto('a', 'food', d1),
      exifPhoto('b', 'food', d2),
      exifPhoto('c', 'nature', d2),
    ];
    const folders = buildFolders({ photos, prefs: { ...PREFS, groupByDate: true }, duplicates: [], collectionName: 'C' });
    const food = folders.find((f) => f.title === 'Food & Drinks')!;
    expect(food.photoIds).toEqual(['a', 'b']);
    expect(Object.keys(food.subfolders ?? {})).toHaveLength(2);
    expect(food.subfolders?.a).toMatch(/^Day 01 · /);
    expect(food.subfolders?.b).toMatch(/^Day 02 · /);
    expect(food.subfolders?.a).not.toBe(food.subfolders?.b);
  });

  it('does not nest day subfolders when only one capture day exists', () => {
    const d1 = new Date(2025, 3, 1, 10).getTime();
    const photos = [exifPhoto('a', 'food', d1), exifPhoto('b', 'food', d1)];
    const folders = buildFolders({ photos, prefs: { ...PREFS, groupByDate: true }, duplicates: [], collectionName: 'C' });
    expect(folders[0].subfolders).toBeUndefined();
  });

  it('never loses or duplicates an accepted photo', () => {
    const photos = [
      exifPhoto('a', 'food', new Date(2025, 0, 1).getTime(), { sha256: 'x' }),
      makePhoto('b', { category: 'food', sha256: 'x' }),
      makePhoto('c', { category: 'city', isScreenshot: true }),
      makePhoto('d', { category: 'other', categoryResult: { primary: 'other', suggestions: [], topScore: 0.05, margin: 0.01, needsReview: true, engine: 'clip', tags: [] } }),
      makePhoto('failed', { status: 'failed' }),
    ];
    const duplicates: DuplicateGroup[] = [
      { id: 'dup_x', hash: 'x', photoIds: ['a', 'b'], reclaimableBytes: 1024, keepId: 'a' },
    ];
    const folders = buildFolders({ photos, prefs: PREFS, duplicates, collectionName: 'C' });
    const all = folders.flatMap((f) => f.photoIds).sort();
    expect(all).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('folderHint', () => {
  it('describes special folders honestly', () => {
    expect(
      folderHint({ id: 'f', title: 'Duplicates', kind: 'duplicates', photoIds: [], createdAt: 0 }),
    ).toBe('Excluded from export by default');
    expect(folderHint({ id: 'f', title: 'Undated', kind: 'date', photoIds: [], createdAt: 0 })).toBe(
      'No EXIF capture date',
    );
    expect(folderHint({ id: 'f', title: 'Day 01', kind: 'date', hint: 'Captured 1 Apr', photoIds: [], createdAt: 0 })).toBe(
      'Captured 1 Apr',
    );
  });
});
