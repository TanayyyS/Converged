import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Images, Merge, Pencil, Trash2, X } from 'lucide-react';
import { mergeFolders, removeFolder, renameFolder } from '@/features/sorting/edits';
import { useSession } from '@/store/session';
import type { Folder, PhotoMeta } from '@/types/photo';
import { formatCount, pluralize } from '@/utilities/format';
import { folderIcon } from './folderIcon';

type Props = {
  folder: Folder;
  folders: Folder[];
  photos: Record<string, PhotoMeta>;
  excludedIds: Set<string>;
  onOpenGallery: (folderId: string) => void;
};

export function FolderCard({ folder, folders, photos, excludedIds, onOpenGallery }: Props) {
  const setFolders = useSession((s) => s.setFolders);
  const pushToast = useSession((s) => s.pushToast);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(folder.title);
  const [mergeOpen, setMergeOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const Icon = folderIcon(folder, photos);
  const members = useMemo(
    () => folder.photoIds.map((id) => photos[id]).filter((p): p is PhotoMeta => Boolean(p)),
    [folder.photoIds, photos],
  );
  const visible = members.slice(0, 5);
  const overflow = members.length - visible.length;
  const excludedCount = members.filter((p) => excludedIds.has(p.id)).length;

  useEffect(() => {
    if (renaming) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [renaming]);

  useEffect(() => {
    if (!mergeOpen) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMergeOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMergeOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [mergeOpen]);

  const startRename = () => {
    setDraft(folder.title);
    setRenaming(true);
  };

  const commitRename = () => {
    const clean = draft.trim().slice(0, 60);
    if (!clean || clean === folder.title) {
      setRenaming(false);
      return;
    }
    setFolders(renameFolder(folders, folder.id, clean));
    setRenaming(false);
    pushToast({ tone: 'success', title: 'Folder renamed', detail: `“${folder.title}” is now “${clean}”. Undo is available.` });
  };

  const doMerge = (targetId: string) => {
    const target = folders.find((f) => f.id === targetId);
    if (!target) return;
    const count = folder.photoIds.length;
    setFolders(mergeFolders(folders, folder.id, targetId));
    setMergeOpen(false);
    pushToast({
      tone: 'success',
      title: 'Folders merged',
      detail: `${pluralize(count, 'photo')} moved from “${folder.title}” into “${target.title}”. Undo is available.`,
    });
  };

  const doRemove = () => {
    const count = folder.photoIds.length;
    setFolders(removeFolder(folders, folder.id));
    pushToast({
      tone: count > 0 ? 'warning' : 'info',
      title: count > 0 ? `“${folder.title}” removed` : 'Empty folder removed',
      detail:
        count > 0
          ? `${pluralize(count, 'photo')} moved to Unsorted so nothing is lost. Originals untouched.`
          : 'No photos were affected.',
    });
  };

  const others = folders.filter((f) => f.id !== folder.id);

  return (
    <article className={`folder-card${members.length === 0 ? ' is-empty' : ''}`} data-folder-id={folder.id}>
      <header className="folder-card__head">
        <span className="folder-card__icon" aria-hidden="true">
          <Icon size={18} strokeWidth={1.6} />
        </span>
        <div className="folder-card__titles">
          {renaming ? (
            <form
              className="folder-card__rename"
              onSubmit={(e) => {
                e.preventDefault();
                commitRename();
              }}
            >
              <input
                ref={inputRef}
                className="input input--compact"
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, 60))}
                maxLength={60}
                aria-label={`Rename ${folder.title}`}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenaming(false);
                }}
              />
              <button type="submit" className="icon-btn icon-btn--tiny" aria-label="Save folder name">
                <Check size={15} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" className="icon-btn icon-btn--tiny" aria-label="Cancel rename" onClick={() => setRenaming(false)}>
                <X size={15} strokeWidth={2} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <h3 className="folder-card__title">{folder.title}</h3>
          )}
          <p className="folder-card__hint">
            {folder.hint ?? `${pluralize(members.length, 'photo')}`}
            {excludedCount > 0 && <span className="folder-card__excluded"> · {excludedCount} excluded from export</span>}
          </p>
        </div>
        <span className="mono folder-card__count" aria-label={`${members.length} photos`}>
          {formatCount(members.length)}
        </span>
      </header>

      <button
        type="button"
        className="folder-card__mosaic"
        data-count={Math.min(visible.length, 5)}
        onClick={() => onOpenGallery(folder.id)}
        aria-label={`Open ${folder.title} gallery — ${pluralize(members.length, 'photo')}`}
      >
        {visible.length === 0 ? (
          <span className="folder-card__empty">
            <Icon size={22} strokeWidth={1.4} aria-hidden="true" />
            <span>Empty folder</span>
            <small>Move photos here from any gallery.</small>
          </span>
        ) : (
          visible.map((p) => (
            <span key={p.id} className={`folder-card__tile${excludedIds.has(p.id) ? ' is-excluded' : ''}`}>
              {p.thumbUrl ? <img src={p.thumbUrl} alt="" loading="lazy" decoding="async" /> : null}
            </span>
          ))
        )}
        {overflow > 0 && (
          <span className="folder-card__overflow" aria-hidden="true">
            +{formatCount(overflow)}
          </span>
        )}
      </button>

      <footer className="folder-card__actions">
        <button type="button" className="fc-action" onClick={() => onOpenGallery(folder.id)}>
          <Images size={15} strokeWidth={1.7} aria-hidden="true" />
          <span>Open</span>
        </button>
        <button type="button" className="fc-action" onClick={startRename}>
          <Pencil size={14} strokeWidth={1.7} aria-hidden="true" />
          <span>Rename</span>
        </button>
        {others.length > 0 && (
          <div className="fc-merge" ref={menuRef}>
            <button
              type="button"
              className="fc-action"
              aria-expanded={mergeOpen}
              aria-haspopup="menu"
              onClick={() => setMergeOpen((v) => !v)}
            >
              <Merge size={14} strokeWidth={1.7} aria-hidden="true" />
              <span>Merge</span>
            </button>
            {mergeOpen && (
              <div className="fc-merge__menu scroll-slim" role="menu" aria-label={`Merge ${folder.title} into`}>
                <p className="fc-merge__label">Merge into…</p>
                {others.map((target) => {
                  const TargetIcon = folderIcon(target, photos);
                  return (
                    <button key={target.id} type="button" role="menuitem" className="fc-merge__item" onClick={() => doMerge(target.id)}>
                      <TargetIcon size={14} strokeWidth={1.6} aria-hidden="true" />
                      <span className="fc-merge__name">{target.title}</span>
                      <span className="mono fc-merge__count">{formatCount(target.photoIds.length)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        <button type="button" className="fc-action fc-action--danger" onClick={doRemove} aria-label={`Remove folder ${folder.title}`}>
          <Trash2 size={14} strokeWidth={1.7} aria-hidden="true" />
          <span>Remove</span>
        </button>
      </footer>
    </article>
  );
}
