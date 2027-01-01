import { useSession } from '@/store/session';
import { useEffect, useState } from 'react';
import { Play, LockKeyhole, ImagePlus } from 'lucide-react';
import { openPhotoPicker } from '@/features/import/picker';
import { loadDemo } from '@/features/sorting/sessionController';

export function SelectPhotos() {
  return (
    <button className="primary" onClick={() => openPhotoPicker()}>
      <ImagePlus />
      Select photos
    </button>
  );
}
export function Hero() {
  const resume = useSession((s) => s.photoOrder.length > 0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (location.hash === '#demo' && !resume) {
      history.replaceState(null, '', location.pathname);
      void loadDemo();
    }
  }, [resume]);
  return (
    <section className="hero">
      <h1>
        Where memories <span>fall into place.</span>
      </h1>
      <p>Find the shot you remember. Converged sorts your photos into folders automatically and flags duplicates.</p>
      <div className="hole" data-field aria-hidden="true" />
      <div className="actions">
        {resume ? (
          <button className="primary" onClick={() => useSession.getState().setStage('workspace')}>
            Resume collection
          </button>
        ) : (
          <SelectPhotos />
        )}
        <button
          title={resume ? 'Open the demo in a separate tab' : 'Try sorting a separate 24-photo sample'}
          disabled={loading}
          onClick={() => {
            if (resume) {
              window.open(location.pathname + '#demo', '_blank', 'noopener');
              return;
            }
            setLoading(true);
            void loadDemo().finally(() => setLoading(false));
          }}
        >
          <Play />
          {loading ? 'Opening…' : 'Try the demo'}
        </button>
      </div>
      <small>
        <LockKeyhole />
        Your originals stay untouched.
      </small>
    </section>
  );
}
