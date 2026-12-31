import { useEffect, useLayoutEffect, useState } from 'react';
import { OrbitalStage } from '@/components/graphics/OrbitalStage';
import { Landing } from '@/components/landing/Landing';
import { Toaster } from '@/components/ui/Toaster';
import { Modal } from '@/components/ui/Modal';
import { Workspace } from '@/components/workspace/Workspace';
import { filesFromDrop } from '@/features/import/picker';
import { clearSession, importFiles, skipAnimation, isActivePhase } from '@/features/sorting/sessionController';
import { needsWarning, useSession } from '@/store/session';

export function App() {
  const stage = useSession((s) => s.stage);
  const phase = useSession((s) => s.phase);
  const pending = useSession((s) => s.pendingFiles);
  const demo = useSession((s) => s.demoLoaded);
  const [drag, setDrag] = useState(false);
  const dismiss = () => useSession.setState({ pendingFiles: [] });
  const view =
    stage === 'landing'
      ? 'home'
      : isActivePhase(phase)
        ? 'sorting'
        : phase === 'complete' || phase === 'exporting'
          ? 'results'
          : 'prepare';
  useLayoutEffect(() => {
    if (view !== 'home' || !location.hash) window.scrollTo({ top: 0, behavior: 'instant' });
    if (view !== 'home' || document.activeElement !== document.body)
      document.querySelector('main')?.focus({ preventScroll: true });
    if (view === 'home' && location.hash)
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
  }, [view]);
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => {
      useSession.getState().setReducedMotion(mq.matches);
      if (mq.matches) skipAnimation();
    };
    motion();
    const leave = (e: BeforeUnloadEvent) => {
      const s = useSession.getState();
      if (needsWarning(s)) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const stop = () => {
      setDrag(false);
      delete document.body.dataset.drag;
    };
    const cancelDrag = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop();
    };
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      if (document.querySelector('dialog[open]') || isActivePhase(useSession.getState().phase)) {
        e.dataTransfer.dropEffect = 'none';
        return;
      }
      if (
        e.dataTransfer.items.length &&
        !Array.from(e.dataTransfer.items).some(
          (item) => item.kind === 'file' && (!item.type || /^image\/(jpeg|png|webp|avif)$/.test(item.type)),
        )
      ) {
        e.dataTransfer.dropEffect = 'none';
        stop();
        return;
      }
      e.dataTransfer.dropEffect = 'copy';
      document.body.dataset.drag = 'true';
      setDrag(true);
    };
    const out = (e: DragEvent) => {
      if (!e.relatedTarget) stop();
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      stop();
      if (document.querySelector('dialog[open]') || isActivePhase(useSession.getState().phase)) return;
      const files = filesFromDrop(e);
      if (files.length) void importFiles(files);
    };
    mq.addEventListener('change', motion);
    window.addEventListener('beforeunload', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', out);
    window.addEventListener('drop', drop);
    window.addEventListener('dragend', stop);
    window.addEventListener('blur', stop);
    window.addEventListener('keydown', cancelDrag);
    return () => {
      mq.removeEventListener('change', motion);
      window.removeEventListener('beforeunload', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', out);
      window.removeEventListener('drop', drop);
      window.removeEventListener('dragend', stop);
      window.removeEventListener('blur', stop);
      window.removeEventListener('keydown', cancelDrag);
    };
  }, []);
  return (
    <>
      <a href="#main-content" className="skip">
        Skip to content
      </a>
      <OrbitalStage />
      {stage === 'landing' ? <Landing /> : <Workspace />}
      {drag && (
        <div className="drop" role="status">
          <strong>Drop photos to organise</strong>
        </div>
      )}
      {pending.length > 0 && (
        <Modal
          title={demo ? 'Start a personal collection?' : 'Organise again?'}
          size="md"
          onClose={dismiss}
          footer={
            <>
              <button onClick={dismiss}>{demo ? 'Continue demo' : 'Cancel'}</button>
              <button
                className="primary"
                onClick={() => {
                  dismiss();
                  if (demo) clearSession();
                  void importFiles(pending, { confirmed: true });
                }}
              >
                {demo ? 'Start with my photos' : 'Add and reorganise'}
              </button>
            </>
          }
        >
          {demo
            ? 'Your photos will open in a separate collection. The demo will close.'
            : 'Adding photos rebuilds the folders and replaces your edits and review choices. Download your current collection first if you want to keep those changes.'}
        </Modal>
      )}
      <Toaster />
    </>
  );
}
