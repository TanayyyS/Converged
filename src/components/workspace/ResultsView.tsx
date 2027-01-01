import { useEffect, useState, useLayoutEffect } from 'react';
import {
  Download,
  ImagePlus,
  Undo2,
  Redo2,
  LayoutGrid,
  List,
  FolderPlus,
  Copy,
  Layers,
  ScanSearch,
  Search,
} from 'lucide-react';
import { openPhotoPicker } from '@/features/import/picker';
import { useSession } from '@/store/session';
import { createFolder } from '@/features/sorting/edits';
import { pluralize, formatBytes, formatDate } from '@/utilities/format';
import { FolderCard } from './FolderCard';
import { Modal } from '../ui/Modal';
import { GalleryModal } from './GalleryModal';
import { ExportModal } from './ExportModal';
import { Review } from './Review';
import { destinations } from './settlement';

export function ResultsView() {
  const {
    folders,
    photos,
    past,
    future,
    duplicates,
    similarGroups,
    undo,
    redo,
    setFolders,
    performance: stats,
    demoLoaded,
    reducedMotion,
  } = useSession();
  const [dialog, open] = useState(''),
    [name, setName] = useState(''),
    [filtersOpen, showFilters] = useState(false),
    [query, search] = useState(''),
    [filter, select] = useState(''),
    [sort, order] = useState(''),
    [list, toggle] = useState(false),
    [cover, setCover] = useState(false);
  const gallery = folders.find((f) => f.id === dialog);
  const review = folders.find((f) => f.id.endsWith('needs-review') && f.photoIds.length);
  const group = (f: (typeof folders)[number]) => (f === review ? 'review' : f.kind);
  const shown = folders.filter(
    (f) =>
      (!filter || group(f) === filter) &&
      [f.title, f.hint, ...f.photoIds.map((id) => photos[id].name)].some((str) =>
        str?.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  if (sort)
    shown.sort((a, b) => (sort === 'name' ? a.title.localeCompare(b.title) : b.photoIds.length - a.photoIds.length));
  const valid = Object.values(photos).filter((p) => p.status === 'analysed');
  const dates = valid
    .flatMap((p) => (p.dateSource === 'exif' && p.dateTaken ? [p.dateTaken] : []))
    .sort((a, b) => a - b);
  const close = () => {
    open('');
    setCover(false);
    setName('');
  };
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || !(e.ctrlKey || e.metaKey) || e.target instanceof HTMLInputElement)
        return;
      if (['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (e.key.toLowerCase() === 'y' || e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [undo, redo]);
  useLayoutEffect(() => {
    if (!reducedMotion)
      for (const card of document.querySelectorAll<HTMLElement>('[data-result]')) {
        const from = destinations.get(card.dataset.result!);
        if (!from) continue;
        const to = card.getBoundingClientRect();
        card.animate(
          [
            {
              transform: 'translate(' + (from.x - to.x) + 'px,' + (from.y - to.y) + 'px) scale(.42)',
              transformOrigin: '0 0',
              opacity: 0.55,
            },
            { transform: 'none', transformOrigin: '0 0', opacity: 1 },
          ],
          { duration: 540, easing: 'cubic-bezier(.22,1,.36,1)' },
        );
      }
    destinations.clear();
  }, [reducedMotion]);
  return (
    <section className="results">
      <div className="between summary">
        <div>
          <h1 tabIndex={-1}>Your photos are organised.</h1>
          <p>
            {pluralize(valid.length, 'photo')} · {pluralize(folders.length, 'folder')} ·{' '}
            {formatBytes(valid.reduce((n, p) => n + p.size, 0))}
          </p>
        </div>
        <div className="row">
          <button onClick={() => openPhotoPicker()}>
            <ImagePlus />
            {demoLoaded ? 'Use my photos' : 'Add photos'}
          </button>
          <button className="primary" onClick={() => open('export')}>
            <Download />
            Download organised ZIP
          </button>
        </div>
      </div>
      {stats.engine === 'heuristic' && (
        <p role="status">
          The organiser couldn’t load. These suggestions use basic image cues. Review them before downloading.
        </p>
      )}
      <div className="row reviews">
        {review && (
          <button onClick={() => open(review.id)}>
            <ScanSearch />
            Review {pluralize(review.photoIds.length, 'photo')}
          </button>
        )}
        {!!duplicates.length && (
          <button onClick={() => open('duplicates')}>
            <Copy />
            {pluralize(duplicates.length, 'duplicate set')}
          </button>
        )}
        {!!similarGroups.length && (
          <button onClick={() => open('similar')}>
            <Layers />
            {pluralize(similarGroups.length, 'similar group')}
          </button>
        )}
      </div>
      <div className={'toolbar row' + (filtersOpen ? ' expanded' : '')}>
        <input
          type="search"
          aria-label="Search folders or photos"
          placeholder="Search folders or photos"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Filter folders" value={filter} onChange={(e) => select(e.target.value)}>
          <option value="">All folders</option>
          {Object.entries({
            category: 'Subject',
            review: 'Needs review',
            duplicates: 'Duplicates',
            location: 'Location',
            date: 'Date',
            custom: 'Custom',
          }).map(
            ([id, label]) =>
              folders.some((f) => group(f) === id) && (
                <option key={id} value={id}>
                  {label}
                </option>
              ),
          )}
        </select>
        <select aria-label="Sort folders" value={sort} onChange={(e) => order(e.target.value)}>
          <option value="">Suggested order</option>
          <option value="name">Name A–Z</option>
          <option value="count">Most photos</option>
        </select>
        <div className="row">
          <button
            className="icon filter-toggle"
            aria-expanded={filtersOpen}
            aria-label="Search, filter and sort"
            onClick={() => showFilters(!filtersOpen)}
          >
            <Search />
          </button>
          <button className="icon" aria-label={list ? 'Grid view' : 'List view'} onClick={() => toggle(!list)}>
            {list ? <LayoutGrid /> : <List />}
          </button>
          <button className="icon" aria-label="Undo" disabled={!past.length} onClick={undo}>
            <Undo2 />
          </button>
          <button className="icon" aria-label="Redo" disabled={!future.length} onClick={redo}>
            <Redo2 />
          </button>
          <button className="small" onClick={() => open('create')}>
            <FolderPlus />
            New folder
          </button>
        </div>
      </div>
      {!shown.length && (
        <button
          onClick={() => {
            select('');
            search('');
          }}
        >
          No matches · Reset filters
        </button>
      )}
      <div className={'folders ' + (list ? 'list' : '')}>
        {shown.map((f) => (
          <FolderCard
            key={f.id}
            folder={f}
            open={(v) => {
              setCover(!!v);
              open(f.id);
            }}
          />
        ))}
      </div>
      <details className="stats">
        <summary>Collection details</summary>
        <p>
          {dates.length
            ? formatDate(dates[0], true) + ' – ' + formatDate(dates[dates.length - 1], true)
            : 'No capture dates'}{' '}
          · {formatBytes(duplicates.reduce((n, d) => n + d.reclaimableBytes, 0))} in duplicate copies ·{' '}
          {similarGroups.reduce((n, g) => n + g.excludedIds.length, 0)} similar shots excluded
        </p>
        <p className="mono">
          {stats.engine === 'clip' ? 'CLIP ViT-B/32' : 'Basic image analysis'} · Reading{' '}
          {Math.round(stats.analysisMs ?? 0)} ms · Organisation {((stats.totalMs ?? 0) / 1000).toFixed(1)} s · Peak
          orbit {stats.peakAnimated}
        </p>
      </details>
      {gallery && <GalleryModal folder={gallery} cover={cover} onClose={close} />}
      {dialog === 'create' && (
        <Modal size="md" title="New folder" onClose={close}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              setFolders(createFolder(folders, name).folders);
              select('');
              search('');
              close();
            }}
          >
            <input
              aria-label="Folder name"
              placeholder="Folder name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
            />
            <button className="primary" disabled={!name.trim()}>
              Create folder
            </button>
          </form>
        </Modal>
      )}
      {(dialog === 'duplicates' || dialog === 'similar') && <Review exact={dialog === 'duplicates'} onClose={close} />}
      {dialog === 'export' && <ExportModal open onClose={close} />}
    </section>
  );
}
