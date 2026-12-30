import { useState } from 'react';
import { Ellipsis, FolderOpen, Folder, Image, PenLine, Merge, FolderMinus, FolderInput } from 'lucide-react';
import { mergeFolders, removeFolder, renameFolder } from '@/features/sorting/edits';
import type { Folder as Album } from '@/types/photo';
import { useSession } from '@/store/session';
import { pluralize } from '@/utilities/format';
import { Modal } from '../ui/Modal';

type Props = { folder: Album; open: (cover?: boolean) => void };
export function FolderCard({ folder, open }: Props) {
  const { photos, folders, setFolders } = useSession();
  const [action, choose] = useState(''),
    [draft, rename] = useState(''),
    [target, select] = useState('');
  const { title, photoIds, coverId } = folder;
  const ids = coverId && photoIds.includes(coverId) ? [coverId, ...photoIds.filter((id) => id !== coverId)] : photoIds;
  const close = () => {
    choose('');
    select('');
  };
  const apply = () => {
    if (action === 'Rename') setFolders(renameFolder(folders, folder.id, draft));
    if (action === 'Merge') setFolders(mergeFolders(folders, folder.id, target));
    if (action === 'Remove folder') setFolders(removeFolder(folders, folder.id));
    close();
  };
  const choices = action ? folders.filter((f) => f.id !== folder.id && f.kind !== 'duplicates') : [];
  const system = folder.kind === 'duplicates';
  return (
    <article className="folder-card" data-result={folder.id}>
      <button className="folder-open" aria-label={'Open ' + title} onClick={() => open()}>
        <span className={'mosaic n' + Math.min(4, ids.length)}>
          {ids.slice(0, 4).map((id) => {
            const p = photos[id],
              portrait = (p.width ?? 1) < (p.height ?? 1);
            return <img key={id} src={p.thumbUrl} alt="" loading="lazy" className={portrait ? 'portrait' : ''} />;
          })}
          {!ids.length && <FolderOpen />}
          {ids.length > 4 && <span>+{ids.length - 4}</span>}
        </span>
        <span className="caption">
          <Folder />
          <span>
            {title}
            <small>
              {pluralize(ids.length, 'photo')}
              {system ? ' · Exact copies' : ''}
            </small>
          </span>
        </span>
      </button>
      <button
        className="icon more"
        aria-label={'Options for ' + title}
        onClick={() => {
          choose('options');
          rename(title);
        }}
      >
        <Ellipsis />
      </button>
      {action === 'options' && (
        <Modal size="md" title={title} onClose={close}>
          <div className="command">
            <button onClick={() => choose('Rename')}>
              <PenLine />
              Rename
            </button>
            {!system && (
              <>
                <button onClick={() => choose('Merge')} disabled={!choices.length}>
                  <Merge />
                  Merge
                </button>
                <button
                  onClick={() => {
                    close();
                    open();
                  }}
                  disabled={!ids.length}
                >
                  <FolderInput />
                  Move photos
                </button>
              </>
            )}
            <button
              disabled={ids.length < 2}
              onClick={() => {
                close();
                open(true);
              }}
            >
              <Image />
              Change cover
            </button>
            {!system && (
              <button className="danger" onClick={() => choose('Remove folder')}>
                <FolderMinus />
                Remove folder
              </button>
            )}
            {system && <p>Use duplicate review to choose which copies to keep.</p>}
          </div>
        </Modal>
      )}
      {action && action !== 'options' && (
        <Modal
          size="md"
          title={action}
          onClose={close}
          footer={
            <>
              <button onClick={close}>Cancel</button>
              <button
                className="primary"
                onClick={apply}
                disabled={action === 'Rename' ? !draft.trim() : action === 'Merge' && !target}
              >
                {action === 'Rename' ? 'Save name' : action}
              </button>
            </>
          }
        >
          {action === 'Rename' ? (
            <label className="stack">
              Folder name
              <input
                value={draft}
                maxLength={60}
                onChange={(e) => rename(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draft.trim()) apply();
                }}
              />
            </label>
          ) : action === 'Merge' ? (
            <label className="stack">
              Merge “{title}” into
              <select value={target} onChange={(e) => select(e.target.value)}>
                <option value="">Choose a folder</option>
                {choices.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>
              Remove “{title}” from the collection? {ids.length > 0 ? 'Its photos will move to Unsorted. ' : ''}Original
              files stay on disk.
            </p>
          )}
        </Modal>
      )}
    </article>
  );
}
