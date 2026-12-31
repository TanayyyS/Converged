import { useState } from 'react';
import { FolderOpen, Plus, SlidersHorizontal, Images } from 'lucide-react';
import { openPhotoPicker } from '@/features/import/picker';
import { startSorting, removeFromSelection } from '@/features/sorting/sessionController';
import { Modal } from '../ui/Modal';
import { useSession } from '@/store/session';
import { formatBytes, pluralize } from '@/utilities/format';
import type { SortMode, Preferences } from '@/types/photo';

const modes: Record<SortMode, string> = {
  smart: 'Smart organisation',
  category: 'By subject',
  date: 'By capture date',
  'date-category': 'Date and subject',
  location: 'By location',
  custom: 'Single folder',
};
const options = {
  detectExactDuplicates: 'Set aside exact duplicates',
  findSimilar: 'Find similar photos',
  screenshotsSeparate: 'Separate screenshots',
  reviewUncertain: 'Send uncertain matches to Needs Review',
  groupByDate: 'Nest capture days inside subjects',
  useLocation: 'Group by place when location is available',
};
function Settings({ onClose }: { onClose: () => void }) {
  const s = useSession();
  const [prefs, update] = useState<Preferences>(s.prefs);
  const [animate, setAnimate] = useState(s.animate),
    [lite, setLite] = useState(s.lightweight);
  const gps = Object.values(s.photos).some((p) => p.gps);
  const dates = Object.values(s.photos).some((p) => p.dateSource === 'exif');
  const mode = prefs.mode;
  return (
    <Modal
      size="drawer"
      title="Customise organisation"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button
            className="primary"
            onClick={() => {
              s.setPrefs({ ...prefs, flatDates: prefs.mode === 'date' });
              s.setAnimate(animate);
              s.setLightweight(lite);
              onClose();
            }}
          >
            Apply settings
          </button>
        </>
      }
    >
      <label className="stack">
        Organise photos
        <select value={mode} onChange={(e) => update({ ...prefs, mode: e.target.value as SortMode })}>
          {Object.entries(modes).map(([id, label]) => (
            <option key={id} value={id} disabled={id === 'location' && !gps}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {!gps && <p className="sub">Location grouping is unavailable because these photos have no location data.</p>}
      {mode.startsWith('date') && (
        <p className="sub">
          {dates
            ? 'Missing capture dates go into Undated.'
            : 'No capture dates found. These photos will go into Undated.'}{' '}
          {mode === 'date-category' ? 'Each day contains subject folders.' : ''}
        </p>
      )}
      {mode === 'custom' && (
        <label className="stack">
          Folder name
          <input
            maxLength={60}
            placeholder={s.collectionName}
            value={prefs.customName}
            onChange={(e) => update({ ...prefs, customName: e.target.value })}
          />
        </label>
      )}
      {(Object.keys(options) as (keyof typeof options)[]).map((k) => {
        if ((k === 'groupByDate' || k === 'useLocation') && mode !== 'smart') return null;
        if ((mode === 'custom' || mode === 'date') && (k === 'screenshotsSeparate' || k === 'reviewUncertain'))
          return null;
        return (
          <label className="choice" key={k}>
            {options[k]}
            <input
              type="checkbox"
              disabled={(k === 'useLocation' && !gps) || (k === 'groupByDate' && !dates)}
              checked={prefs[k]}
              onChange={() => update({ ...prefs, [k]: !prefs[k] })}
            />
          </label>
        );
      })}
      {!dates && mode === 'smart' && <small>Day folders need capture dates, which are missing here.</small>}
      <label className="choice">
        {s.reducedMotion ? 'Reduced motion is on' : 'Animate sorting'}
        <input
          type="checkbox"
          disabled={s.reducedMotion}
          checked={animate && !s.reducedMotion}
          onChange={() => setAnimate(!animate)}
        />
      </label>
      {animate && !s.reducedMotion && (
        <label className="choice">
          Lightweight animation
          <input type="checkbox" checked={lite} onChange={() => setLite(!lite)} />
        </label>
      )}
      <details>
        <summary>About the recognition model</summary>
        <p className="sub">
          Converged loads a local CLIP vision model when you organise photos. If the model is unavailable, it uses
          simpler image cues. Check the results before saving.
        </p>
      </details>
    </Modal>
  );
}
export function PrepareView() {
  const { photoOrder, photos, prefs, error, demoLoaded } = useSession();
  const [editing, edit] = useState(false);
  const [removed, exclude] = useState<string[]>([]);
  const close = () => {
    edit(false);
    exclude([]);
  };
  const [settings, setSettings] = useState(false);
  const ready = photoOrder.map((id) => photos[id]).filter((p) => p.thumbUrl);
  const count = pluralize(ready.length, 'photo');
  return (
    <section className="prepare">
      <h1>{ready.length ? count + ' selected' : 'Choose photos to organise'}</h1>
      <p>
        {formatBytes(ready.reduce((sum, p) => sum + p.size, 0))}
        {ready.length !== photoOrder.length && ' · ' + (photoOrder.length - ready.length) + ' skipped'}
      </p>
      <div className="preview-field" data-field />
      {error && <p role="alert">{error} Try JPEG, PNG, WebP or AVIF files.</p>}
      {ready.length > 0 && (
        <>
          <div className="film">
            {ready.slice(0, 8).map((p) => (
              <img src={p.thumbUrl} alt={p.name} key={p.id} />
            ))}
            {ready.length > 8 && <small>+{ready.length - 8}</small>}
          </div>
          <button className="text edit-selection" onClick={() => edit(true)}>
            <Images />
            Review selection
          </button>
          <div className="method">
            <div>
              <h3>{modes[prefs.mode]}</h3>
              {prefs.mode === 'smart' &&
                prefs.detectExactDuplicates &&
                prefs.findSimilar &&
                prefs.reviewUncertain &&
                prefs.screenshotsSeparate &&
                !prefs.groupByDate &&
                !prefs.useLocation && <small>Recommended</small>}
              <p>
                {prefs.mode === 'smart'
                  ? 'Groups photos by subject' + (prefs.detectExactDuplicates ? ' and finds exact duplicates.' : '.')
                  : 'Review suggested folders before downloading.'}
              </p>
            </div>
            <button className="text" onClick={() => setSettings(true)}>
              <SlidersHorizontal />
              Customise
            </button>
          </div>
          <button className="primary begin" onClick={() => void startSorting()}>
            Organise {count}
          </button>
        </>
      )}
      <div className="row">
        <button className="text" onClick={() => openPhotoPicker()}>
          <Plus />
          {demoLoaded ? 'Use my photos' : 'Add photos'}
        </button>
        <button className="text" onClick={() => openPhotoPicker({ directory: true })}>
          <FolderOpen />
          Choose folder
        </button>
      </div>
      {editing && (
        <Modal
          title="Review selection"
          onClose={close}
          footer={
            <>
              <button onClick={close}>Cancel</button>
              <button
                className="primary"
                disabled={!removed.length}
                onClick={() => {
                  removeFromSelection(removed);
                  close();
                }}
              >
                Remove {pluralize(removed.length, 'photo')}
              </button>
            </>
          }
        >
          <p>Choose photos to remove from this selection. Originals stay untouched.</p>
          <div className="selection-list">
            {ready.map((p) => (
              <label key={p.id}>
                <img src={p.thumbUrl} alt="" loading="lazy" />
                {p.name}
                <input
                  type="checkbox"
                  aria-label={'Remove ' + p.name}
                  checked={removed.includes(p.id)}
                  onChange={(e) => exclude(e.target.checked ? [...removed, p.id] : removed.filter((id) => id !== p.id))}
                />
              </label>
            ))}
          </div>
        </Modal>
      )}
      {settings && <Settings onClose={() => setSettings(false)} />}
    </section>
  );
}
