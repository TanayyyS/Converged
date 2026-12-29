import { useState } from 'react';
import { ArrowDown, FolderOpen, Play, ShieldCheck, Sparkles } from 'lucide-react';
import { SUPPORTED_FORMATS, TRUST_LINE } from '@/config/features';
import { openPhotoPicker } from '@/features/import/picker';
import { loadDemo } from '@/features/sorting/sessionController';

export function Hero() {
  const [demoBusy, setDemoBusy] = useState(false);

  const startDemo = async () => {
    if (demoBusy) return;
    setDemoBusy(true);
    try {
      await loadDemo();
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero__atmos" aria-hidden="true" />
      <div className="hero__inner container">
        <p className="eyebrow hero__eyebrow reveal">
          <span className="hero__pulse" aria-hidden="true" />
          On-device AI photo organisation
        </p>

        <h1 id="hero-title" className="hero__title display reveal">
          Where memories fall into <em>place</em>.
        </h1>

        <p className="hero__lede lede reveal">
          Converged turns a messy camera roll into calm, labelled folders using AI that runs
          entirely in your browser. No uploads. No account. Your originals stay untouched.
        </p>

        {/* The WebGL scene measures this spacer so the black hole and the SVG overlay align. */}
        <div id="hero-hole" className="hero__hole" aria-hidden="true" />

        <div className="hero__actions reveal">
          <button type="button" className="btn btn-primary hero__cta" onClick={() => openPhotoPicker()}>
            <FolderOpen size={18} strokeWidth={1.7} aria-hidden="true" />
            Select photos
          </button>
          <button
            type="button"
            className="btn btn-ghost hero__cta"
            onClick={startDemo}
            disabled={demoBusy}
            aria-busy={demoBusy}
          >
            {demoBusy ? (
              <Sparkles size={18} strokeWidth={1.7} aria-hidden="true" className="spin-slow" />
            ) : (
              <Play size={17} strokeWidth={1.7} aria-hidden="true" />
            )}
            {demoBusy ? 'Preparing demo…' : 'Try the demo'}
          </button>
        </div>

        <p className="hero__trust">
          <ShieldCheck size={15} strokeWidth={1.7} aria-hidden="true" />
          {TRUST_LINE}
        </p>
      </div>

      <div className="hero__foot container">
        <p className="mono hero__formats">{SUPPORTED_FORMATS}</p>
        <a className="hero__scroll" href="#how" aria-label="Scroll to how it works">
          <span>See how it works</span>
          <ArrowDown size={14} strokeWidth={1.6} aria-hidden="true" />
        </a>
        <p className="mono hero__local">100% local processing</p>
      </div>
    </section>
  );
}
