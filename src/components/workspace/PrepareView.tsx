import { useMemo } from 'react';
import {
  BrainCircuit,
  CalendarDays,
  CalendarRange,
  Check,
  FolderPlus,
  ImagePlus,
  Layers,
  MapPin,
  ShieldCheck,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';
import { MODEL_FACTS } from '@/config/features';
import { buildDuplicateGroups } from '@/features/duplicates/similarity';
import { openPhotoPicker } from '@/features/import/picker';
import { buildFolders } from '@/features/sorting/folders';
import { cancelImport, startSorting } from '@/features/sorting/sessionController';
import { computeWorkspaceHole, holeClearance } from '@/graphics/layout';
import { useViewport } from '@/hooks/useViewport';
import { useSession } from '@/store/session';
import type { Folder, PhotoMeta, Preferences, SortMode } from '@/types/photo';
import { formatBytes, pluralize } from '@/utilities/format';

type ModeDef = {
  id: SortMode;
  title: string;
  icon: LucideIcon;
  blurb: string;
};

const MODES: ModeDef[] = [
  {
    id: 'smart',
    title: 'Smart mix',
    icon: Sparkles,
    blurb: 'Folders by what is in each photo — Food & Drinks, Streets & Cities, Animals & Pets…',
  },
  {
    id: 'category',
    title: 'By subject',
    icon: Layers,
    blurb: 'One folder per scene type, nothing else mixed in.',
  },
  {
    id: 'date',
    title: 'By capture day',
    icon: CalendarDays,
    blurb: 'One folder per EXIF day, oldest first. Photos without a date go to Undated.',
  },
  {
    id: 'date-category',
    title: 'Day + subject',
    icon: CalendarRange,
    blurb: 'Day folders that also remember each photo’s subject as a nested export subfolder.',
  },
  {
    id: 'location',
    title: 'By place',
    icon: MapPin,
    blurb: 'Groups photos by GPS coordinates in their EXIF. No GPS means No location.',
  },
  {
    id: 'custom',
    title: 'One folder',
    icon: FolderPlus,
    blurb: 'Put the whole collection into a single folder of your own.',
  },
];

type ToggleKey = 'detectExactDuplicates' | 'findSimilar' | 'screenshotsSeparate' | 'reviewUncertain' | 'groupByDate' | 'useLocation';

type ToggleDef = {
  key: ToggleKey;
  title: string;
  blurb: string;
  show: (mode: SortMode) => boolean;
};

const TOGGLES: ToggleDef[] = [
  {
    key: 'detectExactDuplicates',
    title: 'Catch exact duplicates',
    blurb: 'SHA-256 byte matches move to Duplicates and stay out of exports by default.',
    show: () => true,
  },
  {
    key: 'findSimilar',
    title: 'Flag similar shots',
    blurb: 'Bursts and edited copies are grouped for a quick keep-or-exclude review.',
    show: () => true,
  },
  {
    key: 'screenshotsSeparate',
    title: 'Keep screenshots apart',
    blurb: 'Flat, crisp captures are filed under Screenshots instead of a scene folder.',
    show: () => true,
  },
  {
    key: 'reviewUncertain',
    title: 'Route unsure picks to review',
    blurb: 'Low-confidence scene labels land in Needs Review rather than being guessed.',
    show: () => true,
  },
  {
    key: 'groupByDate',
    title: 'Nest capture days inside subjects',
    blurb: 'Adds a “Day 01 · 12 Mar” subfolder label to each photo in its subject folder.',
    show: (mode) => mode === 'smart',
  },
  {
    key: 'useLocation',
    title: 'Prefer places when GPS exists',
    blurb: 'GPS-tagged photos are filed by place; everything else falls back to subject.',
    show: (mode) => mode === 'smart',
  },
];

export function PrepareView() {
  const photos = useSession((s) => s.photos);
  const photoOrder = useSession((s) => s.photoOrder);
  const prefs = useSession((s) => s.prefs);
  const setPrefs = useSession((s) => s.setPrefs);
  const importFilesLen = photoOrder.length;
  const importing = useSession((s) => s.importing);
  const progress = useSession((s) => s.progress);
  const error = useSession((s) => s.error);
  const modelState = useSession((s) => s.modelState);
  const modelProgress = useSession((s) => s.modelProgress);
  const modelError = useSession((s) => s.modelError);
  const collectionName = useSession((s) => s.collectionName);
  const phase = useSession((s) => s.phase);
  const vp = useViewport();

  const layout = computeWorkspaceHole(vp.width, vp.height, 'prepare');
  const topH = vp.width < 1024 ? 58 : 68;
  const gap = vp.width < 1024 ? 14 : 24;
  const clearance = holeClearance(layout, topH, gap);

  const ordered = useMemo(
    () => photoOrder.map((id) => photos[id]).filter((p): p is PhotoMeta => Boolean(p)),
    [photoOrder, photos],
  );
  const ready = useMemo(() => ordered.filter((p) => p.status === 'ready' || p.status === 'analysed'), [ordered]);
  const failed = ordered.filter((p) => p.status === 'failed');
  const analysed = useMemo(() => ordered.filter((p) => p.status === 'analysed' && p.category), [ordered]);
  const readyBytes = ready.reduce((n, p) => n + p.size, 0);

  const duplicatePreview = useMemo(
    () => (prefs.detectExactDuplicates ? buildDuplicateGroups(ready) : []),
    [ready, prefs.detectExactDuplicates],
  );
  const reclaimable = duplicatePreview.reduce((n, g) => n + g.reclaimableBytes, 0);

  const folderPreview = useMemo<Folder[] | null>(() => {
    if (analysed.length === 0) return null;
    try {
      return buildFolders({
        photos: analysed,
        prefs,
        duplicates: prefs.detectExactDuplicates ? buildDuplicateGroups(analysed) : [],
        collectionName,
      });
    } catch {
      return null;
    }
  }, [analysed, prefs, collectionName]);

  const active = phase === 'importing' || importing;
  const visibleToggles = TOGGLES.filter((t) => t.show(prefs.mode));
  const customTitle = prefs.customName.trim() || collectionName.trim() || 'My collection';
  const previewLabel =
    prefs.mode === 'custom'
      ? customTitle
      : folderPreview
        ? `${pluralize(folderPreview.length, 'folder')}${folderPreview.some((f) => f.title === 'Needs Review') ? ' · incl. Needs Review' : ''}`
        : '';

  return (
    <section className="prepare" aria-labelledby="prepare-title">
      <div className="prepare__backdrop" aria-hidden="true" />
      {/* Keeps the controls clear of the fixed black hole drawn above this spacer. */}
      <div className="ws-hole-spacer" style={{ height: clearance }} aria-hidden="true">
        <div className="prepare__orbit-note">
          <span className="mono">{String(importFilesLen).padStart(2, '0')} PHOTOS IN THIS COLLECTION</span>
        </div>
      </div>

      <div className="container prepare__inner">
        <header className="prepare__head">
          <p className="eyebrow">Workspace · Before we begin</p>
          <h1 id="prepare-title" className="prepare__title">
            Shape how your collection <em className="serif">falls into place</em>.
          </h1>
          <p className="lede prepare__lede">
            Choose the kind of order you want. Nothing is decided yet — preferences only steer how the
            results are grouped. Every photo is read, fingerprinted and classified right here in this tab.
          </p>
        </header>

        {error && (
          <div className="inline-alert inline-alert--error" role="alert">
            <span className="inline-alert__icon" aria-hidden="true">
              <X size={15} strokeWidth={1.8} />
            </span>
            <div>
              <p className="inline-alert__title">Something interrupted the last run</p>
              <p className="inline-alert__text">{error}</p>
            </div>
          </div>
        )}

        {ordered.length === 0 && (
          <div className="inline-alert" role="status">
            <span className="inline-alert__icon" aria-hidden="true">
              <ImagePlus size={15} strokeWidth={1.8} />
            </span>
            <div>
              <p className="inline-alert__title">This collection is empty</p>
              <p className="inline-alert__text">Add photos to start. They are read locally and never uploaded.</p>
            </div>
          </div>
        )}

        <div className="prepare__grid">
          <section className="panel prepare__modes" aria-labelledby="prepare-modes-title">
            <div className="panel__head">
              <div>
                <p className="label">01 · Organising style</p>
                <h2 id="prepare-modes-title" className="panel__title">
                  Where should the photos go?
                </h2>
              </div>
            </div>
            <div className="modes" role="radiogroup" aria-labelledby="prepare-modes-title">
              {MODES.map((mode) => {
                const Icon = mode.icon;
                const checked = prefs.mode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    className={`mode-card${checked ? ' is-selected' : ''}`}
                    onClick={() => setPrefs({ mode: mode.id })}
                  >
                    <span className="mode-card__icon" aria-hidden="true">
                      <Icon size={18} strokeWidth={1.6} />
                    </span>
                    <span className="mode-card__copy">
                      <span className="mode-card__title">{mode.title}</span>
                      <span className="mode-card__blurb">{mode.blurb}</span>
                    </span>
                    <span className="mode-card__check" aria-hidden="true">
                      {checked && <Check size={13} strokeWidth={2.2} />}
                    </span>
                  </button>
                );
              })}
            </div>

            {prefs.mode === 'custom' && (
              <div className="field prepare__custom">
                <label className="field__label" htmlFor="custom-folder-name">
                  Folder name
                </label>
                <input
                  id="custom-folder-name"
                  className="input"
                  type="text"
                  value={prefs.customName}
                  onChange={(e) => setPrefs({ customName: e.target.value.slice(0, 60) })}
                  placeholder={collectionName || 'My collection'}
                  maxLength={60}
                  autoComplete="off"
                  spellCheck={false}
                />
                <p className="field__hint">
                  Photos go to <strong>{customTitle}</strong>. You can still rename, split or merge folders afterwards.
                </p>
              </div>
            )}

            {(prefs.mode === 'date' || prefs.mode === 'date-category') && (
              <p className="prepare__mode-note">
                <CalendarDays size={14} strokeWidth={1.6} aria-hidden="true" />
                Only capture timestamps read from EXIF are used as confirmed dates. Everything else is grouped under
                Undated.
              </p>
            )}
            {prefs.mode === 'date-category' && (
              <p className="prepare__mode-note">
                <CalendarRange size={14} strokeWidth={1.6} aria-hidden="true" />
                Inside each day, the subject (for example <em>Food &amp; Drinks</em>) becomes a nested folder only when
                you export.
              </p>
            )}
          </section>

          <div className="prepare__side">
            {prefs.mode !== 'custom' && (
              <section className="panel prepare__options" aria-labelledby="prepare-options-title">
                <div className="panel__head">
                  <div>
                    <p className="label">02 · Careful details</p>
                    <h2 id="prepare-options-title" className="panel__title">
                      How thorough should it be?
                    </h2>
                  </div>
                </div>
                <div className="switches">
                  {visibleToggles.map((t) => {
                    const on = prefs[t.key];
                    return (
                      <button
                        key={t.key}
                        type="button"
                        role="switch"
                        aria-checked={on}
                        className={`switch-row${on ? ' is-on' : ''}`}
                        onClick={() => setPrefs({ [t.key]: !on } as Partial<Preferences>)}
                      >
                        <span className="switch-row__copy">
                          <span className="switch-row__title">{t.title}</span>
                          <span className="switch-row__blurb">{t.blurb}</span>
                        </span>
                        <span className="switch" aria-hidden="true">
                          <span className="switch__thumb" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="panel prepare__summary" aria-labelledby="prepare-summary-title">
              <div className="panel__head">
                <div>
                  <p className="label">03 · Ready when you are</p>
                  <h2 id="prepare-summary-title" className="panel__title">
                    This collection
                  </h2>
                </div>
              </div>

              <dl className="summary-grid">
                <div>
                  <dt>Photos read</dt>
                  <dd>{pluralize(ready.length, 'photo')}</dd>
                </div>
                <div>
                  <dt>Size</dt>
                  <dd>{formatBytes(readyBytes)}</dd>
                </div>
                <div>
                  <dt>Exact copies</dt>
                  <dd>
                    {prefs.detectExactDuplicates
                      ? duplicatePreview.length > 0
                        ? `${pluralize(duplicatePreview.length, 'set')} · ${formatBytes(reclaimable)} reclaimable`
                        : 'None found'
                      : 'Not checked'}
                  </dd>
                </div>
                <div>
                  <dt>Planned layout</dt>
                  <dd>
                    {previewLabel ? previewLabel : prefs.mode === 'custom' ? customTitle : 'Chosen when you organise'}
                  </dd>
                </div>
                {failed.length > 0 && (
                  <div className="summary-grid__wide">
                    <dt>Skipped</dt>
                    <dd>
                      {pluralize(failed.length, 'file')} could not be read ({failed[0].name}
                      {failed.length > 1 ? ', …' : ''})
                    </dd>
                  </div>
                )}
              </dl>

              {active ? (
                <div className="prepare__progress" role="status" aria-live="polite">
                  <div className="prepare__progress-head">
                    <span className="mono">{importing ? 'READING PHOTOS' : 'WORKING'}</span>
                    <span className="mono">{Math.round((progress.ratio || 0) * 100)}%</span>
                  </div>
                  <div className="bar" aria-hidden="true">
                    <span className="bar__fill" style={{ width: `${Math.round((progress.ratio || 0) * 100)}%` }} />
                  </div>
                  <p className="prepare__progress-msg">{progress.message || 'Working on this device…'}</p>
                  {importing && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => cancelImport()}>
                      Cancel reading
                    </button>
                  )}
                </div>
              ) : (
                <div className="prepare__cta">
                  <button
                    type="button"
                    className="btn btn-primary prepare__go"
                    onClick={() => void startSorting()}
                    disabled={ready.length === 0 || active}
                  >
                    <Sparkles size={17} strokeWidth={1.7} aria-hidden="true" />
                    Organise {pluralize(ready.length, 'photo')}
                  </button>
                  <button type="button" className="btn btn-ghost prepare__add" onClick={() => openPhotoPicker()}>
                    <ImagePlus size={17} strokeWidth={1.7} aria-hidden="true" />
                    Add photos
                  </button>
                </div>
              )}

              <div className="prepare__model" aria-live="polite">
                <span className={`chip chip--${modelState === 'ready' ? 'ok' : modelState === 'unavailable' ? 'warn' : 'muted'}`}>
                  <BrainCircuit size={13} strokeWidth={1.7} aria-hidden="true" />
                  {modelState === 'ready'
                    ? 'CLIP model loaded'
                    : modelState === 'loading'
                      ? `Loading model ${Math.round(modelProgress * 100)}%`
                      : modelState === 'unavailable'
                        ? 'Model unavailable · heuristics only'
                        : 'On-device model idle'}
                </span>
                <p>
                  {modelState === 'unavailable'
                    ? `The ${MODEL_FACTS.name} encoder could not start here${modelError ? ` (${modelError})` : ''}. Colour, edge and layout heuristics take over and every result is labelled “heuristic fallback” — nothing is ever sent to a server.`
                    : `First run fetches the self-hosted ${MODEL_FACTS.name} vision encoder (~${Math.round(MODEL_FACTS.downloadBytes / 1e6)} MB) once; your browser caches it for next time. Photo bytes never leave this device.`}
                </p>
              </div>

              <p className="prepare__privacy">
                <ShieldCheck size={14} strokeWidth={1.7} aria-hidden="true" />
                Originals stay exactly where they are. Converged only reads them.
              </p>
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}
