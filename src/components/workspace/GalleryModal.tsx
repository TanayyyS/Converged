import { useState, useEffect } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useSession } from '@/store/session';
import { createFolder, movePhotos } from '@/features/sorting/edits';
import { categoryTitle } from '@/features/classification/classify';
import { formatBytes, pluralize, formatDate } from '@/utilities/format';
import type { PhotoMeta, Folder } from '@/types/photo';

function Original({ photo }: { photo: PhotoMeta }) {
  const [src, set] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(photo.file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [photo.file]);
  return <img className="original" src={src || photo.thumbUrl} alt={photo.name} />;
}
type Props = { folder: Folder; cover: boolean; onClose: () => void };
export function GalleryModal({ folder, cover, onClose }: Props) {
  const { folders, setFolders, photos } = useSession();
  const [selected, set] = useState<string[]>([]);
  const [target, pick] = useState(''),
    [name, change] = useState(''),
    [query, search] = useState(''),
    [subject, filter] = useState('');
  const [index, preview] = useState(-1),
    [page, show] = useState(0);
  const subjects = new Set(folder.photoIds.map((id) => photos[id].category).filter(Boolean));
  const ids = folder.photoIds.filter(
    (id) =>
      (!subject || photos[id].category === subject) && photos[id].name.toLowerCase().includes(query.toLowerCase()),
  );
  const photo = photos[ids[index]];
  const toggle = (id: string) => set(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const next = (n: number) => preview((index + n + ids.length) % ids.length);
  useEffect(() => {
    if (!photo) return;
    const navigate = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') preview((i) => (i + 1) % ids.length);
      if (e.key === 'ArrowLeft') preview((i) => (i + ids.length - 1) % ids.length);
    };
    window.addEventListener('keydown', navigate);
    return () => window.removeEventListener('keydown', navigate);
  }, [photo, ids.length]);
  const review = folder.id.endsWith('needs-review');
  const system = folder.kind === 'duplicates';
  const close = () => {
    if (photo) preview(-1);
    else onClose();
  };
  const move = () => {
    const fresh = target === 'new' ? createFolder(folders, name) : null;
    setFolders(movePhotos(fresh?.folders ?? folders, selected, fresh?.folderId ?? target));
    set([]);
    pick('');
    change('');
    show(0);
    if (selected.length === folder.photoIds.length) onClose();
  };
  const size = 48;
  return (
    <Modal
      size={ids.length > 3 || photo ? 'xl' : 'lg'}
      title={cover ? 'Choose a cover' : photo ? photo.name : folder.title}
      eyebrow={photo ? index + 1 + ' of ' + ids.length : pluralize(folder.photoIds.length, 'photo')}
      onClose={close}
      footer={
        photo ? (
          <div className="row between stretch">
            <button onClick={close}>
              <ArrowLeft />
              Back
            </button>
            <small>
              {photo.width} × {photo.height} · {formatBytes(photo.size)}
              {photo.dateSource === 'exif' && photo.dateTaken ? ' · ' + formatDate(photo.dateTaken, true) : ''}
            </small>
            {!system && (
              <button onClick={() => toggle(photo.id)}>{selected.includes(photo.id) ? 'Deselect' : 'Select'}</button>
            )}
          </div>
        ) : selected.length ? (
          <div className="move row">
            <button className="text" onClick={() => set([])}>
              Clear ({selected.length})
            </button>
            <select aria-label="Destination" value={target} onChange={(e) => pick(e.target.value)}>
              <option value="">Move to…</option>
              {folders
                .filter((f) => f.id !== folder.id && f.kind !== 'duplicates')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              <option value="new">New folder…</option>
            </select>
            {target === 'new' && (
              <input
                maxLength={60}
                placeholder="New folder name"
                aria-label="New folder name"
                value={name}
                onChange={(e) => change(e.target.value)}
              />
            )}
            <button className="primary" disabled={!target || (target === 'new' && !name.trim())} onClick={move}>
              Move selected
            </button>
          </div>
        ) : (
          <button onClick={onClose}>
            <ArrowLeft />
            Back to folders
          </button>
        )
      }
    >
      {photo ? (
        <div className="viewer">
          <button className="icon" aria-label="Previous photo" onClick={() => next(-1)}>
            <ChevronLeft />
          </button>
          <Original key={photo.id} photo={photo} />
          <button className="icon" aria-label="Next photo" onClick={() => next(1)}>
            <ChevronRight />
          </button>
        </div>
      ) : (
        <>
          {review && (
            <p>
              These matches are uncertain. Select photos, then move them to an existing or new folder. You can also
              leave them here for later.
            </p>
          )}
          <div className="gallery-tools row">
            <input
              type="search"
              aria-label="Find photos"
              placeholder="Find photos"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                show(0);
              }}
            />
            {subjects.size > 1 && (
              <select
                aria-label="Subject"
                value={subject}
                onChange={(e) => {
                  filter(e.target.value);
                  show(0);
                }}
              >
                <option value="">All subjects</option>
                {[...subjects].map(
                  (id) =>
                    id && (
                      <option value={id} key={id}>
                        {categoryTitle(id)}
                      </option>
                    ),
                )}
              </select>
            )}
            {!system && !cover && (
              <button className="text" disabled={!ids.length} onClick={() => set(ids)}>
                Select all
              </button>
            )}
          </div>
          {!ids.length && (
            <p>{folder.photoIds.length ? 'No photos match.' : 'Open another folder to move photos here.'}</p>
          )}
          <div className="gallery">
            {ids.slice(page * size, (page + 1) * size).map((id, i) => {
              const p = photos[id];
              return (
                <div className="tile" key={id}>
                  <button
                    className="photo"
                    aria-label={(cover ? 'Use cover ' : 'Preview ') + p.name}
                    onClick={() => {
                      if (cover) {
                        setFolders(folders.map((f) => (f.id === folder.id ? { ...f, coverId: id } : f)));
                        onClose();
                      } else preview(page * size + i);
                    }}
                  >
                    <img loading="lazy" src={p.thumbUrl} alt="" />
                  </button>
                  {!cover && !system && (
                    <button
                      className="check"
                      aria-pressed={selected.includes(id)}
                      aria-label={'Select ' + p.name}
                      onClick={() => toggle(id)}
                    >
                      <Check />
                    </button>
                  )}
                  <small title={p.name}>{p.name}</small>
                  {review && p.category && <small>Possible match · {categoryTitle(p.category)}</small>}
                </div>
              );
            })}
          </div>
          {ids.length > size && (
            <div className="row between">
              <button disabled={!page} onClick={() => show(page - 1)}>
                Previous
              </button>
              {page + 1} / {Math.ceil(ids.length / size)}
              <button disabled={(page + 1) * size >= ids.length} onClick={() => show(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
