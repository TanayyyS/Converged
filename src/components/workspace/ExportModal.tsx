import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, FolderDown, HardDriveDownload, ShieldCheck, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { buildExportPlan } from '@/features/export/plan';
import {
  ExportAbortedError,
  ZIP_SOFT_LIMIT_BYTES,
  buildZip,
  downloadBlob,
  pickExportDirectory,
  saveToDirectory,
  supportsDirectoryExport,
} from '@/features/export/zip';
import { useSession } from '@/store/session';
import { formatBytes, formatCount, pluralize } from '@/utilities/format';

type Props = { open: boolean; onClose: () => void };

export function ExportModal({ open, onClose }: Props) {
  const collectionName = useSession((s) => s.collectionName);
  const folders = useSession((s) => s.folders);
  const photos = useSession((s) => s.photos);
  const prefs = useSession((s) => s.prefs);
  const setPrefs = useSession((s) => s.setPrefs);
  const similarGroups = useSession((s) => s.similarGroups);
  const exportState = useSession((s) => s.exportState);
  const setExportState = useSession((s) => s.setExportState);
  const pushToast = useSession((s) => s.pushToast);

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const plan = useMemo(
    () =>
      buildExportPlan({
        collectionName,
        folders,
        photos,
        prefs,
        similarGroups,
      }),
    [collectionName, folders, photos, prefs, similarGroups],
  );

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setLocalError(null);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [open]);

  const skippedCounts = useMemo(() => {
    const counts = { duplicate: 0, excluded: 0, unreadable: 0, missing: 0 };
    for (const s of plan.skipped) counts[s.reason]++;
    return counts;
  }, [plan.skipped]);

  const canDir = supportsDirectoryExport();
  const tooBigForZip = plan.totalBytes > ZIP_SOFT_LIMIT_BYTES;
  const empty = plan.entries.length === 0;
  const progress = exportState.total > 0 ? exportState.done / exportState.total : 0;

  const close = () => {
    if (busy) abortRef.current?.abort();
    onClose();
  };

  const start = async (kind: 'zip' | 'dir') => {
    if (busy || empty) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setResult(null);
    setLocalError(null);
    setExportState({ active: true, done: 0, total: plan.entries.length, label: 'Preparing export', error: null });
    useSession.getState().setPhase('exporting');
    const onProgress = (done: number, total: number, label: string) =>
      useSession.getState().setExportState({ done, total, label });

    try {
      if (kind === 'zip') {
        const { blob, entries } = await buildZip(plan, photos, {
          stripMetadata: prefs.stripMetadata,
          signal: controller.signal,
          onProgress,
        });
        if (controller.signal.aborted) throw new ExportAbortedError();
        downloadBlob(blob, `${plan.rootName}.zip`);
        const summary = `ZIP downloaded — ${formatBytes(blob.size)} across ${pluralize(entries, 'file')}.`;
        setResult(summary);
        pushToast({ tone: 'success', title: 'Export ready', detail: `${summary} Your originals were not modified.` });
      } else {
        let root;
        try {
          root = await pickExportDirectory();
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          throw err;
        }
        const saved = await saveToDirectory(root, plan, photos, {
          stripMetadata: prefs.stripMetadata,
          signal: controller.signal,
          onProgress,
        });
        const summary = `Saved ${pluralize(saved.entries, 'file')} (${formatBytes(saved.bytes)}) into “${plan.rootName}”.`;
        setResult(summary);
        pushToast({ tone: 'success', title: 'Export written', detail: `${summary} Originals untouched.` });
      }
    } catch (err) {
      if (err instanceof ExportAbortedError || (err instanceof DOMException && err.name === 'AbortError')) {
        pushToast({ tone: 'info', title: 'Export cancelled', detail: 'Nothing on your disk was changed by the cancellation.' });
      } else {
        const message = err instanceof Error ? err.message : 'The export could not finish.';
        setLocalError(message);
        useSession.getState().setExportState({ error: message });
        pushToast({ tone: 'error', title: 'Export failed', detail: message });
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      useSession.getState().setExportState({ active: false, label: '' });
      if (useSession.getState().phase === 'exporting') useSession.getState().setPhase('complete');
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Export an organised copy"
      eyebrow={`${pluralize(plan.entries.length, 'file')} · ${formatBytes(plan.totalBytes)} · ${pluralize(plan.folderCount, 'folder')}`}
      size="lg"
      footer={
        <div className="export__footer">
          <p className="export__footer-note">
            <ShieldCheck size={14} strokeWidth={1.7} aria-hidden="true" />
            Read-only access to your originals. Nothing is uploaded.
          </p>
          <div className="export__footer-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={close}>
              {busy ? 'Cancel & close' : 'Close'}
            </button>
            {canDir && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void start('dir')}
                disabled={busy || empty}
                title={empty ? 'Nothing to export' : 'Write files into a folder you choose'}
              >
                <FolderDown size={16} strokeWidth={1.7} aria-hidden="true" />
                Save to folder…
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void start('zip')}
              disabled={busy || empty || tooBigForZip}
              title={tooBigForZip ? 'Too large for a browser ZIP — use Save to folder' : 'Download a ZIP archive'}
            >
              <Download size={16} strokeWidth={1.7} aria-hidden="true" />
              Download ZIP
            </button>
          </div>
        </div>
      }
    >
      <div className="export">
        <section className="export__summary panel">
          <div className="export__root">
            <span className="export__root-icon" aria-hidden="true">
              <HardDriveDownload size={18} strokeWidth={1.6} />
            </span>
            <div>
              <p className="label">Root folder</p>
              <p className="export__root-name">{plan.rootName}</p>
            </div>
          </div>
          <dl className="export__stats">
            <div>
              <dt>Files</dt>
              <dd>{formatCount(plan.entries.length)}</dd>
            </div>
            <div>
              <dt>Folders</dt>
              <dd>{formatCount(plan.folderCount)}</dd>
            </div>
            <div>
              <dt>Total size</dt>
              <dd>{formatBytes(plan.totalBytes)}</dd>
            </div>
            <div>
              <dt>Skipped</dt>
              <dd>{formatCount(plan.skipped.length)}</dd>
            </div>
          </dl>
          {plan.skipped.length > 0 && (
            <div className="export__skips">
              {skippedCounts.duplicate > 0 && <span className="tag tag--muted">{skippedCounts.duplicate} duplicate copies</span>}
              {skippedCounts.excluded > 0 && <span className="tag tag--muted">{skippedCounts.excluded} excluded by you</span>}
              {skippedCounts.unreadable > 0 && <span className="tag tag--muted">{skippedCounts.unreadable} unreadable</span>}
              {skippedCounts.missing > 0 && <span className="tag tag--muted">{skippedCounts.missing} missing</span>}
            </div>
          )}
        </section>

        <section className="export__section" aria-labelledby="export-options-title">
          <h3 id="export-options-title" className="export__section-title">
            Options
          </h3>
          <div className="export__options">
            <button
              type="button"
              role="switch"
              aria-checked={prefs.excludeDuplicates}
              className={`switch-row${prefs.excludeDuplicates ? ' is-on' : ''}`}
              onClick={() => setPrefs({ excludeDuplicates: !prefs.excludeDuplicates })}
            >
              <span className="switch-row__copy">
                <span className="switch-row__title">Leave duplicate copies out</span>
                <span className="switch-row__blurb">Keeps the Duplicates folder out of the archive. Recommended.</span>
              </span>
              <span className="switch" aria-hidden="true">
                <span className="switch__thumb" />
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.sequentialNames}
              className={`switch-row${prefs.sequentialNames ? ' is-on' : ''}`}
              onClick={() => setPrefs({ sequentialNames: !prefs.sequentialNames })}
            >
              <span className="switch-row__copy">
                <span className="switch-row__title">Sequential filenames</span>
                <span className="switch-row__blurb">0001.jpg, 0002.jpg… inside each folder instead of original names.</span>
              </span>
              <span className="switch" aria-hidden="true">
                <span className="switch__thumb" />
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.stripMetadata}
              className={`switch-row${prefs.stripMetadata ? ' is-on' : ''}`}
              onClick={() => setPrefs({ stripMetadata: !prefs.stripMetadata })}
            >
              <span className="switch-row__copy">
                <span className="switch-row__title">Strip JPEG metadata</span>
                <span className="switch-row__blurb">
                  Removes EXIF, XMP, IPTC and comments from exported JPEG copies only. Image data and colour stay
                  identical.
                </span>
              </span>
              <span className="switch" aria-hidden="true">
                <span className="switch__thumb" />
              </span>
            </button>
          </div>
          <p className="export__hint">
            Date subfolders appear when Smart mode was combined with “Nest capture days inside subjects”. Nested paths
            are shown below.
          </p>
        </section>

        <section className="export__section" aria-labelledby="export-preview-title">
          <h3 id="export-preview-title" className="export__section-title">
            Archive preview
          </h3>
          {empty ? (
            <div className="inline-alert inline-alert--warning" role="status">
              <span className="inline-alert__icon" aria-hidden="true">
                <AlertTriangle size={15} strokeWidth={1.8} />
              </span>
              <div>
                <p className="inline-alert__title">Nothing to export</p>
                <p className="inline-alert__text">
                  Every photo is either excluded or unreadable with the current options. Turn off exclusions or review
                  the folders first.
                </p>
              </div>
            </div>
          ) : (
            <ul className="export__paths mono scroll-slim">
              {plan.entries.slice(0, 7).map((entry) => (
                <li key={entry.photoId} title={entry.path}>
                  {entry.path}
                </li>
              ))}
              {plan.entries.length > 7 && <li className="export__paths-more">… and {formatCount(plan.entries.length - 7)} more</li>}
            </ul>
          )}
        </section>

        {(busy || exportState.error || localError) && (
          <section className="export__progress" role="status" aria-live="polite">
            {exportState.error || localError ? (
              <div className="inline-alert inline-alert--error" role="alert">
                <span className="inline-alert__icon" aria-hidden="true">
                  <X size={15} strokeWidth={1.8} />
                </span>
                <div>
                  <p className="inline-alert__title">Export did not finish</p>
                  <p className="inline-alert__text">{exportState.error ?? localError}</p>
                </div>
              </div>
            ) : (
              <>
                <div className="export__progress-head">
                  <span className="mono">WRITING {formatCount(exportState.done)} / {formatCount(exportState.total)}</span>
                  <span className="mono">{Math.round(progress * 100)}%</span>
                </div>
                <div className="bar" aria-hidden="true">
                  <span className="bar__fill" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
                <p className="export__progress-label mono" title={exportState.label}>
                  {exportState.label || 'Working…'}
                </p>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => abortRef.current?.abort()}>
                  Cancel export
                </button>
              </>
            )}
          </section>
        )}

        {result && (
          <p className="export__result" role="status">
            <ShieldCheck size={15} strokeWidth={1.7} aria-hidden="true" />
            {result}
          </p>
        )}

        <div className="export__notes">
          {tooBigForZip && (
            <p className="export__note export__note--warn">
              <AlertTriangle size={14} strokeWidth={1.7} aria-hidden="true" />
              This collection is over the ~{formatBytes(ZIP_SOFT_LIMIT_BYTES)} safe range for browser ZIP downloads.{' '}
              {canDir ? 'Save directly to a folder instead.' : 'Export it in smaller collections.'}
            </p>
          )}
          <p className="export__note">
            ZIP archives are assembled in page memory before the download starts. Direct-folder export streams one file
            at a time. If you cancel a direct export, files already written remain in the destination folder.
          </p>
          <p className="export__note">
            Metadata stripping only rewrites JPEG copies. PNG, WebP and AVIF are copied byte-for-byte, so their metadata
            is preserved.
          </p>
        </div>
      </div>
    </Modal>
  );
}
