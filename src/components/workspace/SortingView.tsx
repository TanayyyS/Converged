import { useEffect, useMemo, useRef } from 'react';
import { BrainCircuit, Check, Cpu, LoaderCircle, Orbit, ScanSearch, Sparkles } from 'lucide-react';
import { MODEL_FACTS } from '@/config/features';
import { registerFolderAnchor } from '@/features/sorting/anchors';
import { computeWorkspaceHole } from '@/graphics/layout';
import { useViewport } from '@/hooks/useViewport';
import { useSession } from '@/store/session';
import type { Folder, Phase } from '@/types/photo';
import { formatCount, pct } from '@/utilities/format';
import { folderIcon } from './folderIcon';
import { phaseLabel } from './phaseLabel';

function SortFolderCard({ folder }: { folder: Folder }) {
  const ref = useRef<HTMLElement | null>(null);
  const landedIds = useSession((s) => s.landedByFolder[folder.id]);
  const photos = useSession((s) => s.photos);
  const Icon = folderIcon(folder, photos);
  const total = folder.photoIds.length;
  const landed = landedIds?.length ?? 0;
  const ratio = total > 0 ? landed / total : 0;
  const recent = useMemo(
    () =>
      (landedIds ?? [])
        .slice(-4)
        .reverse()
        .map((id) => photos[id])
        .filter((p): p is NonNullable<typeof p> => Boolean(p?.thumbUrl)),
    [landedIds, photos],
  );

  useEffect(() => {
    if (!ref.current) return;
    return registerFolderAnchor(folder.id, ref.current);
  }, [folder.id]);

  return (
    <article
      ref={ref}
      className={`sort-card${landed >= total && total > 0 ? ' is-full' : ''}`}
      data-folder-id={folder.id}
      data-landed={landed}
      data-total={total}
    >
      <div className="sort-card__head">
        <span className="sort-card__icon" aria-hidden="true">
          <Icon size={17} strokeWidth={1.6} />
        </span>
        <div className="sort-card__titles">
          <h3 className="sort-card__title">{folder.title}</h3>
          {folder.hint && <p className="sort-card__hint">{folder.hint}</p>}
        </div>
        <span className="mono sort-card__count" aria-label={`${landed} of ${total} photos have landed`}>
          {String(landed).padStart(2, '0')}
          <i>/{String(total).padStart(2, '0')}</i>
        </span>
      </div>
      <div className="sort-card__bar" aria-hidden="true">
        <span style={{ width: pct(ratio) }} />
      </div>
      <div className="sort-card__thumbs" aria-hidden="true">
        {recent.length === 0 ? (
          <span className="sort-card__waiting">
            <span className="sort-card__waiting-dot" />
            Waiting in orbit
          </span>
        ) : (
          recent.map((p) => <img key={p.id} src={p.thumbUrl} alt="" className="sort-card__thumb" />)
        )}
        {total > 4 && landed > 0 && <span className="sort-card__more">+{formatCount(Math.max(0, landed - recent.length))}</span>}
      </div>
    </article>
  );
}

function PipelineTelemetry() {
  const progress = useSession((s) => s.progress);
  const modelState = useSession((s) => s.modelState);
  const modelProgress = useSession((s) => s.modelProgress);
  const modelError = useSession((s) => s.modelError);
  const photoOrder = useSession((s) => s.photoOrder);
  const engine = useSession((s) => s.performance.engine);
  const total = progress.total || photoOrder.length;

  const steps = [
    { key: 'read', label: 'Read files & metadata', detail: `${formatCount(progress.analysed)} / ${formatCount(total)} read`, done: progress.analysed >= total && total > 0, active: progress.analysed < total },
    {
      key: 'model',
      label: `Load ${MODEL_FACTS.name}`,
      detail:
        modelState === 'ready'
          ? 'Cached on this device'
          : modelState === 'unavailable'
            ? 'Unavailable — heuristics take over'
            : modelState === 'loading'
              ? `Fetching ${MODEL_FACTS.format} · ${pct(modelProgress)}`
              : 'Waiting for the first photo',
      done: modelState === 'ready' || modelState === 'unavailable',
      active: modelState === 'loading',
    },
    { key: 'embed', label: 'Recognise scenes', detail: `${formatCount(progress.classified)} photos embedded`, done: progress.classified >= progress.analysed && progress.classified > 0, active: progress.classified < progress.analysed },
    { key: 'fold', label: 'Group duplicates & build folders', detail: 'SHA-256, perceptual hash + embedding similarity', done: false, active: true },
  ];

  return (
    <div className="telemetry" role="status" aria-live="polite">
      <p className="eyebrow">Live on-device pipeline</p>
      <p className="telemetry__message">{progress.message || 'Warming up the orbit…'}</p>
      <div className="bar telemetry__bar" aria-hidden="true">
        <span className="bar__fill" style={{ width: pct(progress.ratio) }} />
      </div>
      <ol className="telemetry__steps">
        {steps.map((step) => (
          <li key={step.key} className={`telemetry__step${step.done ? ' is-done' : step.active ? ' is-active' : ''}`}>
            <span className="telemetry__step-icon" aria-hidden="true">
              {step.done ? <Check size={13} strokeWidth={2.2} /> : step.active ? <LoaderCircle size={13} strokeWidth={2} className="spin" /> : <span className="telemetry__dot" />}
            </span>
            <span className="telemetry__step-copy">
              <span className="telemetry__step-label">{step.label}</span>
              <span className="telemetry__step-detail">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      {(modelError || engine === 'heuristic') && (
        <p className="telemetry__note">
          {modelError
            ? `Vision model note: ${modelError}. Colour, edge and layout heuristics are filling in — results will say so.`
            : 'Heuristic fallback is in use for this run. Results will be labelled honestly.'}
        </p>
      )}
    </div>
  );
}

export function SortingView() {
  const phase = useSession((s) => s.phase);
  const folders = useSession((s) => s.folders);
  const progress = useSession((s) => s.progress);
  const reducedMotion = useSession((s) => s.reducedMotion);
  const animate = useSession((s) => s.animate);
  const sceneAvailable = useSession((s) => s.sceneAvailable);
  const engine = useSession((s) => s.performance.engine);
  const vp = useViewport();

  const layout = computeWorkspaceHole(vp.width, vp.height, 'sorting');
  const mobile = vp.width < 1024;
  const topH = mobile ? 58 : 68;
  const mobileSpacer = Math.ceil(layout.cy + layout.diameter / 2 + 14 - topH);
  const gap = Math.round(layout.diameter + 72);

  const left = folders.filter((_, i) => i % 2 === 0);
  const right = folders.filter((_, i) => i % 2 === 1);
  const settled = folders.length > 0;
  const rendering = animate && !reducedMotion && sceneAvailable;
  const ratio = settled ? 1 : progress.ratio;

  const statusLine = rendering
    ? phase === 'absorbing' || phase === 'distributing'
      ? 'Photographs are crossing the horizon and landing in their folders.'
      : 'Sit back — thumbnails are arriving as each photo is read, hashed and labelled on this device.'
    : 'No animation needed: your photos are being read, hashed and labelled right here, then filed instantly.';

  if (mobile) {
    return (
      <div className="sorting sorting--mobile">
        <div className="sorting__spacer" style={{ height: mobileSpacer }} aria-hidden="true" />
        <div className="sorting__mobile-head">
          <p className="eyebrow">{phaseLabel(phase)}</p>
          <p className="sorting__lede">{statusLine}</p>
        </div>
        <div className="sorting__scroll scroll-slim">
          {settled ? (
            <div className="sorting__mobile-grid">
              {folders.map((f) => (
                <SortFolderCard key={f.id} folder={f} />
              ))}
            </div>
          ) : (
            <PipelineTelemetry />
          )}
        </div>
        <SortStatus phase={phase} ratio={ratio} settled={settled} />
      </div>
    );
  }

  return (
    <div className="sorting sorting--desktop">
      <div className="sorting__grid" style={{ gridTemplateColumns: `minmax(0, 1fr) ${gap}px minmax(0, 1fr)` }}>
        <div className="sorting__col scroll-slim">
          <div className="sorting__col-head">
            <p className="eyebrow">
              <Orbit size={13} strokeWidth={1.7} aria-hidden="true" /> {phaseLabel(phase)}
            </p>
            <p className="sorting__lede">{statusLine}</p>
          </div>
          {!settled && <PipelineTelemetry />}
          {left.map((f) => (
            <SortFolderCard key={f.id} folder={f} />
          ))}
        </div>
        <div className="sorting__hole-gap" aria-hidden="true" />
        <div className="sorting__col scroll-slim">
          <div className="sorting__col-head sorting__col-head--right">
            <p className="eyebrow">
              <Sparkles size={13} strokeWidth={1.7} aria-hidden="true" /> Landing in folders
            </p>
            <p className="sorting__lede">
              {settled
                ? `${folders.length} folders are waiting for their photos. Counts below are real landing progress.`
                : 'Each folder appears as soon as the analysis finishes — nothing here is pre-scripted.'}
            </p>
          </div>
          {settled && right.length === 0 && (
            <div className="sorting__aside-note">
              <ScanSearch size={16} strokeWidth={1.6} aria-hidden="true" />
              <p>Fewer than two folders were needed, so every photo lands on the left.</p>
            </div>
          )}
          {right.map((f) => (
            <SortFolderCard key={f.id} folder={f} />
          ))}
          {!settled && (
            <div className="sorting__aside-note">
              <BrainCircuit size={16} strokeWidth={1.6} aria-hidden="true" />
              <p>
                {MODEL_FACTS.name} runs in a Web Worker through ONNX Runtime WASM. Embeddings never leave page memory.
              </p>
            </div>
          )}
          {settled && (
            <div className="sorting__aside-note">
              <Cpu size={16} strokeWidth={1.6} aria-hidden="true" />
              <p>
                {progress.classified > 0 ? `${formatCount(progress.classified)} photos embedded · ` : ''}engine:{' '}
                {engine === 'heuristic' ? 'heuristic fallback' : 'CLIP ViT-B/32 on-device'}
              </p>
            </div>
          )}
        </div>
      </div>
      <SortStatus phase={phase} ratio={ratio} settled={settled} />
    </div>
  );
}

function SortStatus({ phase, ratio, settled }: { phase: Phase; ratio: number; settled: boolean }) {
  const message = useSession((s) => s.progress.message);
  return (
    <div className="sort-status" role="status" aria-live="polite">
      <span className="sort-status__dot" aria-hidden="true" />
      <span className="sort-status__phase">{phaseLabel(phase)}</span>
      <span className="sort-status__msg">{settled ? 'Distributing thumbnails to folders' : message || 'Working on this device…'}</span>
      <span className="mono sort-status__pct">{settled ? '' : pct(ratio)}</span>
      <span className="sort-status__bar" aria-hidden="true">
        <span style={{ width: pct(ratio) }} />
      </span>
    </div>
  );
}
