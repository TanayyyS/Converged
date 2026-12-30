import { useState } from 'react';
import { Folder, Images, Orbit, FolderDown, Plus } from 'lucide-react';
import { Header } from '../layout/Header';
import { Hero } from './Hero';
import { Logo } from '../brand/Logo';
import { openPhotoPicker } from '@/features/import/picker';

const questions = [
  [
    'How does Converged organise my photos?',
    'The organiser recognises subjects on your device. Smart organisation groups photos by subject and puts uncertain matches in Needs Review. You can also group by capture day or location when that information is available.',
  ],
  ['Are my photos uploaded?', 'No. Image analysis, duplicate checks and folder creation all happen in this tab.'],
  [
    'Will my originals change?',
    'Your originals stay where they are. Downloading creates organised copies, with original filenames and metadata by default.',
  ],
  [
    'How are duplicates handled?',
    'We set aside identical copies and leave them out of your download by default. You can choose a different copy or include them all. Similar shots stay in the download unless you exclude them.',
  ],
  [
    'Can I change the suggested folders?',
    'Yes. Create, rename or merge folders and move photos between them. Undo and redo are available during this session.',
  ],
  [
    'Which image formats are supported?',
    'Choose JPEG, PNG, WebP or AVIF files your browser can read. Convert HEIC and HEIF files to JPEG before importing.',
  ],
  [
    'How do I download my collection?',
    'Choose Download organised photos, check the preview and download the ZIP. Supported browsers can also save copies directly to a folder.',
  ],
  [
    'What happens when I close the tab?',
    'Your temporary collection and edits are cleared. Download a copy first to keep your organised folders. Your browser may cache the app and its recognition model.',
  ],
];
const samples = [
  ['Nature & Landscapes', 'landscape-01', 'mountains-01', 'mountains-02'],
  ['Food & Drinks', 'food-01', 'coffee-01', 'food-02'],
  ['People & Portraits', 'portrait-01', 'portrait-02'],
];
function Example() {
  const [sorted, setSorted] = useState(false);
  return (
    <div className="example">
      <div className="row between">
        <h3>Sample photos</h3>
        <div className="row tabs">
          {['Before', 'After'].map((text, i) => (
            <button key={text} aria-pressed={sorted === Boolean(i)} onClick={() => setSorted(Boolean(i))}>
              {text}
            </button>
          ))}
        </div>
      </div>
      <div className={'samples ' + (sorted ? 'sorted' : '')}>
        {samples.map(([label, ...names]) => (
          <div key={label}>
            <span>
              <Folder />
              {label}
            </span>
            {names.map((name, i) => (
              <img
                key={name}
                alt=""
                loading="lazy"
                src={'/demo/' + name + '.jpg'}
                style={{ left: 12 + i * 25 + '%', rotate: (i - 1) * 8 + 'deg' }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
export function Landing() {
  return (
    <div id="top">
      <Header />
      <main id="main-content" tabIndex={-1}>
        <Hero />
        <div className="below">
          <section id="how">
            <h2>A little order for every memory.</h2>
            <div className="steps">
              <div>
                <Images />
                <h3>Select your photos</h3>
                <p>Choose the photos you want to organise.</p>
              </div>
              <div>
                <Orbit />
                <h3>Let them converge</h3>
                <p>Converged groups your photos and identifies duplicates.</p>
              </div>
              <div>
                <FolderDown />
                <h3>Take your folders with you</h3>
                <p>Review, adjust and download your organised collection.</p>
              </div>
            </div>
            <Example />
          </section>
          <section id="privacy" className="split">
            <h2>Your memories belong to you.</h2>
            <div>
              <p>
                Converged reads your photos in this browser. Images, filenames and location data stay on your device.
              </p>
              <p>
                You’ll need a connection to load the app and its recognition model the first time, or if they’re no
                longer cached. Once loaded, sorting runs locally.
              </p>
              <p>
                Download your folders before you clear the collection or close the tab. The app keeps no library of your
                photos.
              </p>
            </div>
          </section>
          <section id="faq" className="split">
            <h2>Questions, answered.</h2>
            <div>
              {questions.map(([q, a]) => (
                <details key={q}>
                  <summary>
                    {q}
                    <Plus />
                  </summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </section>
          <section className="final">
            <h2>Less searching. More remembering.</h2>
            <button className="primary" onClick={() => openPhotoPicker()}>
              <Images />
              Select photos
            </button>
          </section>
        </div>
      </main>
      <footer className="wrap base">
        <a href="#top">
          <Logo />
        </a>
        <a href="#privacy">Privacy</a>
        <a href="#faq">FAQ</a>
        <a href="/demo/ATTRIBUTION.md">Photo credits</a>
        <small>© {new Date().getFullYear()} Converged</small>
      </footer>
    </div>
  );
}
