import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useSession } from '@/store/session';
import { groups, folders } from '@/features/album';
import { Photo, Stack } from './Samples';

const stages = [
  ['Choose photos', 'Select a few favourites or the whole trip.'],
  ['Sort automatically', 'Converged groups related shots into folders.'],
  ['Review the results', 'Move a photo or choose which copies to keep.'],
  ['Download your folders', 'Save the organised photos in one ZIP file.'],
];
const pair = folders[1].filter((s) => s.id === 'hp-15' || s.id === 'hp-16');
const mountains = folders[0].slice(0, 2);
function Archive() {
  return (
    <div className="archive">
      <svg viewBox="0 0 164 108" aria-hidden="true">
        <path fill="#ae6036" d="M3 21Q3 14 11 14H57L70 24H151Q161 24 161 34V99H3Z" />
        <path fill="#e69458" d="M10 34H25V28H64V34H146V96H10Z" />
        <path fill="#f8bf8c" d="M16 44H83V36H135V44H154V99H16Z" />
      </svg>
      <Photo shot={mountains[0]} />
      <Photo shot={pair[0]} />
      <svg viewBox="0 0 164 108" aria-hidden="true">
        <path fill="#f5ae73" d="M1 56Q1 50 7 50H157Q163 50 163 56L160 100Q160 107 152 107H12Q4 107 4 100Z" />
        <path d="M136 50V107" stroke="#663213" strokeWidth="8" strokeDasharray="2 2" />
        <path fill="#502a15" d="M130 54H142L144 71H128Z" />
        <path d="M133 67H139" stroke="#f5ae73" strokeWidth="3" />
      </svg>
      <b>Himachal.zip</b>
    </div>
  );
}
export function Workflow() {
  const strip = useRef<HTMLOListElement>(null);
  const [step, set] = useState(0);
  const paused = useSession((s) => s.reducedMotion || !s.animate);
  const replay = () => {
    const el = strip.current!;
    el.classList.remove('playing');
    void el.offsetWidth;
    el.classList.add('playing');
  };
  useEffect(() => {
    const el = strip.current!;
    if (paused || innerWidth <= 600) {
      el.classList.remove('playing');
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          replay();
        }
      },
      { threshold: 0.22 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [paused]);
  const go = (i: number) => {
    const list = strip.current!;
    const item = list.children[i] as HTMLElement;
    if (item) list.scrollTo({ left: item.offsetLeft, behavior: paused ? 'instant' : 'smooth' });
  };
  return (
    <section id="how">
      <h2>How your photos get sorted</h2>
      <p>Pick a batch. Converged groups it for you. You get the final say before you download.</p>
      <ol
        ref={strip}
        tabIndex={0}
        aria-label="Sorting steps"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            go(step + (e.key === 'ArrowRight' ? 1 : -1));
          }
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          el.classList.remove('playing');
          set(Math.min(3, Math.round(el.scrollLeft / Math.max(1, (el.children[1] as HTMLElement).offsetLeft))));
        }}
      >
        {stages.map(([title, copy], i) => (
          <li key={title} style={{ animationDelay: i * 0.68 + 's' }}>
            <div className="illustration" aria-hidden="true">
              {!i && (
                <div className="contact">
                  {[...pair, ...mountains].map((s) => (
                    <Photo shot={s} key={s.id} />
                  ))}
                  <Check />
                </div>
              )}
              {i === 1 && (
                <div className="batches">
                  {[pair, mountains].map((list) => (
                    <div key={list[0].id}>
                      <Stack shots={list} />
                      {groups[list[0].folder]}
                    </div>
                  ))}
                </div>
              )}
              {i === 2 && (
                <div className="review-pair">
                  {pair.map((s) => (
                    <Photo key={s.id} shot={s} />
                  ))}
                  <Check />
                </div>
              )}
              {i === 3 && <Archive />}
              {i < 3 && (
                <span className="handoff">
                  <Photo shot={pair[0]} />
                </span>
              )}
            </div>
            <small>0{i + 1}</small>
            <h3>{title}</h3>
            <p>{copy}</p>
          </li>
        ))}
      </ol>
      <div className="step-controls">
        <button className="icon" aria-label="Previous step" disabled={step === 0} onClick={() => go(step - 1)}>
          <ChevronLeft />
        </button>
        Step {step + 1} of 4
        <button className="icon" aria-label="Next step" disabled={step === 3} onClick={() => go(step + 1)}>
          <ChevronRight />
        </button>
      </div>
      {!paused && (
        <button className="text restart" onClick={replay}>
          <RotateCcw />
          Replay steps
        </button>
      )}
    </section>
  );
}
