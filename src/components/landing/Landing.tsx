import { useState } from 'react';
import { Check, FolderOpen, RotateCcw } from 'lucide-react';
import { Header } from '../layout/Header';
import { Hero, SelectPhotos } from './Hero';
import { Logo } from '../brand/Logo';
import { groups, folders } from '@/features/album';
import { Trip, Credits, Stack, Photo } from './Samples';
import { Workflow } from './Workflow';
import { replayIntro } from '@/animation/intro';
import { sound } from '@/audio/soundEngine';
import { useSession } from '@/store/session';

const questions = [
  [
    'Will anything change in my camera roll?',
    'No. Converged reads the files you choose and puts copies in your ZIP. Moving or excluding a photo here leaves the original in place.',
  ],
  [
    'Which photo formats can I use?',
    'Choose JPEG, PNG, WebP or AVIF files your browser can open. For HEIC, HEIF or another unsupported format, export a JPEG or PNG copy first.',
  ],
  [
    'Can I change where a photo goes?',
    'Yes. Open a folder, select a photo and move it to another folder. Use the folder menu to rename it, or Undo to reverse a change.',
  ],
  [
    'What happens to duplicate photos?',
    'By default, one copy of each identical file goes into the ZIP. Choose a different keeper in duplicate review or switch off “Leave duplicate copies out” before downloading. Similar shots stay in unless you exclude them.',
  ],
  [
    'Do I need an internet connection?',
    'Connect to load the app and download the sorting model. Processing runs on your device, but your browser may need to fetch those files again.',
  ],
  [
    'Can I sort a large camera roll at once?',
    'It depends on the memory and speed of your device. Start with a day or an album, especially on a phone, and save each ZIP before clearing the collection.',
  ],
  [
    'Where do I find my folders afterwards?',
    'Download your ZIP before closing or reloading the tab. Look in Downloads or the location you chose, then open it in Files on your phone or use Extract All on Windows. On a Mac, double-click the ZIP.',
  ],
];
const adventure = folders[1];
const raft = adventure.find((p) => p.id === 'hp-15')!;
const strip = [
  adventure.find((p) => p.id === 'hp-18')!,
  raft,
  adventure.find((p) => p.id === 'hp-51')!,
  adventure.find((p) => p.id === 'hp-22')!,
];
const label = groups[raft.folder];
function Retrieval() {
  const [open, toggle] = useState(false);
  const [current, pick] = useState<typeof raft>();
  function change() {
    sound.paper();
    if (current) pick(undefined);
    else toggle(!open);
  }
  return (
    <section className="moment retrieve">
      <div>
        <h2>Where’s that rafting photo?</h2>
        <p>You remember the river. You probably don’t remember the filename.</p>
        <button onClick={change} aria-expanded={open}>
          <FolderOpen />
          {current ? 'Back to folder' : (open ? 'Close ' : 'Open ') + label}
        </button>
      </div>
      <div className="find">
        {current ? (
          <figure>
            <Photo shot={current} full />
            <figcaption>
              <strong>Himachal / {label}</strong> · {current.caption}, {current.location}
            </figcaption>
          </figure>
        ) : open ? (
          <div className="unfold">
            {strip.map((p) => (
              <button
                key={p.id}
                aria-label={p.alt}
                onClick={() => {
                  pick(p);
                  sound.tick();
                }}
              >
                <Photo shot={p} />
              </button>
            ))}
          </div>
        ) : (
          <button className="stack-open" aria-label={'Browse ' + label} onClick={change}>
            <Stack shots={[raft, strip[0], strip[2]]} />
          </button>
        )}
      </div>
    </section>
  );
}
const pilots = ['hp-19', 'hp-18'].map((id) => adventure.find((p) => p.id === id)!);
function Diptych() {
  const [choice, set] = useState<'both' | 'choose' | number>('both');
  const decide = (value: typeof choice, undo = false) => {
    set(value);
    sound.edit(undo);
  };
  return (
    <section className="moment diptych">
      <div>
        <h2>Would you keep both?</h2>
        <p>Two photos can look almost identical and still catch different moments.</p>
        <div className="row choices">
          <button aria-pressed={choice === 'both'} onClick={() => decide('both')}>
            Keep both
          </button>
          {typeof choice === 'number' ? (
            <button onClick={() => decide('both', true)}>
              <RotateCcw />
              Undo
            </button>
          ) : (
            <button aria-pressed={choice === 'choose'} onClick={() => decide('choose')}>
              Choose one
            </button>
          )}
          <span role="status">
            {choice === 'both' ? 'Both included' : choice === 'choose' ? 'Pick a photo' : '1 included'}
          </span>
        </div>
        <small>
          The ZIP leaves out extra copies of identical files by default. Different shots stay in unless you exclude
          them.
        </small>
      </div>
      <figure>
        <div className="pair">
          {pilots.map((p, i) => (
            <button
              aria-label={'Keep ' + p.alt}
              key={p.id}
              onClick={() => decide(i)}
              aria-pressed={choice === 'both' || choice === i}
            >
              <Photo shot={p} />
              {(choice === 'both' || choice === i) && <Check />}
            </button>
          ))}
        </div>
        <figcaption>Bir Billing · At the launch site and above the valley</figcaption>
      </figure>
    </section>
  );
}
function Privacy() {
  return (
    <section className="privacy" id="privacy">
      <svg viewBox="0 0 112 90" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
        <rect x="3" y="6" width="106" height="78" rx="8" />
        <path d="M3 23H109M13 15h1m6 0h1m6 0h1" />
        <g transform="rotate(-7 56 54)">
          <rect x="31" y="34" width="50" height="39" rx="4" />
          <circle cx="67" cy="45" r="4" />
          <path d="M31 63l16-16 14 15 7-7 13 14" />
        </g>
      </svg>
      <div>
        <h2>Your photos stay on your device.</h2>
        <p>Converged does the sorting in your browser. You choose what to download.</p>
        <details>
          <summary>See how your files are handled</summary>
          <p>
            Your browser downloads a vision model from this site. It reads the photos you select locally and keeps the
            collection, previews and edits in this tab. Use Clear collection to remove them, or reload or close the tab.
          </p>
          <p>
            Saved ZIPs stay on your device. Your browser may cache the app and model and remember your sound preference.
            This tab remembers whether you’ve seen the intro.
          </p>
        </details>
      </div>
    </section>
  );
}
export function Landing() {
  const replay = useSession((s) => !s.reducedMotion);
  const paused = useSession((s) => s.reducedMotion || !s.animate);
  return (
    <div id="top" data-paused={paused}>
      <Header />
      <main id="main-content" tabIndex={-1}>
        <Hero />
        <div className="below">
          <Trip />
          <Workflow />
          <Retrieval />
          <Diptych />
          <Privacy />
          <section id="faq">
            <small>FAQ</small>
            <h2>Before you choose your photos</h2>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </section>
          <section className="close-invite">
            <h2>
              Less Searching, <span>More Remembering</span>
            </h2>
            <SelectPhotos />
          </section>
        </div>
      </main>
      <footer className="base">
        <a href="#top">
          <Logo />
        </a>
        <div>
          <a href="#privacy">Privacy</a>
          <a href="#faq">FAQ</a>
          <Credits />
          {replay && (
            <button className="text replay-intro" onClick={replayIntro}>
              <RotateCcw />
              Replay intro
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
