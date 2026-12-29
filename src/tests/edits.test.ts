import { describe, expect, it } from 'vitest';
import {
  createFolder,
  mergeFolders,
  movePhotos,
  removeFolder,
  renameFolder,
  totalFolderPhotos,
} from '@/features/sorting/edits';
import type { Folder } from '@/types/photo';

function folder(id: string, title: string, photoIds: string[], extra: Partial<Folder> = {}): Folder {
  return { id, title, kind: 'category', photoIds, createdAt: 1, ...extra };
}

const BASE: Folder[] = [
  folder('f_a', 'Food & Drinks', ['p1', 'p2'], { subfolders: { p1: 'Day 01' } }),
  folder('f_b', 'Nature & Landscapes', ['p3']),
  folder('f_empty', 'Empty', []),
];

describe('createFolder', () => {
  it('appends an empty user folder without mutating the input', () => {
    const snapshot = structuredClone(BASE);
    const { folders, folderId } = createFolder(BASE, '  Trip   favourites ', 'f_new');
    expect(BASE).toEqual(snapshot);
    expect(folders).toHaveLength(4);
    expect(folders[3]).toMatchObject({ id: 'f_new', title: 'Trip favourites', kind: 'custom', photoIds: [], userCreated: true });
    expect(folderId).toBe('f_new');
    expect(folders[3]).not.toBe(BASE[2]);
  });

  it('falls back to "New folder" for blank titles and clamps length', () => {
    expect(createFolder([], '   ', 'f1').folders[0].title).toBe('New folder');
    expect(createFolder([], 'x'.repeat(120), 'f2').folders[0].title).toHaveLength(60);
  });
});

describe('renameFolder', () => {
  it('renames only the target and keeps other folders intact', () => {
    const snapshot = structuredClone(BASE);
    const next = renameFolder(BASE, 'f_a', '  Meals  ');
    expect(BASE).toEqual(snapshot);
    expect(next[0].title).toBe('Meals');
    expect(next[1]).toEqual(BASE[1]);
    expect(next[0].photoIds).toEqual(['p1', 'p2']);
    expect(next[0].subfolders).toEqual({ p1: 'Day 01' });
  });

  it('falls back to "Untitled folder" for an empty title', () => {
    expect(renameFolder(BASE, 'f_a', '   ')[0].title).toBe('Untitled folder');
  });

  it('is a no-op for an unknown id', () => {
    expect(renameFolder(BASE, 'missing', 'X')).toEqual(BASE);
  });
});

describe('mergeFolders', () => {
  it('moves all photos into the target, de-duplicates, and removes the source', () => {
    const folders = [
      folder('a', 'A', ['p1', 'p2']),
      folder('b', 'B', ['p2', 'p3']),
      folder('c', 'C', ['p4']),
    ];
    const next = mergeFolders(folders, 'a', 'b');
    expect(next.map((f) => f.id)).toEqual(['b', 'c']);
    expect(next[0].photoIds).toEqual(['p2', 'p3', 'p1']);
    expect(folders[0].photoIds).toEqual(['p1', 'p2']);
  });

  it('returns the same array for self-merge or unknown ids', () => {
    expect(mergeFolders(BASE, 'f_a', 'f_a')).toBe(BASE);
    expect(mergeFolders(BASE, 'f_a', 'nope')).toBe(BASE);
    expect(mergeFolders(BASE, 'nope', 'f_a')).toBe(BASE);
  });

  it('preserves total photo count', () => {
    const before = totalFolderPhotos(BASE);
    expect(totalFolderPhotos(mergeFolders(BASE, 'f_a', 'f_b'))).toBe(before);
  });
});

describe('removeFolder', () => {
  it('removes an empty folder outright', () => {
    const next = removeFolder(BASE, 'f_empty');
    expect(next.map((f) => f.id)).toEqual(['f_a', 'f_b']);
  });

  it('never drops photos: non-empty folders move members to an "Unsorted" folder', () => {
    const next = removeFolder(BASE, 'f_a');
    expect(next.map((f) => f.id)).toEqual(['f_b', 'f_empty', 'f_custom_unsorted']);
    const unsorted = next[2];
    expect(unsorted.title).toBe('Unsorted');
    expect(unsorted.photoIds).toEqual(['p1', 'p2']);
    expect(totalFolderPhotos(next)).toBe(totalFolderPhotos(BASE));
    expect(BASE[0].photoIds).toEqual(['p1', 'p2']);
  });

  it('merges into an existing Unsorted folder', () => {
    const withUnsorted = [...BASE, folder('f_custom_unsorted', 'Unsorted', ['p9'], { kind: 'custom' })];
    const next = removeFolder(withUnsorted, 'f_a');
    const unsorted = next.find((f) => f.id === 'f_custom_unsorted')!;
    expect(unsorted.photoIds).toEqual(['p9', 'p1', 'p2']);
  });

  it('is a no-op for an unknown id', () => {
    expect(removeFolder(BASE, 'nope')).toBe(BASE);
  });
});

describe('movePhotos', () => {
  it('moves photos out of every other folder into the target and cleans nested labels', () => {
    const next = movePhotos(BASE, ['p1', 'p3'], 'f_b');
    expect(next.find((f) => f.id === 'f_a')?.photoIds).toEqual(['p2']);
    expect(next.find((f) => f.id === 'f_a')?.subfolders).toEqual({});
    expect(next.find((f) => f.id === 'f_b')?.photoIds).toEqual(['p3', 'p1']);
    expect(BASE[0].photoIds).toEqual(['p1', 'p2']);
  });

  it('does not duplicate photos already in the target', () => {
    const next = movePhotos(BASE, ['p3', 'p1', 'p1'], 'f_b');
    expect(next.find((f) => f.id === 'f_b')?.photoIds).toEqual(['p3', 'p1']);
    expect(totalFolderPhotos(next)).toBe(totalFolderPhotos(BASE));
  });

  it('returns the input for empty selections or unknown targets', () => {
    expect(movePhotos(BASE, [], 'f_b')).toBe(BASE);
    expect(movePhotos(BASE, ['p1'], 'missing')).toBe(BASE);
  });
});
