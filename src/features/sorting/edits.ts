/**
 * Pure folder edits used by the workspace. Every function returns a new array
 * and never mutates its input, so the store can snapshot folders for undo/redo.
 */
import type { Folder } from '@/types/photo';
import { uid } from '@/utilities/format';

function cloneFolders(folders: Folder[]): Folder[] {
  return folders.map((f) => ({
    ...f,
    photoIds: [...f.photoIds],
    ...(f.subfolders ? { subfolders: { ...f.subfolders } } : {}),
  }));
}

function cleanTitle(input: string, fallback = 'Untitled folder'): string {
  const t = input.replace(/\s+/g, ' ').trim().slice(0, 60);
  return t || fallback;
}

/** Adds a new empty user folder at the end (before system tail folders when possible). */
export function createFolder(folders: Folder[], title: string, id = uid('f')): { folders: Folder[]; folderId: string } {
  const next = cloneFolders(folders);
  const folder: Folder = {
    id,
    title: cleanTitle(title, 'New folder'),
    kind: 'custom',
    photoIds: [],
    createdAt: Date.now(),
    hint: 'Your folder',
    userCreated: true,
  };
  next.push(folder);
  return { folders: next, folderId: id };
}

export function renameFolder(folders: Folder[], folderId: string, title: string): Folder[] {
  const clean = cleanTitle(title);
  return cloneFolders(folders).map((f) => (f.id === folderId ? { ...f, title: clean } : f));
}

export function mergeFolders(folders: Folder[], sourceId: string, targetId: string): Folder[] {
  if (sourceId === targetId) return folders;
  const source = folders.find((f) => f.id === sourceId);
  const target = folders.find((f) => f.id === targetId);
  if (!source || !target) return folders;
  const next = cloneFolders(folders).filter((f) => f.id !== sourceId);
  const dest = next.find((f) => f.id === targetId)!;
  for (const id of source.photoIds) {
    if (!dest.photoIds.includes(id)) dest.photoIds.push(id);
  }
  return next;
}

/**
 * Removes a folder. Photos inside are preserved in an "Unsorted" folder so no
 * photograph is ever silently dropped; empty folders simply disappear.
 */
export function removeFolder(folders: Folder[], folderId: string, unsortedId = 'f_custom_unsorted'): Folder[] {
  const victim = folders.find((f) => f.id === folderId);
  if (!victim) return folders;
  let next = cloneFolders(folders).filter((f) => f.id !== folderId);
  if (victim.photoIds.length === 0) return next;
  let fallback = next.find((f) => f.id === unsortedId);
  if (!fallback) {
    fallback = {
      id: unsortedId,
      title: 'Unsorted',
      kind: 'custom',
      photoIds: [],
      createdAt: Date.now(),
      hint: 'Moved here when their folder was removed',
      userCreated: true,
    };
    next = [...next, fallback];
  }
  for (const id of victim.photoIds) if (!fallback.photoIds.includes(id)) fallback.photoIds.push(id);
  return next;
}

/** Moves photos to the end of the target folder, removing them from wherever else they were. */
export function movePhotos(folders: Folder[], photoIds: string[], targetId: string): Folder[] {
  const ids = new Set(photoIds);
  if (ids.size === 0) return folders;
  if (!folders.some((f) => f.id === targetId)) return folders;
  const next = cloneFolders(folders);
  for (const f of next) {
    if (f.id === targetId) continue;
    f.photoIds = f.photoIds.filter((id) => !ids.has(id));
    if (f.subfolders) for (const id of ids) delete f.subfolders[id];
  }
  const target = next.find((f) => f.id === targetId)!;
  const present = new Set(target.photoIds);
  for (const id of photoIds) {
    if (!present.has(id)) {
      target.photoIds.push(id);
      present.add(id);
    }
  }
  return next;
}

/** Moves a photo to the folder with the given category title, creating/finding it as needed. */
export function totalFolderPhotos(folders: Folder[]): number {
  return folders.reduce((n, f) => n + f.photoIds.length, 0);
}
