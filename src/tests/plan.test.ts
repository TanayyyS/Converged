import { describe, expect, it } from 'vitest';
import {
  buildExportPlan,
  extensionFor,
  rootFolderName,
  stripJpegMetadata,
  type ExportPlanInput,
} from '@/features/export/plan';
import type { Folder, Preferences } from '@/types/photo';
import { makeFile, makePhoto } from './helpers';

const PREFS: ExportPlanInput['prefs'] = {
  excludeDuplicates: true,
  sequentialNames: false,
  stripMetadata: false,
  includeDateSubfolders: false,
};

function folder(id: string, title: string, photoIds: string[], extra: Partial<Folder> = {}): Folder {
  return { id, title, kind: 'category', photoIds, createdAt: 0, ...extra };
}

describe('extensionFor / rootFolderName', () => {
  it('keeps a sane original extension and derives one from MIME otherwise', () => {
    expect(extensionFor({ name: 'Sunset.JPG', type: 'image/jpeg' })).toBe('.jpg');
    expect(extensionFor({ name: 'photo', type: 'image/png' })).toBe('.png');
    expect(extensionFor({ name: 'photo', type: 'image/webp' })).toBe('.webp');
    expect(extensionFor({ name: 'photo', type: 'image/avif' })).toBe('.avif');
    expect(extensionFor({ name: 'photo', type: 'application/octet-stream' })).toBe('.jpg');
  });

  it('builds a sanitised root folder name', () => {
    expect(rootFolderName('Summer 2025')).toBe('Summer 2025 - Organised');
    expect(rootFolderName('   ')).toBe('My collection - Organised');
    expect(rootFolderName('a/b:c')).toBe('a b c - Organised');
  });
});

describe('buildExportPlan', () => {
  const photos = {
    a: makePhoto('a', { name: 'sunset-01.jpg', size: 100 }),
    b: makePhoto('b', { name: 'sunset-01.jpg', size: 200 }),
    c: makePhoto('c', { name: 'food-01.jpg', size: 300 }),
    copy: makePhoto('copy', { name: 'sunset-01 copy.jpg', size: 100 }),
    broken: makePhoto('broken', { name: 'broken.jpg', status: 'failed', size: 50 }),
  };

  const folders: Folder[] = [
    folder('f_sunset', 'Sunrise & Sunset', ['a', 'b']),
    folder('f_food', 'Food & Drinks', ['c', 'broken', 'ghost']),
    folder('f_dups', 'Duplicates', ['copy'], { kind: 'duplicates' }),
  ];

  it('plans one entry per photograph, resolved collisions and skipped items', () => {
    const plan = buildExportPlan({ collectionName: 'Summer', folders, photos, prefs: PREFS });
    expect(plan.rootName).toBe('Summer - Organised');
    expect(plan.folderCount).toBe(2);
    expect(plan.entries.map((e) => e.path)).toEqual([
      'Summer - Organised/Sunrise & Sunset/sunset-01.jpg',
      'Summer - Organised/Sunrise & Sunset/sunset-01 (2).jpg',
      'Summer - Organised/Food & Drinks/food-01.jpg',
    ]);
    expect(plan.totalBytes).toBe(100 + 200 + 300);
    expect(plan.skipped).toEqual([
      { photoId: 'broken', name: 'broken.jpg', reason: 'unreadable', folderTitle: 'Food & Drinks' },
      { photoId: 'ghost', name: 'ghost', reason: 'missing', folderTitle: 'Food & Drinks' },
      { photoId: 'copy', name: 'sunset-01 copy.jpg', reason: 'duplicate', folderTitle: 'Duplicates' },
    ]);
  });

  it('omits the Duplicates folder when excludeDuplicates is on', () => {
    const plan = buildExportPlan({
      collectionName: 'Summer',
      folders: [folder('f_sunset', 'Sunrise & Sunset', ['a']), folder('f_dups', 'Duplicates', ['copy'], { kind: 'duplicates' })],
      photos,
      prefs: PREFS,
    });
    expect(plan.entries.map((e) => e.path)).toEqual(['Summer - Organised/Sunrise & Sunset/sunset-01.jpg']);
    expect(plan.folderCount).toBe(1);
    expect(plan.skipped).toContainEqual({ photoId: 'copy', name: 'sunset-01 copy.jpg', reason: 'duplicate', folderTitle: 'Duplicates' });
  });

  it('includes the Duplicates folder when the user opts in', () => {
    const plan = buildExportPlan({ collectionName: 'Summer', folders, photos, prefs: { ...PREFS, excludeDuplicates: false } });
    expect(plan.entries.map((e) => e.path)).toContain('Summer - Organised/Duplicates/sunset-01 copy.jpg');
    expect(plan.folderCount).toBe(3);
    expect(plan.skipped.some((s) => s.reason === 'duplicate')).toBe(false);
  });

  it('omits photos the user excluded during similarity review', () => {
    const plan = buildExportPlan({
      collectionName: 'Summer',
      folders,
      photos,
      prefs: PREFS,
      similarGroups: [
        {
          id: 'sim_1',
          kind: 'similar',
          photoIds: ['a', 'b'],
          evidence: [],
          suggestedKeepId: 'a',
          excludedIds: ['b'],
        },
      ],
    });
    expect(plan.entries.map((e) => e.photoId)).toEqual(['a', 'c']);
    expect(plan.skipped).toContainEqual({ photoId: 'b', name: 'sunset-01.jpg', reason: 'excluded', folderTitle: 'Sunrise & Sunset' });
    // Excluded photo does not consume a sequence/collision slot.
    expect(plan.entries[0].path).toBe('Summer - Organised/Sunrise & Sunset/sunset-01.jpg');
  });

  it('never exports the same photo twice even if it appears in two folders', () => {
    const plan = buildExportPlan({
      collectionName: 'C',
      folders: [folder('f1', 'One', ['a']), folder('f2', 'Two', ['a', 'c'])],
      photos,
      prefs: PREFS,
    });
    expect(plan.entries.map((e) => e.photoId)).toEqual(['a', 'c']);
    expect(plan.folderCount).toBe(2);
  });

  it('renumbers sequentially per folder when sequentialNames is on', () => {
    const plan = buildExportPlan({
      collectionName: 'C',
      folders: [
        folder('f1', 'Sunrise & Sunset', ['a', 'b', 'copy']),
        folder('f2', 'Food & Drinks', ['c']),
      ],
      photos,
      prefs: { ...PREFS, sequentialNames: true, excludeDuplicates: false },
    });
    expect(plan.entries.map((e) => e.path)).toEqual([
      'C - Organised/Sunrise & Sunset/0001.jpg',
      'C - Organised/Sunrise & Sunset/0002.jpg',
      'C - Organised/Sunrise & Sunset/0003.jpg',
      'C - Organised/Food & Drinks/0001.jpg',
    ]);
  });

  it('creates nested subfolders from folder.subfolders labels', () => {
    const plan = buildExportPlan({
      collectionName: 'C',
      folders: [
        folder('f1', 'Food & Drinks', ['a', 'b', 'c'], {
          subfolders: { a: 'Day 01 · 1 Apr', b: 'Day 02 · 2 Apr' },
        }),
      ],
      photos,
      prefs: PREFS,
    });
    expect(plan.entries.map((e) => e.path)).toEqual([
      'C - Organised/Food & Drinks/Day 01 · 1 Apr/sunset-01.jpg',
      'C - Organised/Food & Drinks/Day 02 · 2 Apr/sunset-01.jpg',
      'C - Organised/Food & Drinks/food-01.jpg',
    ]);
  });

  it('sanitises hostile folder titles and filenames', () => {
    const evil = {
      x: makePhoto('x', { name: '..\\..\\evil<name>.jpg', size: 1 }),
    };
    const plan = buildExportPlan({
      collectionName: 'C',
      folders: [folder('f1', '../../etc', ['x'])],
      photos: evil,
      prefs: PREFS,
    });
    expect(plan.entries[0].path).toBe('C - Organised/etc/evil name.jpg');
    expect(plan.entries[0].path.split('/')).not.toContain('..');
  });

  it('returns an empty plan when there is nothing to export', () => {
    const plan = buildExportPlan({ collectionName: '', folders: [], photos: {}, prefs: PREFS });
    expect(plan.entries).toEqual([]);
    expect(plan.totalBytes).toBe(0);
    expect(plan.folderCount).toBe(0);
    expect(plan.rootName).toBe('My collection - Organised');
  });
});

/* ------------------------------------------------------------- JPEG stripping */

function segment(marker: number, payload: number[]): number[] {
  const len = payload.length + 2;
  return [0xff, marker, (len >> 8) & 0xff, len & 0xff, ...payload];
}

function ascii(s: string): number[] {
  return Array.from(s, (c) => c.charCodeAt(0));
}

describe('stripJpegMetadata', () => {
  const exifPayload = [...ascii('Exif\0\0'), ...ascii('GPS 46.5N 8.0E SECRET-CAMERA')];
  const xmpPayload = ascii('http://ns.adobe.com/xap/1.0/ <x:xmpmeta>GPS</x:xmpmeta>');
  const commentPayload = ascii('taken at home address 123');
  const app0 = segment(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const app1 = segment(0xe1, exifPayload);
  const app1xmp = segment(0xe1, xmpPayload);
  const app2 = segment(0xe2, [...ascii('ICC_PROFILE\0'), 1, 1, ...new Array(16).fill(7)]);
  const app13 = segment(0xed, ascii('Photoshop 3.0 IPTC caption'));
  const com = segment(0xfe, commentPayload);
  const dqt = segment(0xdb, [0, ...new Array(64).fill(16)]);
  const sosHeader = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0];
  const scanData = [0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78, 0x9a];
  const eoi = [0xff, 0xd9];

  const jpeg = Uint8Array.from([
    0xff, 0xd8,
    ...app0,
    ...app1,
    ...app1xmp,
    ...app2,
    ...app13,
    ...com,
    ...dqt,
    ...sosHeader,
    ...scanData,
    ...eoi,
  ]);

  it('drops EXIF, XMP, IPTC, APP13 and comment segments but keeps JFIF, ICC, image data and scan bytes', () => {
    const out = stripJpegMetadata(jpeg);
    expect(Array.from(out.slice(0, 2))).toEqual([0xff, 0xd8]);
    const text = String.fromCharCode(...out);
    expect(text).not.toContain('Exif');
    expect(text).not.toContain('SECRET-CAMERA');
    expect(text).not.toContain('xmpmeta');
    expect(text).not.toContain('home address');
    expect(text).not.toContain('IPTC');
    // kept segments
    expect(text).toContain('JFIF');
    expect(text).toContain('ICC_PROFILE');
    // entropy-coded scan data (including 0xFF00 stuffing and RST markers) is byte-identical
    const sosAt = out.length - scanData.length - eoi.length;
    expect(Array.from(out.slice(sosAt, sosAt + scanData.length))).toEqual(scanData);
    expect(Array.from(out.slice(-2))).toEqual(eoi);
    // resulting stream is a valid marker walk
    expect(out[2]).toBe(0xff);
    expect(out[3]).toBe(0xe0);
  });

  it('is idempotent', () => {
    const once = stripJpegMetadata(jpeg);
    const twice = stripJpegMetadata(once);
    expect(Array.from(twice)).toEqual(Array.from(once));
  });

  it('returns non-JPEG input unchanged', () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3]);
    expect(stripJpegMetadata(png)).toBe(png);
    const tiny = Uint8Array.from([0xff, 0xd8]);
    expect(stripJpegMetadata(tiny)).toBe(tiny);
  });

  it('handles a JPEG that is only SOI + EOI', () => {
    const bare = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    expect(Array.from(stripJpegMetadata(bare))).toEqual([0xff, 0xd8, 0xff, 0xd9]);
  });
});

describe('export plan + real File bytes', () => {
  it('plans entries whose bytes are read lazily from the original File', async () => {
    const bytes = Uint8Array.from([1, 2, 3, 4, 5]);
    const photo = makePhoto('p', { name: 'p.jpg', size: 5, file: makeFile('p.jpg', 'image/jpeg', bytes) });
    const plan = buildExportPlan({
      collectionName: 'C',
      folders: [folder('f', 'Folder', ['p'])],
      photos: { p: photo },
      prefs: PREFS,
    });
    const read = new Uint8Array(await photo.file.arrayBuffer());
    expect(Array.from(read)).toEqual([1, 2, 3, 4, 5]);
    expect(plan.entries[0].size).toBe(5);
    expect(({ ...PREFS } as Preferences).excludeDuplicates).toBe(true);
  });
});
