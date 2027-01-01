import { sound } from '@/audio/soundEngine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, FolderDown, Folder, ShieldCheck, X } from 'lucide-react';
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
import { exportSnapshot, useSession } from '@/store/session';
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
    setExportState({ error: null });
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [open, setExportState]);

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
    if (busy) {
      abortRef.current?.abort();
      return;
    }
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
        const summary = `ZIP prepared · ${formatBytes(blob.size)} across ${pluralize(entries, 'file')}.`;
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
      if(kind==='zip')sound.exportDone();
      useSession.setState({ lastExport: exportSnapshot(useSession.getState()) });
    } catch (err) {
      if (err instanceof ExportAbortedError || (err instanceof DOMException && err.name === 'AbortError')) {
        sound.cancel();
        pushToast({
          tone: 'info',
          title: 'Export cancelled',
          detail: 'Files already saved to a folder may remain there.',
        });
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

  const tree = new Map<string, number>();
  for (const entry of plan.entries) {
    const key = entry.path.split('/').slice(1, -1).join(' / ');
    tree.set(key, (tree.get(key) ?? 0) + 1);
  }
  const review = plan.entries.filter((e) => e.folderId.endsWith('needs-review')).length;
  return (
    <Modal
      open={open}
      onClose={close}
      title="Download organised photos"
      size="lg"
      footer={
        <div className="export__footer">
          <div className="export__footer-actions">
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
              className="primary"
              onClick={() => void start('zip')}
              disabled={busy || empty || tooBigForZip}
              title={tooBigForZip ? 'Too large for a browser ZIP — use Save to folder' : 'Download a ZIP archive'}
            >
              <Download size={16} strokeWidth={1.7} aria-hidden="true" />
              Download organised ZIP
            </button>
          </div>
        </div>
      }
    >
      <div className="export">
        <section>
          <h3>{plan.rootName}</h3>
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
              {skippedCounts.duplicate > 0 && (
                <span className="tag tag--muted">
                  {pluralize(skippedCounts.duplicate, 'duplicate copy', 'duplicate copies')}
                </span>
              )}
              {skippedCounts.excluded > 0 && (
                <span className="tag tag--muted">{skippedCounts.excluded} excluded by you</span>
              )}
              {skippedCounts.unreadable > 0 && (
                <span className="tag tag--muted">{skippedCounts.unreadable} unreadable</span>
              )}
              {skippedCounts.missing > 0 && <span className="tag tag--muted">{skippedCounts.missing} missing</span>}
            </div>
          )}
        </section>

        {review > 0 && <p>{pluralize(review, 'photo')} in Needs Review will be included.</p>}
        <div className="tree">
          {[...tree].map(([name, count]) => (
            <div className="row" key={name}>
              <Folder />
              {name}
              <small>{count}</small>
            </div>
          ))}
        </div>
        <section>
          <div className="export__options">
            <button
              type="button"
              role="switch"
              disabled={busy}
              aria-checked={prefs.excludeDuplicates}
              className={`switch-row${prefs.excludeDuplicates ? ' is-on' : ''}`}
              onClick={() => setPrefs({ excludeDuplicates: !prefs.excludeDuplicates })}
            >
              <span className="switch-row__copy">
                <span className="switch-row__title">Leave duplicate copies out</span>
                <span className="switch-row__blurb">
                  Omit the Duplicates folder. Similar shots follow your review choices.
                </span>
              </span>
              <span className="switch" aria-hidden="true">
                <span className="switch__thumb" />
              </span>
            </button>
            <button
              type="button"
              role="switch"
              disabled={busy}
              aria-checked={prefs.sequentialNames}
              className={`switch-row${prefs.sequentialNames ? ' is-on' : ''}`}
              onClick={() => setPrefs({ sequentialNames: !prefs.sequentialNames })}
            >
              <span className="switch-row__copy">
                <span className="switch-row__title">Sequential filenames</span>
                <span className="switch-row__blurb">
                  0001.jpg, 0002.jpg… inside each folder instead of original names.
                </span>
              </span>
              <span className="switch" aria-hidden="true">
                <span className="switch__thumb" />
              </span>
            </button>
            <button
              type="button"
              role="switch"
              disabled={busy}
              aria-checked={prefs.stripMetadata}
              className={`switch-row${prefs.stripMetadata ? ' is-on' : ''}`}
              onClick={() => setPrefs({ stripMetadata: !prefs.stripMetadata })}
            >
              <span className="switch-row__copy">
                <span className="switch-row__title">Strip JPEG metadata</span>
                <span className="switch-row__blurb">
                  Remove EXIF and comments from JPEG copies. Orientation tags will also be removed.
                </span>
              </span>
              <span className="switch" aria-hidden="true">
                <span className="switch__thumb" />
              </span>
            </button>
          </div>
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
            <p>
              Original files stay unchanged. The download contains copies, with matching filenames numbered to avoid
              conflicts.
            </p>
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
                  <span className="mono">
                    Writing {formatCount(exportState.done)} / {formatCount(exportState.total)}
                  </span>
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
          {canDir && (
            <p className="sub">Stopping a direct save leaves any copies already written in the destination folder.</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
