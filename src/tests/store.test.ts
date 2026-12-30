import { beforeEach, describe, expect, it } from 'vitest';
import { buildFolders } from '@/features/sorting/folders';
import { useSession } from '@/store/session';
import { DEFAULT_PREFERENCES, type DuplicateGroup, type Folder, type PhotoMeta } from '@/types/photo';
import { makePhoto } from './helpers';

function folder(id: string, title: string, photoIds: string[], extra: Partial<Folder> = {}): Folder {
  return { id, title, kind: 'category', photoIds, createdAt: 1, ...extra };
}

beforeEach(() => {
  useSession.getState().reset();
});

describe('folder history (undo / redo)', () => {
  it('snapshots folders on setFolders and restores them with undo / redo', () => {
    const store = useSession.getState();
    const v1 = [folder('a', 'A', ['p1'])];
    const v2 = [folder('a', 'A', ['p1', 'p2'])];
    const v3 = [folder('a', 'Renamed', ['p1', 'p2'])];

    store.setFolders(v1);
    store.setFolders(v2);
    store.setFolders(v3);
    expect(useSession.getState().folders).toEqual(v3);
    expect(useSession.getState().past).toHaveLength(3);

    useSession.getState().undo();
    expect(useSession.getState().folders).toEqual(v2);
    expect(useSession.getState().future).toHaveLength(1);

    useSession.getState().undo();
    expect(useSession.getState().folders).toEqual(v1);

    useSession.getState().redo();
    expect(useSession.getState().folders).toEqual(v2);
    useSession.getState().redo();
    expect(useSession.getState().folders).toEqual(v3);
    expect(useSession.getState().future).toHaveLength(0);
  });

  it('deep-clones snapshots so later mutation of the caller array cannot corrupt history', () => {
    const store = useSession.getState();
    const v1 = [folder('a', 'A', ['p1'], { subfolders: { p1: 'Day 01' } })];
    store.setFolders(v1);
    // Mutate the caller's object after handing it over.
    v1[0].photoIds.push('p2');
    v1[0].subfolders!.p1 = 'MUTATED';
    useSession.getState().setFolders([folder('a', 'B', ['p9'])]);
    useSession.getState().undo();
    expect(useSession.getState().folders[0].photoIds).toEqual(['p1']);
    expect(useSession.getState().folders[0].subfolders).toEqual({ p1: 'Day 01' });
  });

  it('clears the redo stack on a new edit', () => {
    const store = useSession.getState();
    store.setFolders([folder('a', 'A', ['p1'])]);
    store.setFolders([folder('a', 'B', ['p1'])]);
    useSession.getState().undo();
    expect(useSession.getState().future).toHaveLength(1);
    useSession.getState().setFolders([folder('a', 'C', ['p1'])]);
    expect(useSession.getState().future).toHaveLength(0);
  });

  it('skips history when history:false is passed', () => {
    const store = useSession.getState();
    store.setFolders([folder('a', 'A', ['p1'])], { history: false });
    expect(useSession.getState().past).toHaveLength(0);
    expect(useSession.getState().folders).toHaveLength(1);
  });

  it('undo / redo on an empty stack are no-ops', () => {
    const before = useSession.getState().folders;
    useSession.getState().undo();
    useSession.getState().redo();
    expect(useSession.getState().folders).toBe(before);
  });

  it('bounds history to the most recent 30 snapshots', () => {
    for (let i = 0; i < 40; i++) {
      useSession.getState().setFolders([folder('a', `v${i}`, [`p${i}`])]);
    }
    expect(useSession.getState().past.length).toBeLessThanOrEqual(30);
    expect(useSession.getState().past[useSession.getState().past.length - 1][0].title).toBe('v38');
  });
});

describe('setDuplicateKeeper', () => {
  function seed() {
    const prefs = { ...DEFAULT_PREFERENCES };
    const photos: PhotoMeta[] = [
      makePhoto('orig', {
        name: 'sunset-01.jpg',
        category: 'sunset',
        sha256: 'h'.repeat(64),
        size: 400,
        dateSource: 'exif',
        dateTaken: 1000,
      }),
      makePhoto('copy', { name: 'sunset-01 copy.jpg', category: 'sunset', sha256: 'h'.repeat(64), size: 400 }),
      makePhoto('other', { name: 'food-01.jpg', category: 'food', sha256: 'g'.repeat(64), size: 300 }),
    ];
    const duplicates: DuplicateGroup[] = [
      { id: 'dup_h', hash: 'h'.repeat(64), photoIds: ['orig', 'copy'], reclaimableBytes: 400, keepId: 'orig' },
    ];
    const store = useSession.getState();
    store.reset();
    store.setPrefs(prefs);
    store.setCollectionName('Summer');
    store.addPhotos(photos);
    store.setDuplicates(duplicates);
    const folders = buildFolders({
      photos: Object.values(useSession.getState().photos),
      prefs,
      duplicates,
      collectionName: 'Summer',
    });
    store.setFolders(folders);
    return folders;
  }

  it('keeps unrelated copies, renamed folders and nested paths when switching keepers', () => {
    seed();
    const s = useSession.getState();
    s.addPhotos([makePhoto('otherCopy', { category: 'food' })]);
    s.setDuplicates([
      ...s.duplicates,
      { id: 'second', hash: 'g', keepId: 'other', photoIds: ['other', 'otherCopy'], reclaimableBytes: 300 },
    ]);
    s.setFolders([
      folder('user', 'Edits', ['orig', 'other'], { subfolders: { orig: 'Day 1' } }),
      folder('d', 'Copies', ['otherCopy', 'copy'], { kind: 'duplicates' }),
    ]);
    s.setDuplicateKeeper('dup_h', 'copy');
    const [main, copies] = useSession.getState().folders;
    expect(main.photoIds).toEqual(['copy', 'other']);
    expect(main.subfolders).toEqual({ copy: 'Day 1' });
    expect(copies.photoIds).toEqual(['otherCopy', 'orig']);
  });

  it('builds an initial layout with the copy in Duplicates', () => {
    const folders = seed();
    expect(folders.map((f) => f.title)).toEqual(['Sunrise & Sunset', 'Food & Drinks', 'Duplicates']);
    expect(folders[0].photoIds).toEqual(['orig']);
    expect(folders[2].photoIds).toEqual(['copy']);
    expect(useSession.getState().photos.copy.isDuplicateCopy).toBe(true);
    expect(useSession.getState().photos.orig.isDuplicateCopy).toBe(false);
  });

  it('moves the keeper back to its category folder, the old keeper to Duplicates, and pushes undo history', () => {
    seed();
    const pastBefore = useSession.getState().past.length;
    useSession.getState().setDuplicateKeeper('dup_h', 'copy');

    const s = useSession.getState();
    expect(s.duplicates[0].keepId).toBe('copy');
    expect(s.duplicates[0].reclaimableBytes).toBe(400);
    expect(s.photos.copy.isDuplicateCopy).toBe(false);
    expect(s.photos.orig.isDuplicateCopy).toBe(true);
    expect(s.photos.copy.duplicateGroupId).toBe('dup_h');

    const sunset = s.folders.find((f) => f.title === 'Sunrise & Sunset')!;
    const dups = s.folders.find((f) => f.kind === 'duplicates')!;
    expect(sunset.photoIds).toEqual(['copy']);
    expect(dups.photoIds).toEqual(['orig']);
    // food untouched
    expect(s.folders.find((f) => f.title === 'Food & Drinks')!.photoIds).toEqual(['other']);
    // no photo lost or duplicated
    const all = s.folders.flatMap((f) => f.photoIds).sort();
    expect(all).toEqual(['copy', 'orig', 'other']);
    expect(s.past.length).toBe(pastBefore + 1);

    // undo restores the previous keeper, copy flags and layout together
    useSession.getState().undo();
    const afterUndo = useSession.getState();
    expect(afterUndo.folders.find((f) => f.title === 'Sunrise & Sunset')!.photoIds).toEqual(['orig']);
    expect(afterUndo.folders.find((f) => f.kind === 'duplicates')!.photoIds).toEqual(['copy']);
    expect(afterUndo.duplicates[0].keepId).toBe('orig');
    expect(afterUndo.duplicates[0].reclaimableBytes).toBe(400);
    expect(afterUndo.photos.copy.isDuplicateCopy).toBe(true);
    expect(afterUndo.photos.orig.isDuplicateCopy).toBe(false);

    // redo re-applies the new keeper
    useSession.getState().redo();
    const afterRedo = useSession.getState();
    expect(afterRedo.duplicates[0].keepId).toBe('copy');
    expect(afterRedo.photos.orig.isDuplicateCopy).toBe(true);
    expect(afterRedo.photos.copy.isDuplicateCopy).toBe(false);
    expect(afterRedo.folders.find((f) => f.title === 'Sunrise & Sunset')!.photoIds).toEqual(['copy']);
  });

  it('keeps keeper state consistent when undoing a folder edit made after a keeper change', () => {
    seed();
    const store = useSession.getState();
    store.setDuplicateKeeper('dup_h', 'copy');
    // A later, unrelated folder rename.
    const renamed = useSession
      .getState()
      .folders.map((f) => (f.title === 'Sunrise & Sunset' ? { ...f, title: 'Golden hour' } : f));
    useSession.getState().setFolders(renamed);

    // First undo reverts only the rename; the keeper stays 'copy'.
    useSession.getState().undo();
    let s = useSession.getState();
    expect(s.folders.find((f) => f.title === 'Sunrise & Sunset')!.photoIds).toEqual(['copy']);
    expect(s.duplicates[0].keepId).toBe('copy');
    expect(s.photos.orig.isDuplicateCopy).toBe(true);

    // Second undo reverts the keeper change: folders, keeper and flags agree again.
    useSession.getState().undo();
    s = useSession.getState();
    expect(s.folders.find((f) => f.title === 'Sunrise & Sunset')!.photoIds).toEqual(['orig']);
    expect(s.folders.find((f) => f.kind === 'duplicates')!.photoIds).toEqual(['copy']);
    expect(s.duplicates[0].keepId).toBe('orig');
    expect(s.photos.copy.isDuplicateCopy).toBe(true);
    expect(s.photos.orig.isDuplicateCopy).toBe(false);
    // The photo in Duplicates is exactly the flagged copy.
    const dupFolder = s.folders.find((f) => f.kind === 'duplicates')!;
    for (const id of dupFolder.photoIds) expect(s.photos[id].isDuplicateCopy).toBe(true);
  });

  it('creates the category folder if the new keeper belongs to a folder that does not exist yet', () => {
    const prefs = { ...DEFAULT_PREFERENCES };
    const photos: PhotoMeta[] = [
      makePhoto('a', {
        name: 'a.jpg',
        category: 'food',
        sha256: 'x'.repeat(64),
        size: 10,
        dateSource: 'exif',
        dateTaken: 1000,
      }),
      makePhoto('b', { name: 'b.jpg', category: 'food', sha256: 'x'.repeat(64), size: 10 }),
      makePhoto('c', { name: 'c.jpg', category: 'nature', sha256: 'y'.repeat(64), size: 10 }),
    ];
    // Manually build a layout where the food folder is missing (e.g. user removed it).
    const store = useSession.getState();
    store.setPrefs(prefs);
    store.addPhotos(photos);
    store.setDuplicates([
      { id: 'dup_x', hash: 'x'.repeat(64), photoIds: ['a', 'b'], reclaimableBytes: 10, keepId: 'a' },
    ]);
    store.setFolders([
      folder('f_cat_03-nature', 'Nature & Landscapes', ['c']),
      folder('f_duplicates_duplicates', 'Duplicates', ['b'], { kind: 'duplicates' }),
    ]);

    useSession.getState().setDuplicateKeeper('dup_x', 'b');
    const folders = useSession.getState().folders;
    expect(folders.map((f) => f.title)).toEqual(['Nature & Landscapes', 'Food & Drinks', 'Duplicates']);
    expect(folders[1].photoIds).toEqual(['b']);
    expect(folders[1].kind).toBe('category');
    expect(folders[2].photoIds).toEqual(['a']);
  });

  it('ignores unknown groups or keepers that are not members', () => {
    seed();
    const before = useSession.getState().folders;
    useSession.getState().setDuplicateKeeper('dup_h', 'other');
    expect(useSession.getState().folders).toBe(before);
    useSession.getState().setDuplicateKeeper('nope', 'orig');
    expect(useSession.getState().folders).toBe(before);
  });
});

describe('setDuplicates / recordLanding / misc actions', () => {
  it('flags copies across the whole photo order and clears stale flags', () => {
    const store = useSession.getState();
    store.addPhotos([makePhoto('a'), makePhoto('b'), makePhoto('c')]);
    store.setDuplicates([{ id: 'dup_1', hash: 'h', photoIds: ['a', 'b'], reclaimableBytes: 1024, keepId: 'a' }]);
    let s = useSession.getState();
    expect(s.photos.a.isDuplicateCopy).toBe(false);
    expect(s.photos.b.isDuplicateCopy).toBe(true);
    expect(s.photos.c.isDuplicateCopy).toBe(false);
    expect(s.photos.b.duplicateGroupId).toBe('dup_1');

    s.setDuplicates([]);
    s = useSession.getState();
    expect(s.photos.a.isDuplicateCopy).toBe(false);
    expect(s.photos.b.isDuplicateCopy).toBe(false);
    expect(s.photos.b.duplicateGroupId).toBeUndefined();
  });

  it('recordLanding appends each photo once and bumps the tick', () => {
    const s = useSession.getState();
    s.recordLanding('f1', 'p1');
    s.recordLanding('f1', 'p1');
    s.recordLanding('f1', 'p2');
    s.recordLanding('f2', 'p3');
    expect(useSession.getState().landedByFolder).toEqual({ f1: ['p1', 'p2'], f2: ['p3'] });
    expect(useSession.getState().landingTick).toBe(3);
    useSession.getState().resetLanding();
    expect(useSession.getState().landedByFolder).toEqual({});
  });

  it('addPhotos keeps insertion order and does not duplicate ids', () => {
    const s = useSession.getState();
    s.addPhotos([makePhoto('a'), makePhoto('b')]);
    s.addPhotos([makePhoto('b'), makePhoto('c')]);
    expect(useSession.getState().photoOrder).toEqual(['a', 'b', 'c']);
    expect(Object.keys(useSession.getState().photos).sort()).toEqual(['a', 'b', 'c']);
  });

  it('patchPhotos applies only to existing ids and setExcludedFromGroup targets one group', () => {
    const s = useSession.getState();
    s.addPhotos([makePhoto('a'), makePhoto('b')]);
    s.patchPhotos({ a: { category: 'food' }, ghost: { category: 'city' } });
    expect(useSession.getState().photos.a.category).toBe('food');
    expect(useSession.getState().photos.ghost).toBeUndefined();

    s.setSimilarGroups([
      { id: 'g1', kind: 'similar', photoIds: ['a', 'b'], evidence: [], suggestedKeepId: 'a', excludedIds: [] },
      { id: 'g2', kind: 'burst', photoIds: ['a', 'b'], evidence: [], suggestedKeepId: 'b', excludedIds: [] },
    ]);
    useSession.getState().setExcludedFromGroup('g1', ['b']);
    expect(useSession.getState().similarGroups[0].excludedIds).toEqual(['b']);
    expect(useSession.getState().similarGroups[1].excludedIds).toEqual([]);
  });
});
