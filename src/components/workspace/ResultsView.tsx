import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FolderPlus,
  ImagePlus,
  Layers,
  Redo2,
  Search,
  ShieldCheck,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { openPhotoPicker } from '@/features/import/picker';
import { createFolder } from '@/features/sorting/edits';
import { confirmedCapture } from '@/features/sorting/folders';
import { computeWorkspaceHole, holeClearance } from '@/graphics/layout';
import { useViewport } from '@/hooks/useViewport';
import { useSession } from '@/store/session';
import type { Folder, PhotoMeta } from '@/types/photo';
import { formatBytes, formatCount, formatDate, pluralize } from '@/utilities/format';
import { DuplicateReviewModal } from './DuplicateReviewModal';
import { ExportModal } from './ExportModal';
import { FolderCard } from './FolderCard';
import { GalleryModal } from './GalleryModal';
import { SimilarReviewModal } from './SimilarReviewModal';

type FilterId = 'all' | 'categories' | 'review' | 'dates' | 'places' | 'duplicates' | 'yours';

const FILTER_LABEL: Record<FilterId, string> = {
  all: 'All folders',
  categories: 'By subject',
  review: 'Needs review',
  dates: 'By date',
  places: 'By place',
  duplicates: 'Duplicates',
  yours: 'Yours',
};

function filterOf(folder: Folder): FilterId {
  if (folder.title === 'Needs Review') return 'review';
  if (folder.kind === 'duplicates') return 'duplicates';
  if (folder.kind === 'date') return 'dates';
  if (folder.kind === 'location') return 'places';
  if (folder.kind === 'category') return 'categories';
  return 'yours';
}

function msLabel(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(1)} s`;
}

export function ResultsView() {
  const collectionName = useSession((s) => s.collectionName);
  const folders = useSession((s) => s.folders);
  const photos = useSession((s) => s.photos);
  const photoOrder = useSession((s) => s.photoOrder);
  const duplicates = useSession((s) => s.duplicates);
  const similarGroups = useSession((s) => s.similarGroups);
  const performance = useSession((s) => s.performance);
  const past = useSession((s) => s.past);
  const future = useSession((s) => s.future);
  const undo = useSession((s) => s.undo);
  const redo = useSession((s) => s.redo);
  const setFolders = useSession((s) => s.setFolders);
  const pushToast = useSession((s) => s.pushToast);
  const vp = useViewport();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [galleryId, setGalleryId] = useState<string | null>(null);
  const [dupOpen, setDupOpen] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const hole = computeWorkspaceHole(vp.width, vp.height, 'complete');
  const mobile = vp.width < 1024;
  const topH = mobile ? 58 : 68;
  const clearance = holeClearance(hole, topH, mobile ? 16 : 20);
  const artWidth = mobile ? 0 : Math.max(200, Math.min(560, vp.width - (hole.cx - hole.diameter / 2) - 24));

  const analysed = useMemo(
    () => photoOrder.map((id) => photos[id]).filter((p): p is PhotoMeta => Boolean(p && p.status === 'analysed')),
    [photoOrder, photos],
  );
  const excludedIds = useMemo(() => {
    const set = new Set<string>();
    for (const g of similarGroups) for (const id of g.excludedIds) set.add(id);
    return set;
  }, [similarGroups]);
  const reclaimable = duplicates.reduce((n, g) => n + g.reclaimableBytes, 0);
  const totalBytes = analysed.reduce((n, p) => n + p.size, 0);
  const dates = analysed.map(confirmedCapture).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const span =
    dates.length === 0
      ? 'No EXIF dates'
      : dates.length === 1
        ? formatDate(dates[0], true)
        : `${formatDate(dates[0], true)} – ${formatDate(dates[dates.length - 1], true)}`;

  const counts = useMemo(() => {
    const c: Record<FilterId, number> = { all: folders.length, categories: 0, review: 0, dates: 0, places: 0, duplicates: 0, yours: 0 };
    for (const f of folders) c[filterOf(f)]++;
    return c;
  }, [folders]);

  const shownFolders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return folders.filter((f) => {
      if (filter !== 'all' && filterOf(f) !== filter) return false;
      if (!q) return true;
      if (f.title.toLowerCase().includes(q)) return true;
      if (f.hint?.toLowerCase().includes(q)) return true;
      return f.photoIds.some((id) => photos[id]?.name.toLowerCase().includes(q));
    });
  }, [folders, filter, photos, query]);

  const visibleFilters = (['all', 'categories', 'review', 'dates', 'places', 'duplicates', 'yours'] as FilterId[]).filter(
    (id) => id === 'all' || counts[id] > 0,
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (galleryId || dupOpen || simOpen || exportOpen) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (key === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [galleryId, dupOpen, simOpen, exportOpen, undo, redo]);

  const submitNewFolder = () => {
    const name = newName.trim();
    if (!name) return;
    const created = createFolder(folders, name);
    setFolders(created.folders);
    setNewName('');
    setCreating(false);
    pushToast({ tone: 'success', title: 'Folder created', detail: `“${name}” is ready for photos. Undo is available.` });
  };

  const engineLabel =
    performance.engine === 'clip'
      ? 'CLIP ViT-B/32 · on-device'
      : performance.engine === 'heuristic'
        ? 'Heuristic fallback · labelled'
        : 'Engine not recorded';

  return (
    <section className="results" aria-labelledby="results-title">
      {mobile && <div className="results__spacer" style={{ height: clearance }} aria-hidden="true" />}

      <div className="container results__hero" style={mobile ? undefined : { gridTemplateColumns: `minmax(0, 1fr) ${artWidth}px` }}>
        <div className="results__hero-copy">
          <p className="eyebrow">
            <Sparkles size={13} strokeWidth={1.7} aria-hidden="true" /> Collection organised
          </p>
          <h1 id="results-title" className="results__title">
            <span className="results__name">{collectionName}</span>
            <em className="serif">, in its right orbit.</em>
          </h1>
          <p className="lede results__lede">
            Every photo below was read, hashed and labelled on this device. Folders are suggestions built from those
            results — rename, merge or move anything before you export a copy.
          </p>

          <div className="results__actions">
            <button type="button" className="btn btn-primary" onClick={() => setExportOpen(true)}>
              <Download size={16} strokeWidth={1.8} aria-hidden="true" />
              Export organised copy
            </button>
            {duplicates.length > 0 && (
              <button type="button" className="btn btn-ghost" onClick={() => setDupOpen(true)}>
                <Copy size={15} strokeWidth={1.7} aria-hidden="true" />
                {pluralize(duplicates.length, 'duplicate set')}
                <span className="btn__meta mono">{formatBytes(reclaimable)}</span>
              </button>
            )}
            {similarGroups.length > 0 && (
              <button type="button" className="btn btn-ghost" onClick={() => setSimOpen(true)}>
                <Layers size={15} strokeWidth={1.7} aria-hidden="true" />
                {pluralize(similarGroups.length, 'similar group')}
                {excludedIds.size > 0 && <span className="btn__meta mono">{excludedIds.size} excluded</span>}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => openPhotoPicker()}>
              <ImagePlus size={15} strokeWidth={1.7} aria-hidden="true" />
              Add photos
            </button>
          </div>

          <p className="results__trust">
            <ShieldCheck size={14} strokeWidth={1.7} aria-hidden="true" />
            <span>On-device · no uploads · originals untouched</span>
            <span className={`chip chip--${performance.engine === 'clip' ? 'ok' : 'warn'}`}>{engineLabel}</span>
          </p>

          <dl className="res-stats">
            <div>
              <dt>Photos organised</dt>
              <dd>
                {formatCount(analysed.length)}
                {analysed.length !== photoOrder.length && <small> of {formatCount(photoOrder.length)}</small>}
              </dd>
            </div>
            <div>
              <dt>Folders</dt>
              <dd>{formatCount(folders.length)}</dd>
            </div>
            <div>
              <dt>Exact copies</dt>
              <dd>
                {duplicates.length === 0 ? (
                  <small>None found</small>
                ) : (
                  <>
                    {formatCount(duplicates.reduce((n, g) => n + g.photoIds.length - 1, 0))}
                    <small> · {formatBytes(reclaimable)}</small>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>Similar shots</dt>
              <dd>{similarGroups.length === 0 ? <small>None flagged</small> : formatCount(similarGroups.length)}</dd>
            </div>
            <div>
              <dt>Capture span</dt>
              <dd className="res-stats__span">{span}</dd>
            </div>
            <div>
              <dt>Collection size</dt>
              <dd>{formatBytes(totalBytes)}</dd>
            </div>
          </dl>

          <p className="res-perf mono">
            ANALYSIS {msLabel(performance.analysisMs)} · CLASSIFICATION {msLabel(performance.classificationMs)} · TOTAL{' '}
            {msLabel(performance.totalMs)} · PEAK {formatCount(performance.peakAnimated)} ANIMATED
            {performance.sampledFps !== null ? ` · ${formatCount(performance.sampledFps)} FPS` : ''}
          </p>
        </div>
        {!mobile && <div className="results__art" aria-hidden="true" />}
      </div>

      <div className="container results__body">
        <div className="results__toolbar panel">
          <label className="search">
            <Search size={15} strokeWidth={1.7} aria-hidden="true" />
            <span className="sr-only">Search folders and photo names</span>
            <input
              type="search"
              className="search__input"
              placeholder="Search folders or photo names…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" className="search__clear" onClick={() => setQuery('')} aria-label="Clear search">
                <X size={13} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </label>

          <div className="filter-chips" role="group" aria-label="Filter folders">
            {visibleFilters.map((id) => (
              <button
                key={id}
                type="button"
                className={`filter-chip${filter === id ? ' is-active' : ''}`}
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
              >
                {FILTER_LABEL[id]}
                <span className="mono">{counts[id]}</span>
              </button>
            ))}
          </div>

          <div className="results__tools">
            <button
              type="button"
              className="icon-btn"
              onClick={undo}
              disabled={past.length === 0}
              title={past.length ? `Undo (${past.length} step${past.length === 1 ? '' : 's'})` : 'Nothing to undo'}
              aria-label="Undo folder change"
            >
              <Undo2 size={17} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={redo}
              disabled={future.length === 0}
              title={future.length ? `Redo (${future.length} step${future.length === 1 ? '' : 's'})` : 'Nothing to redo'}
              aria-label="Redo folder change"
            >
              <Redo2 size={17} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-ghost btn-sm results__new" onClick={() => setCreating((v) => !v)}>
              <FolderPlus size={15} strokeWidth={1.7} aria-hidden="true" />
              New folder
            </button>
          </div>
        </div>

        {creating && (
          <form
            className="new-folder panel"
            onSubmit={(e) => {
              e.preventDefault();
              submitNewFolder();
            }}
          >
            <label className="field field--inline">
              <span className="field__label">New folder name</span>
              <input
                className="input"
                value={newName}
                onChange={(e) => setNewName(e.target.value.slice(0, 60))}
                placeholder="e.g. Family favourites"
                maxLength={60}
                autoFocus
              />
            </label>
            <div className="new-folder__actions">
              <button type="submit" className="btn btn-primary btn-sm" disabled={!newName.trim()}>
                Create folder
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreating(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="results__meta">
          <p className="mono" aria-live="polite">
            {query || filter !== 'all'
              ? `${formatCount(shownFolders.length)} OF ${formatCount(folders.length)} FOLDERS`
              : `${formatCount(folders.length)} FOLDERS · ${formatCount(analysed.length)} PHOTOS`}
          </p>
          <p className="results__hint">
            Tip: Ctrl/⌘+Z undoes folder changes. Use a folder’s Merge action to combine two suggestions.
          </p>
        </div>

        {shownFolders.length === 0 ? (
          <div className="results__empty panel">
            <Search size={20} strokeWidth={1.5} aria-hidden="true" />
            <p className="results__empty-title">No folders match</p>
            <p>Try a different search or filter — every folder is still in the collection.</p>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="results__grid">
            {shownFolders.map((folder) => (
              <FolderCard
                key={folder.id}
                folder={folder}
                folders={folders}
                photos={photos}
                excludedIds={excludedIds}
                onOpenGallery={setGalleryId}
              />
            ))}
          </div>
        )}

        <p className="results__footnote">
          Folders live in this tab only until you export. Original files and their metadata are never modified. Category
          names come from 22 on-device scene prompts — treat them as suggestions, not facts.
        </p>
      </div>

      <GalleryModal folderId={galleryId} onClose={() => setGalleryId(null)} />
      <DuplicateReviewModal open={dupOpen} onClose={() => setDupOpen(false)} />
      <SimilarReviewModal open={simOpen} onClose={() => setSimOpen(false)} />
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
    </section>
  );
}
