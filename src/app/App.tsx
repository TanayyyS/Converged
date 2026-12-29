import { useCallback, useEffect, useState } from 'react';
import { OrbitalStage } from '@/components/graphics/OrbitalStage';
import { Landing } from '@/components/landing/Landing';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { Toaster } from '@/components/ui/Toaster';
import { Workspace } from '@/components/workspace/Workspace';
import { filesFromDrop } from '@/features/import/picker';
import { importFiles } from '@/features/sorting/sessionController';
import { computeWorkspaceHole, workspaceHoleMode, type HoleLayout } from '@/graphics/layout';
import { useSession } from '@/store/session';

/**
 * Application shell.
 *
 * The single WebGL canvas is fixed behind every screen; its layout is measured
 * from the landing hero spacer or computed from the workspace composition, so
 * the procedural black hole and the SVG orbit always agree on one geometry.
 */
export function App() {
  const stage = useSession((s) => s.stage);
  const phase = useSession((s) => s.phase);
  const reducedMotion = useSession((s) => s.reducedMotion);
  const [layout, setLayout] = useState<HoleLayout | null>(null);
  const [dragging, setDragging] = useState(false);

  const measure = useCallback(() => {
    const s = useSession.getState();
    if (s.stage === 'landing') {
      const el = document.getElementById('hero-hole');
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return;
      const diameter = Math.min(r.width, r.height);
      setLayout({
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        diameter,
        overlay: true,
        variant: 'landing',
      });
    } else {
      setLayout(computeWorkspaceHole(window.innerWidth, window.innerHeight, workspaceHoleMode(s.phase)));
    }
  }, []);

  // Keep the scene aligned with the hero spacer, viewport and workspace mode.
  useEffect(() => {
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    ro?.observe(document.body);
    const settle = window.setTimeout(schedule, 350);
    void document.fonts?.ready.then(schedule).catch(() => {});
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settle);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
    };
  }, [measure, stage, phase]);

  // Respect the OS reduced-motion preference for the whole session.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => useSession.getState().setReducedMotion(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // Global drag & drop: dropped photographs are read locally, never uploaded.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = filesFromDrop(e);
      if (files.length > 0) void importFiles(files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <div className={`app app--${stage}`}>
      <a className="skip-link" href={stage === 'landing' ? '#top' : '#main-content'}>
        Skip to content
      </a>

      <OrbitalStage layout={layout} still={reducedMotion} />

      {stage === 'landing' ? (
        <div className="site">
          <div className="site__atmos" aria-hidden="true" />
          <Header />
          <Landing />
          <Footer />
        </div>
      ) : (
        <Workspace />
      )}

      {dragging && (
        <div className="drop-veil" role="presentation">
          <div className="drop-veil__card">
            <span className="drop-veil__icon" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                <path d="M14 4v14M8 12l6 6 6-6" stroke="var(--gold)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 22h20" stroke="var(--gold)" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </span>
            <p className="drop-veil__title">Drop photographs to add them</p>
            <p className="drop-veil__text">They are read right here in this tab. Nothing is uploaded.</p>
          </div>
        </div>
      )}

      <Toaster />
    </div>
  );
}
