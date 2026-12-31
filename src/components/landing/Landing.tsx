import { useState } from 'react';
import { Images, Cpu, Archive, ArrowRight, RotateCcw } from 'lucide-react';
import { Header, Links } from '../layout/Header';
import { Hero, SelectPhotos } from './Hero';
import { Logo } from '../brand/Logo';
import { Trip, Workflow, Tools, Uses, Comparison } from './Samples';
import { replayIntro } from '@/animation/intro';

const questions = [
  [
    'Do my photos leave my device?',
    'Converged reads your selection in this browser and runs the organiser here. It downloads the tools it needs without uploading your photos or their details.',
  ],
  [
    'Will anything change in my original gallery?',
    'No. Moving or excluding a photo changes the organised copy. Your original files stay where they are.',
  ],
  [
    'How are duplicates and similar photos handled?',
    'Exact matches have identical file contents. Extra copies are excluded from the ZIP by default. Pick a different copy to keep or include them all. Similar photos are suggestions and stay in the download unless you exclude them.',
  ],
  [
    'Can I change the suggested folders?',
    'Yes. Create, rename or merge folders, change a cover or move individual photos. You can undo folder changes during the session.',
  ],
  [
    'Which formats can I select?',
    'Choose JPEG, PNG, WebP or AVIF files your browser can decode. Convert HEIC and HEIF photos to JPEG first.',
  ],
  [
    'Do I need an internet connection?',
    'Connect to open the app and load the recognition model. If it can’t load, the organiser uses simpler image cues. The ZIP is built on your device.',
  ],
  [
    'Where do my folders go when I close the tab?',
    'The temporary collection is cleared. Download your ZIP first, then look in the download location you chose in your browser.',
  ],
];
function Question({ question, index }: { question: string[]; index: number }) {
  const [open, toggle] = useState(() => !index && matchMedia('(min-width: 901px)').matches);
  return (
    <div className="question">
      <button aria-expanded={open} aria-controls={'answer' + index} onClick={() => toggle(!open)}>
        {question[0]}
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      <div id={'answer' + index} aria-hidden={!open}>
        <div>
          <p>{question[1]}</p>
        </div>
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
          <Trip />
          <Workflow />
          <Tools />
          <Uses />
          <Comparison />
          <section className="grid split privacy" id="privacy">
            <h2>What happens to your photos?</h2>
            <div>
              <div className="route">
                <span>
                  <Images />
                  Your files
                </span>
                <ArrowRight />
                <span>
                  <Cpu />
                  This device
                </span>
                <ArrowRight />
                <span>
                  <Archive />
                  Organised ZIP
                </span>
              </div>
              <p>
                Converged sorts the files you choose in this tab. Your browser downloads the recognition model when
                needed. Save an organised copy before you close the tab or clear your collection.
              </p>
              <details>
                <summary>Privacy and storage details</summary>
                <p>
                  Local workers read each file and any available capture date, camera or location data. Previews, file
                  names, fingerprints, visual features and edits stay in memory. Converged doesn’t send them to a server
                  or store a photo library in your browser.
                </p>
                <p>
                  Clearing the collection releases previews and session data. Closing the tab ends the session. Your
                  browser may cache the app, sample images and model. A tab session flag remembers the intro.
                </p>
                <p>
                  The ZIP contains copies with original quality and metadata by default. You can strip JPEG metadata on
                  export. Supported browsers can also save copies directly to a new folder. Converged doesn’t edit the
                  originals or remove your downloads.
                </p>
              </details>
            </div>
          </section>
          <section className="grid split" id="faq">
            <h2>Before you begin</h2>
            <div>
              {questions.map((q, i) => (
                <Question key={i} question={q} index={i} />
              ))}
            </div>
          </section>
        </div>
        <section className="closing">
          <h2>Less searching. More remembering.</h2>
          <SelectPhotos />
        </section>
      </main>
      <footer className="base">
        <div>
          <div>
            <a href="#top">
              <Logo />
            </a>
            <p>Organise your photos on your device.</p>
          </div>
          <nav aria-label="Footer">
            <Links />
          </nav>
        </div>
        <div>
          <small>© {new Date().getFullYear()} Converged</small>
          <button className="text replay-intro" onClick={replayIntro}>
            <RotateCcw />
            Replay intro
          </button>
        </div>
      </footer>
    </div>
  );
}
