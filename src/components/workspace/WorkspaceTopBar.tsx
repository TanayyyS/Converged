import { ArrowLeft, Clapperboard, Feather, Volume2, VolumeX } from 'lucide-react';
import { useSoundToggle } from '@/hooks/useSound';
import { cancelImport, cancelSorting, isActivePhase, returnToLanding } from '@/features/sorting/sessionController';
import { useSession } from '@/store/session';
import { phaseLabel } from './phaseLabel';

export function WorkspaceTopBar() {
  const phase = useSession((s) => s.phase);
  const importing = useSession((s) => s.importing);
  const collectionName = useSession((s) => s.collectionName);
  const setCollectionName = useSession((s) => s.setCollectionName);
  const animate = useSession((s) => s.animate);
  const setAnimate = useSession((s) => s.setAnimate);
  const lightweight = useSession((s) => s.lightweight);
  const setLightweight = useSession((s) => s.setLightweight);
  const { soundOn, toggleSound } = useSoundToggle();

  const active = isActivePhase(phase);
  const showCancel = active || importing;
  const live = active || phase === 'importing';

  return (
    <header className="ws-top">
      <div className="ws-top__inner">
        <div className="ws-top__left">
          <button type="button" className="icon-btn ws-top__back" onClick={returnToLanding} aria-label="Back to landing page" title="Back to landing">
            <ArrowLeft size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <a
            href="#top"
            className="brand-link ws-top__brand"
            aria-label="Converged"
            onClick={(e) => {
              e.preventDefault();
              returnToLanding();
            }}
          >
            <span className="brand brand--compact">
              <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
                <path d="M21.6 4.9A12.4 12.4 0 1 0 28.2 16.6" stroke="var(--gold)" strokeWidth="1.45" strokeLinecap="round" />
                <circle cx="25.9" cy="9.7" r="2" fill="var(--ivory)" />
                <circle cx="16" cy="16" r="2.15" fill="var(--gold)" />
              </svg>
              <span className="brand__word">Converged</span>
            </span>
          </a>
          <span className="ws-top__divider" aria-hidden="true" />
          <label className="ws-top__name">
            <span className="sr-only">Collection name</span>
            <input
              type="text"
              value={collectionName}
              onChange={(e) => setCollectionName(e.target.value.slice(0, 60))}
              placeholder="Name this collection"
              spellCheck={false}
              autoComplete="off"
              maxLength={60}
            />
          </label>
        </div>

        <p className={`ws-top__status${live ? ' is-live' : ''}`} role="status" aria-live="polite">
          <span className="ws-top__status-dot" aria-hidden="true" />
          <span>{importing && phase !== 'idle' ? 'Reading photos' : phaseLabel(phase)}</span>
        </p>

        <div className="ws-top__actions">
          <button
            type="button"
            className="ws-toggle"
            aria-pressed={animate}
            title={animate ? 'Cinematic animation on' : 'Cinematic animation off'}
            onClick={() => setAnimate(!animate)}
          >
            <Clapperboard size={16} strokeWidth={1.6} aria-hidden="true" />
            <span>Animate</span>
          </button>
          <button
            type="button"
            className="ws-toggle"
            aria-pressed={lightweight}
            title={lightweight ? 'Lightweight mode on — fewer animated thumbnails' : 'Lightweight mode off'}
            onClick={() => setLightweight(!lightweight)}
          >
            <Feather size={16} strokeWidth={1.6} aria-hidden="true" />
            <span>Lite</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Turn ambient sound off' : 'Turn ambient sound on'}
            title={soundOn ? 'Ambient sound on' : 'Ambient sound off'}
            onClick={toggleSound}
          >
            {soundOn ? <Volume2 size={18} strokeWidth={1.6} aria-hidden="true" /> : <VolumeX size={18} strokeWidth={1.6} aria-hidden="true" />}
          </button>
          {showCancel && (
            <button
              type="button"
              className="btn btn-ghost btn-sm ws-cancel"
              onClick={() => (importing ? cancelImport() : cancelSorting())}
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
