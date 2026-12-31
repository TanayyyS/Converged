import { useState } from 'react';
import { Play, LockKeyhole } from 'lucide-react';
import { openPhotoPicker } from '@/features/import/picker';
import { loadDemo } from '@/features/sorting/sessionController';

export function SelectPhotos() {
  return (
    <button className="primary" onClick={() => openPhotoPicker()}>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M13 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-7M3 17l4-4 4 4 5-6 5 6M19 2v6m-3-3h6" />
        <circle cx="9" cy="8.5" r="1.5" />
      </svg>
      Select photos
    </button>
  );
}
export function Hero() {
  const [loading, setLoading] = useState(false);
  return (
    <section className="hero">
      <h1>
        Where memories <span>fall into place.</span>
      </h1>
      <p>Converged automatically sorts your photos into folders and flags duplicates for review.</p>
      <div className="hole" data-field aria-hidden="true" />
      <div className="actions">
        <SelectPhotos />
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
        <LockKeyhole />
        Sorted on this device. Originals stay untouched.
      </small>
    </section>
  );
}
