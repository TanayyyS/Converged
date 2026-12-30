import { unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { buildExportPlan, type ExportPlanInput } from '@/features/export/plan';
import {
  ExportAbortedError,
  ExportLimitError,
  ZIP_SOFT_LIMIT_BYTES,
  buildZip,
  saveToDirectory,
} from '@/features/export/zip';
import type { Folder, PhotoMeta } from '@/types/photo';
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

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

function jpegWithExif(): Uint8Array {
  const exifText = Array.from('Exif\0\0GPS-SECRET-46.5N', (c) => c.charCodeAt(0));
  const exifLen = exifText.length + 2;
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe1,
    (exifLen >> 8) & 0xff,
    exifLen & 0xff,
    ...exifText,
    0xff,
    0xda,
    0x00,
    0x08,
    1,
    1,
    0,
    0,
    63,
    0,
    0x01,
    0x02,
    0x03,
    0x04,
    0x05,
    0x06,
    0x07,
    0x08,
    0xff,
    0xd9,
  ]);
}

describe('buildZip', () => {
  it('stores original bytes verbatim under the planned paths', async () => {
    const bytesA = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const bytesB = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 11, 12, 13, 0xff, 0xd9]);
    const photos: Record<string, PhotoMeta> = {
      a: makePhoto('a', {
        name: 'sunset-01.jpg',
        size: bytesA.length,
        file: makeFile('sunset-01.jpg', 'image/jpeg', bytesA),
      }),
      b: makePhoto('b', {
        name: 'food-01.jpg',
        size: bytesB.length,
        file: makeFile('food-01.jpg', 'image/jpeg', bytesB),
      }),
    };
    const plan = buildExportPlan({
      collectionName: 'Summer',
      folders: [folder('f1', 'Sunrise & Sunset', ['a']), folder('f2', 'Food & Drinks', ['b'])],
      photos,
      prefs: PREFS,
    });

    const progress: [number, number, string][] = [];
    const result = await buildZip(plan, photos, {
      stripMetadata: false,
      onProgress: (done, total, label) => progress.push([done, total, label]),
    });

    expect(result.entries).toBe(2);
    expect(result.bytes).toBe(result.blob.size);
    const unzipped = unzipSync(await blobBytes(result.blob));
    expect(Object.keys(unzipped).sort()).toEqual([
      'Summer - Organised/Food & Drinks/food-01.jpg',
      'Summer - Organised/Sunrise & Sunset/sunset-01.jpg',
    ]);
    // Byte-for-byte identical to the originals.
    expect(Array.from(unzipped['Summer - Organised/Sunrise & Sunset/sunset-01.jpg'])).toEqual(Array.from(bytesA));
    expect(Array.from(unzipped['Summer - Organised/Food & Drinks/food-01.jpg'])).toEqual(Array.from(bytesB));
    // Progress reaches the final packaging event.
    expect(progress[progress.length - 1]).toEqual([2, 2, 'Packaging archive']);
    expect(progress[0]).toEqual([0, 2, 'Summer - Organised/Sunrise & Sunset/sunset-01.jpg']);
  });

  it('strips EXIF from JPEGs only when stripMetadata is on', async () => {
    const raw = jpegWithExif();
    const photos: Record<string, PhotoMeta> = {
      a: makePhoto('a', { name: 'a.jpg', size: raw.length, file: makeFile('a.jpg', 'image/jpeg', raw) }),
      b: makePhoto('b', { name: 'b.jpg', size: raw.length, file: makeFile('b.jpg', 'image/jpeg', raw) }),
    };
    const plan = buildExportPlan({
      collectionName: 'C',
      folders: [folder('f', 'Folder', ['a', 'b'])],
      photos,
      prefs: PREFS,
    });

    const kept = unzipSync(await blobBytes((await buildZip(plan, photos, { stripMetadata: false })).blob));
    expect(Array.from(kept['C - Organised/Folder/a.jpg'])).toEqual(Array.from(raw));

    const stripped = unzipSync(await blobBytes((await buildZip(plan, photos, { stripMetadata: true })).blob));
    const out = stripped['C - Organised/Folder/a.jpg'];
    expect(out.length).toBeLessThan(raw.length);
    expect(Array.from(out)).not.toEqual(Array.from(raw));
    expect(String.fromCharCode(...out)).not.toContain('Exif');
    expect(String.fromCharCode(...out)).not.toContain('SECRET');
    // Scan data and EOI preserved byte-for-byte.
    expect(Array.from(out.slice(-10))).toEqual([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0xff, 0xd9]);
  });

  it('does not strip non-JPEG data even when stripMetadata is on', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const photos: Record<string, PhotoMeta> = {
      p: makePhoto('p', {
        name: 'p.png',
        type: 'image/png',
        size: png.length,
        file: makeFile('p.png', 'image/png', png),
      }),
    };
    const plan = buildExportPlan({ collectionName: 'C', folders: [folder('f', 'F', ['p'])], photos, prefs: PREFS });
    const unzipped = unzipSync(await blobBytes((await buildZip(plan, photos, { stripMetadata: true })).blob));
    expect(Array.from(unzipped['C - Organised/F/p.png'])).toEqual(Array.from(png));
  });

  it('aborts cleanly when the signal is already aborted', async () => {
    const photos: Record<string, PhotoMeta> = {
      a: makePhoto('a', { size: 4, file: makeFile('a.jpg', 'image/jpeg', Uint8Array.from([1, 2, 3, 4])) }),
    };
    const plan = buildExportPlan({ collectionName: 'C', folders: [folder('f', 'F', ['a'])], photos, prefs: PREFS });
    const controller = new AbortController();
    controller.abort();
    await expect(buildZip(plan, photos, { stripMetadata: false, signal: controller.signal })).rejects.toBeInstanceOf(
      ExportAbortedError,
    );
  });

  it('aborts between files when cancelled mid-export', async () => {
    const photos: Record<string, PhotoMeta> = {
      a: makePhoto('a', { size: 4, file: makeFile('a.jpg', 'image/jpeg', Uint8Array.from([1, 2, 3, 4])) }),
      b: makePhoto('b', { size: 4, file: makeFile('b.jpg', 'image/jpeg', Uint8Array.from([5, 6, 7, 8])) }),
    };
    const plan = buildExportPlan({
      collectionName: 'C',
      folders: [folder('f', 'F', ['a', 'b'])],
      photos,
      prefs: PREFS,
    });
    const controller = new AbortController();
    const promise = buildZip(plan, photos, {
      stripMetadata: false,
      signal: controller.signal,
      onProgress: (done) => {
        if (done === 1) controller.abort();
      },
    });
    await expect(promise).rejects.toBeInstanceOf(ExportAbortedError);
  });

  it('refuses collections above the safe ZIP size limit', async () => {
    const photos: Record<string, PhotoMeta> = {
      a: makePhoto('a', { size: ZIP_SOFT_LIMIT_BYTES + 1, file: makeFile('a.jpg') }),
    };
    const plan = buildExportPlan({ collectionName: 'C', folders: [folder('f', 'F', ['a'])], photos, prefs: PREFS });
    expect(plan.totalBytes).toBeGreaterThan(ZIP_SOFT_LIMIT_BYTES);
    await expect(buildZip(plan, photos, { stripMetadata: false })).rejects.toBeInstanceOf(ExportLimitError);
  });

  it('handles an empty plan', async () => {
    const plan = buildExportPlan({ collectionName: 'C', folders: [], photos: {}, prefs: PREFS });
    const result = await buildZip(plan, {}, { stripMetadata: false });
    expect(result.entries).toBe(0);
    expect(unzipSync(await blobBytes(result.blob))).toEqual({});
  });
});

describe('saveToDirectory', () => {
  it('writes each file into real nested directories mirroring the plan', async () => {
    type Node = { name: string; dirs: Map<string, Node>; files: Map<string, Uint8Array> };
    const makeNode = (name: string): Node => ({ name, dirs: new Map(), files: new Map() });
    const root = makeNode('root');
    const handleFor = (node: Node): unknown => ({
      name: node.name,
      getDirectoryHandle: async (name: string, opts?: { create?: boolean }) => {
        if (!node.dirs.has(name)) {
          if (!opts?.create) throw new DOMException('not found', 'NotFoundError');
          node.dirs.set(name, makeNode(name));
        }
        return handleFor(node.dirs.get(name)!);
      },
      getFileHandle: async (name: string, opts?: { create?: boolean }) => {
        if (!opts?.create && !node.files.has(name)) throw new Error('not found');
        return {
          createWritable: async () => {
            const chunks: Uint8Array[] = [];
            return {
              write: async (data: Blob | Uint8Array) => {
                const bytes = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
                chunks.push(bytes);
              },
              close: async () => {
                const total = chunks.reduce((n, c) => n + c.length, 0);
                const out = new Uint8Array(total);
                let offset = 0;
                for (const c of chunks) {
                  out.set(c, offset);
                  offset += c.length;
                }
                node.files.set(name, out);
              },
            };
          },
        };
      },
    });

    const bytesA = Uint8Array.from([9, 8, 7]);
    const bytesB = Uint8Array.from([1, 1, 2, 3, 5]);
    const photos: Record<string, PhotoMeta> = {
      a: makePhoto('a', { name: 'a.jpg', size: bytesA.length, file: makeFile('a.jpg', 'image/jpeg', bytesA) }),
      b: makePhoto('b', { name: 'b.jpg', size: bytesB.length, file: makeFile('b.jpg', 'image/jpeg', bytesB) }),
    };
    const plan = buildExportPlan({
      collectionName: 'Summer',
      folders: [
        folder('f1', 'Sunrise & Sunset', ['a'], { subfolders: { a: 'Day 01 · 1 Apr' } }),
        folder('f2', 'Food & Drinks', ['b']),
      ],
      photos,
      prefs: PREFS,
    });

    const onProgress = vi.fn();
    const result = await saveToDirectory(handleFor(root) as never, plan, photos, { stripMetadata: false, onProgress });
    expect(result).toEqual({ entries: 2, bytes: bytesA.length + bytesB.length });
    const collection = root.dirs.get('Summer - Organised')!;
    expect(collection).toBeDefined();
    const sunset = collection.dirs.get('Sunrise & Sunset')!;
    const nested = sunset.dirs.get('Day 01 · 1 Apr')!;
    expect(Array.from(nested.files.get('a.jpg')!)).toEqual(Array.from(bytesA));
    expect(Array.from(collection.dirs.get('Food & Drinks')!.files.get('b.jpg')!)).toEqual(Array.from(bytesB));
    expect(onProgress).toHaveBeenLastCalledWith(2, 2, 'Done');
    await expect(saveToDirectory(handleFor(root) as never, plan, photos, { stripMetadata: false })).rejects.toThrow(
      'already exists',
    );
  });

  it('throws ExportAbortedError when aborted before writing', async () => {
    const photos: Record<string, PhotoMeta> = {
      a: makePhoto('a', { size: 3, file: makeFile('a.jpg', 'image/jpeg', Uint8Array.from([1, 2, 3])) }),
    };
    const plan = buildExportPlan({ collectionName: 'C', folders: [folder('f', 'F', ['a'])], photos, prefs: PREFS });
    const controller = new AbortController();
    controller.abort();
    const root = {
      name: 'root',
      getDirectoryHandle: async () => ({
        name: 'x',
        getDirectoryHandle: async () => ({}),
        getFileHandle: async () => ({}),
      }),
    };
    await expect(
      saveToDirectory(root as never, plan, photos, { stripMetadata: false, signal: controller.signal }),
    ).rejects.toBeInstanceOf(ExportAbortedError);
  });
});
