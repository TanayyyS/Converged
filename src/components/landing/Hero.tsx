import { useState } from 'react';
import { Images, Play, LockKeyhole, ChevronDown } from 'lucide-react';
import { openPhotoPicker } from '@/features/import/picker';
import { loadDemo } from '@/features/sorting/sessionController';
export function Hero() {
  const [loading, setLoading] = useState(false);
  return (
    <section className="hero">
      <h1>
        Where <em>memories</em> <span>fall into place.</span>
      </h1>
      <p>Turn your scattered photos into neatly organised folders, automatically and privately.</p>
      <button
        className="hole"
        data-field
        aria-label="Select photos or drop them here"
        onClick={() => openPhotoPicker()}
      />
      <div className="row actions">
        <button className="primary" onClick={() => openPhotoPicker()}>
          <Images />
          Select photos
        </button>
        <button
          disabled={loading}
          onClick={() => {
            setLoading(true);
            void loadDemo().finally(() => setLoading(false));
          }}
        >
          <Play />
          {loading ? 'Opening…' : 'Try demo'}
        </button>
      </div>
      <small>
        <LockKeyhole size={15} />
        Your photos stay on your device.
      </small>
      <a href="#how" aria-label="See how it works">
        <ChevronDown />
      </a>
    </section>
  );
}
