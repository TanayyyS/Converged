import { useState } from 'react';
import { useSession } from '@/store/session';
import { formatBytes, formatDate } from '@/utilities/format';
import { Modal } from '../ui/Modal';

export function Review({ exact, onClose }: { exact: boolean; onClose: () => void }) {
  const { photos, duplicates, similarGroups, setDuplicateKeeper, setExcludedFromGroup, prefs, setPrefs } = useSession();
  const [index, go] = useState(0);
  const groups = exact ? duplicates : similarGroups;
  const group = groups[index];
  const original = 'keepId' in group ? group.keepId : group.suggestedKeepId;
  const excluded = 'excludedIds' in group ? group.excludedIds : [];
  return (
    <Modal
      title={exact ? 'Exact duplicates' : 'Similar photos'}
      eyebrow={'Set ' + (index + 1) + ' of ' + groups.length}
      onClose={onClose}
      footer={
        <>
          <button onClick={() => go(index - 1)} disabled={!index}>
            Previous
          </button>
          <button className="primary" onClick={() => (index === groups.length - 1 ? onClose() : go(index + 1))}>
            {index === groups.length - 1 ? 'Done' : 'Next set'}
          </button>
        </>
      }
    >
      <p>
        {exact
          ? 'These files are identical. Choose the copy to keep in its folder.'
          : 'Compare these shots before excluding any from your download. The suggested photo is an estimate.'}{' '}
        Originals stay on disk.
      </p>
      <div className="compare">
        {group.photoIds.map((id) => {
          const p = photos[id];
          return (
            <div key={id}>
              <img loading="lazy" src={p.thumbUrl} alt={p.name} />
              <strong>{p.name}</strong>
              <small>
                {p.width} × {p.height} · {formatBytes(p.size)}
                {p.dateSource === 'exif' && p.dateTaken ? ' · ' + formatDate(p.dateTaken, true) : ''}
              </small>
              {exact ? (
                <button
                  aria-pressed={original === id}
                  onClick={() => {
                    if (id !== original) setDuplicateKeeper(group.id, id);
                  }}
                >
                  {original === id ? 'Selected copy' : 'Keep this photo'}
                </button>
              ) : (
                <>
                  <small>{id === original ? 'Suggested pick' : 'Alternative'}</small>
                  <button
                    aria-pressed={!excluded.includes(id)}
                    onClick={() =>
                      setExcludedFromGroup(
                        group.id,
                        excluded.includes(id) ? excluded.filter((x) => x !== id) : [...excluded, id],
                      )
                    }
                  >
                    {excluded.includes(id) ? 'Include again' : 'Exclude from export'}
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {exact ? (
        <label className="choice">
          Include all duplicate copies in the download
          <input
            type="checkbox"
            checked={!prefs.excludeDuplicates}
            onChange={() => setPrefs({ excludeDuplicates: !prefs.excludeDuplicates })}
          />
        </label>
      ) : (
        <div className="row">
          <button onClick={() => setExcludedFromGroup(group.id, [])}>Keep all</button>
          <button
            onClick={() =>
              setExcludedFromGroup(
                group.id,
                group.photoIds.filter((id) => id !== original),
              )
            }
          >
            Keep suggested only
          </button>
        </div>
      )}
    </Modal>
  );
}
