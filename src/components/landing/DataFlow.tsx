import { useState } from 'react';
import { Cpu, FileSearch, FolderTree, HardDriveDownload, Network, ScanSearch, ShieldCheck } from 'lucide-react';
import { FEATURES, MODEL_FACTS } from '@/config/features';

type Step = {
  id: string;
  label: string;
  chip: string;
  icon: typeof Cpu;
  runsIn: string;
  leaves: string;
  detail: string;
  keeps: string;
};

const STEPS: Step[] = [
  {
    id: 'read',
    label: 'Read',
    chip: '01',
    icon: FileSearch,
    runsIn: 'Image workers · this browser tab',
    leaves: '0 bytes',
    detail:
      'The file picker hands over a read-only handle. A worker computes a 192 px thumbnail, SHA-256, a 64-bit perceptual hash, colour/structure signals and EXIF capture date and GPS — all on your machine.',
    keeps: 'Original bytes are read once and never modified.',
  },
  {
    id: 'compare',
    label: 'Compare',
    chip: '02',
    icon: ScanSearch,
    runsIn: 'Main thread · pure functions',
    leaves: '0 bytes',
    detail:
      'Identical SHA-256 digests become exact-duplicate groups. Perceptual hashes and embedding similarity catch bursts, re-encoded edits and near-identical frames, with LSH bucketing so large collections stay fast.',
    keeps: 'Hashes and embeddings live in page memory only.',
  },
  {
    id: 'recognise',
    label: 'Recognise',
    chip: '03',
    icon: Cpu,
    runsIn: 'Classifier worker · ONNX Runtime Web (WASM)',
    leaves: 'Model fetched once from this site',
    detail: `A quantised ${MODEL_FACTS.name} vision encoder turns each thumbnail into a 512-number fingerprint. It is compared with ${MODEL_FACTS.categoryCount} precomputed text-embedding prompts. Low-confidence results are routed to Needs Review instead of being guessed.`,
    keeps: 'The ~89 MB model is cached locally after first use. Photos are never sent to a server.',
  },
  {
    id: 'folders',
    label: 'Group',
    chip: '04',
    icon: FolderTree,
    runsIn: 'This browser tab',
    leaves: '0 bytes',
    detail:
      'A deterministic planner turns labels, dates, places and duplicate groups into folders. You can rename, merge, move photos, pick which duplicate to keep and undo any change before exporting.',
    keeps: 'Folders exist in memory until you export.',
  },
  {
    id: 'export',
    label: 'Export',
    chip: '05',
    icon: HardDriveDownload,
    runsIn: 'This browser tab → your disk',
    leaves: 'Only when you choose to save',
    detail:
      'Save a copy as a streaming ZIP assembled in memory, or write directly into a folder you pick with the File System Access API. Originals on disk are never touched, and metadata stripping applies only to JPEG copies when enabled.',
    keeps: 'You choose the destination for the organised copy.',
  },
];

export function DataFlow() {
  const [activeId, setActiveId] = useState(STEPS[0].id);
  const [hovered, setHovered] = useState<string | null>(null);
  const active = STEPS.find((s) => s.id === activeId) ?? STEPS[0];
  const ActiveIcon = active.icon;

  return (
    <div className="flow panel" role="group" aria-label="Interactive data flow">
      <div className="flow__top">
        <div className="flow__badge">
          <Network size={14} strokeWidth={1.7} aria-hidden="true" />
          <span>Network boundary</span>
        </div>
        <p className="mono flow__status">
          <span className="flow__dot" aria-hidden="true" />
          photo bytes leaving device: 0
        </p>
      </div>

      <ol className="flow__track" aria-label="Processing steps">
        {STEPS.map((step, i) => {
          const Icon = step.icon;
          const selected = step.id === activeId;
          return (
            <li key={step.id} className="flow__step">
              <button
                type="button"
                className={`flow__node${selected ? ' is-active' : ''}${hovered === step.id ? ' is-hover' : ''}`}
                aria-pressed={selected}
                onMouseEnter={() => setHovered(step.id)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(step.id)}
                onBlur={() => setHovered(null)}
                onClick={() => setActiveId(step.id)}
              >
                <span className="flow__node-icon">
                  <Icon size={17} strokeWidth={1.6} aria-hidden="true" />
                </span>
                <span className="flow__node-copy">
                  <span className="mono flow__node-chip">{step.chip}</span>
                  <span className="flow__node-label">{step.label}</span>
                </span>
              </button>
              {i < STEPS.length - 1 && <span className="flow__link" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>

      <div className="flow__detail" aria-live="polite">
        <div className="flow__detail-head">
          <span className="flow__detail-icon">
            <ActiveIcon size={20} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <div>
            <p className="label">
              Step {active.chip} · {active.label}
            </p>
            <p className="flow__detail-title">{active.runsIn}</p>
          </div>
        </div>
        <p className="flow__detail-text">{active.detail}</p>
        <dl className="flow__facts">
          <div>
            <dt>Leaves your device</dt>
            <dd>{active.leaves}</dd>
          </div>
          <div>
            <dt>Data handling</dt>
            <dd>{active.keeps}</dd>
          </div>
        </dl>
      </div>

      <div className="flow__foot">
        <ShieldCheck size={15} strokeWidth={1.7} aria-hidden="true" />
        <p>
          Cloud vault: <strong>{FEATURES.cloudVault ? 'enabled' : 'not configured'}</strong> — this build has no
          account system and no upload endpoint.
        </p>
      </div>
    </div>
  );
}
