import { useMemo, useState } from 'react';
import { Check, FolderPlus, MoveRight, Search } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { categoryTitle } from '@/features/classification/classify';
import { createFolder, movePhotos } from '@/features/sorting/edits';
import { useSession } from '@/store/session';
import type { CategoryId, PhotoMeta } from '@/types/photo';
import { formatBytes, formatCount, pluralize } from '@/utilities/format';

type Props = {
  folderId: string | null;
  onClose: () => void;
};

export function GalleryModal({ folderId, onClose }: Props) {
  if (!folderId) return null;
  return <GalleryInner key={folderId} folderId={folderId} onClose={onClose} />;
}

function GalleryInner({ folderId, onClose }: { folderId: string; onClose: () => void }) {
  const folders = useSession((s) => s.folders);
  const photos = useSession((s) => s.photos);
  const similarGroups = useSession((s) => s.similarGroups);
  const setFolders = useSession((s) => s.setFolders);
  const pushToast = useSession((s) => s.pushToast);

  const folder = folders.find((f) => f.id === folderId);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | CategoryId>('all');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [targetId, setTargetId] = useState<string>(() => folders.find((f) => f.id !== folderId)?.id ?? '');
  const [newName, setNewName] = useState('');

  const excluded = useMemo(() => {
    const set = new Set<string>();
    for (const g of similarGroups) for (const id of g.excludedIds) set.add(id);
    return set;
  }, [similarGroups]);

  const members = useMemo(
    () => (folder ? folder.photoIds.map((id) => photos[id]).filter((p): p is PhotoMeta => Boolean(p)) : []),
    [folder, photos],
  );

  const categoriesPresent = useMemo(() => {
    const set = new Set<CategoryId>();
    for (const p of members) if (p.category) set.add(p.category);
    return [...set];
  }, [members]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.category ? categoryTitle(p.category).toLowerCase().includes(q) : false)
      );
    });
  }, [members, query, category]);

  if (!folder) return null;

  const otherFolders = folders.filter((f) => f.id !== folder.id);
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectAllShown = () => setSelected(new Set(shown.map((p) => p.id)));
  const clearSelection = () => setSelected(new Set());

  const doMove = () => {
    if (selected.size === 0 || !targetId) return;
    const target = folders.find((f) => f.id === targetId);
    if (!target) return;
    setFolders(movePhotos(folders, [...selected], targetId));
    pushToast({
      tone: 'success',
      title: 'Photos moved',
      detail: `${pluralize(selected.size, 'photo')} moved to “${target.title}”. Undo is available.`,
    });
    setSelected(new Set());
  };

  const createAndMaybeMove = () => {
    const name = newName.trim();
    if (!name) return;
    const created = createFolder(folders, name);
    const next = selected.size > 0 ? movePhotos(created.folders, [...selected], created.folderId) : created.folders;
    setFolders(next);
    pushToast({
      tone: 'success',
      title: 'Folder created',
      detail:
        selected.size > 0
          ? `“${name}” created with ${pluralize(selected.size, 'photo')}. Undo is available.`
          : `“${name}” is ready — move photos into it whenever you like.`,
    });
    setNewName('');
    setSelected(new Set());
    setTargetId(created.folderId);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={folder.title}
      eyebrow={`${pluralize(members.length, 'photo')} · ${formatBytes(members.reduce((n, p) => n + p.size, 0))}`}
      size="xl"
      footer={
        <div className="gallery__footer">
          <div className="gallery__selection">
            <p className="mono">
              {selected.size > 0 ? `${formatCount(selected.size)} selected` : 'Tap photos to select'}
            </p>
            <button type="button" className="btn btn-quiet btn-sm" onClick={selectAllShown} disabled={shown.length === 0}>
              Select all shown
            </button>
            {selected.size > 0 && (
              <button type="button" className="btn btn-quiet btn-sm" onClick={clearSelection}>
                Clear
              </button>
            )}
          </div>
          <div className="gallery__move">
            {otherFolders.length > 0 && (
              <>
                <label className="gallery__target">
                  <span className="sr-only">Move selected photos to folder</span>
                  <select className="select" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                    {otherFolders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.title} ({f.photoIds.length})
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={doMove} disabled={selected.size === 0 || !targetId}>
                  <MoveRight size={15} strokeWidth={1.8} aria-hidden="true" />
                  Move
                </button>
              </>
            )}
          </div>
        </div>
      }
    >
      <div className="gallery">
        <div className="gallery__toolbar">
          <label className="search">
            <Search size={15} strokeWidth={1.7} aria-hidden="true" />
            <span className="sr-only">Search photos in this folder</span>
            <input
              type="search"
              className="search__input"
              placeholder="Search names or subjects…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="gallery__filter">
            <span className="sr-only">Filter by subject</span>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value as 'all' | CategoryId)}>
              <option value="all">All subjects</option>
              {categoriesPresent.map((id) => (
                <option key={id} value={id}>
                  {categoryTitle(id)}
                </option>
              ))}
            </select>
          </label>
          <p className="gallery__count mono" aria-live="polite">
            {formatCount(shown.length)} shown
          </p>
        </div>

        {shown.length === 0 ? (
          <p className="gallery__empty">
            {members.length === 0
              ? 'This folder is empty. Use the picker below to create a folder, or move photos here from another gallery.'
              : 'No photos match that search.'}
          </p>
        ) : (
          <ul className="gallery__grid">
            {shown.map((p) => {
              const isSelected = selected.has(p.id);
              const isExcluded = excluded.has(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    className={`gallery__tile${isSelected ? ' is-selected' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => toggle(p.id)}
                  >
                    <span className="gallery__thumb">
                      {p.thumbUrl ? <img src={p.thumbUrl} alt="" loading="lazy" decoding="async" /> : <span className="gallery__thumb-fallback" />}
                      <span className="gallery__check" aria-hidden="true">
                        {isSelected && <Check size={13} strokeWidth={2.4} />}
                      </span>
                    </span>
                    <span className="gallery__meta">
                      <span className="gallery__name" title={p.name}>
                        {p.name}
                      </span>
                      <span className="gallery__sub">
                        {p.category ? categoryTitle(p.category) : 'Unlabelled'} · {formatBytes(p.size)}
                      </span>
                      {(p.isDuplicateCopy || isExcluded || p.category === 'needs-review') && (
                        <span className="gallery__badges">
                          {p.isDuplicateCopy && <span className="tag tag--muted">Duplicate copy</span>}
                          {isExcluded && <span className="tag tag--muted">Excluded</span>}
                          {p.category === 'needs-review' && <span className="tag tag--gold">Check label</span>}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="gallery__create panel">
          <div className="gallery__create-copy">
            <p className="label">New folder from this view</p>
            <p>
              {selected.size > 0
                ? `Create a folder and move the ${pluralize(selected.size, 'selected photo')} into it in one step.`
                : 'Create an empty folder, then move photos into it from any gallery.'}
            </p>
          </div>
          <div className="gallery__create-row">
            <label className="field field--inline">
              <span className="sr-only">New folder name</span>
              <input
                className="input"
                value={newName}
                onChange={(e) => setNewName(e.target.value.slice(0, 60))}
                placeholder="Folder name"
                maxLength={60}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    createAndMaybeMove();
                  }
                }}
              />
            </label>
            <button type="button" className="btn btn-ghost btn-sm" onClick={createAndMaybeMove} disabled={!newName.trim()}>
              <FolderPlus size={15} strokeWidth={1.7} aria-hidden="true" />
              Create
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
