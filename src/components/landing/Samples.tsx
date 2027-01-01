import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Folder, FolderOpen, RotateCcw, Maximize2 } from 'lucide-react';
import { groups, folders, album } from '@/features/album';
import { Modal } from '../ui/Modal';
import { useSession } from '@/store/session';
import { sound } from '@/audio/soundEngine';

type Shot = (typeof album)[number];
export function Photo({ shot, full = false }: { shot: Shot; full?: boolean }) {
  const base = '/diary/' + shot.id;
  return (
    <img
      loading={full ? 'eager' : 'lazy'}
      decoding="async"
      width={shot.width}
      height={shot.height}
      style={{ objectPosition: shot.focus }}
      alt={full ? shot.alt : ''}
      src={base + (full ? '' : '-sm') + '.webp'}
    />
  );
}
export function Stack({ shots }: { shots: Shot[] }) {
  return (
    <span className="prints">
      {shots.slice(0, 3).map((p) => (
        <Photo key={p.id} shot={p} />
      ))}
    </span>
  );
}
function Credit({ shot }: { shot: Shot }) {
  return (
    <div className="credit">
      <a href={shot.source} target="_blank" rel="noreferrer">
        {shot.title}
      </a>{' '}
      · {shot.creator} ·{' '}
      <a href={shot.license} target="_blank" rel="noreferrer">
        {shot.credit.slice(shot.creator.length + 3)}
      </a>
    </div>
  );
}
export function Credits() {
  const [open, set] = useState(false);
  return (
    <>
      <button className="text" onClick={() => set(true)}>
        Photo credits
      </button>
      {open && (
        <Modal title="Himachal photo credits" onClose={() => set(false)}>
          <p>
            Curated from Wikimedia Commons. We resized the photos for the web and cropped the grid previews. Each
            display copy retains the licence linked below.
          </p>
          <ol>
            {album.map((p) => (
              <li key={p.id}>
                <Credit shot={p} />
              </li>
            ))}
          </ol>
        </Modal>
      )}
    </>
  );
}
function useSheetSize() {
  const [size, set] = useState(() => (innerWidth <= 800 ? 9 : 12));
  useEffect(() => {
    const query = matchMedia('(max-width:800px)');
    const resize = () => set(query.matches ? 9 : 12);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  return size;
}
export function Trip() {
  const size = useSheetSize();
  const [index, select] = useState(0);
  const [start, setStart] = useState(0);
  const [view, show] = useState(false);
  const [folder, inspect] = useState(-1);
  const [serial, bump] = useState(0);
  const paused = useSession((s) => s.reducedMotion || !s.animate);
  const board = useRef<HTMLDivElement>(null),
    line = useRef<SVGPathElement>(null);
  const timers = useRef<number[]>([]);
  const touch = useRef(0);
  const cancel = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => cancel, []);
  useEffect(() => {
    if (paused) cancel();
  }, [paused]);
  const page = Math.floor((index >= 0 ? index : start) / size) * size;
  const sheet = album.slice(page, page + size);
  const active = album[index];
  const route = (i: number) => {
    select(i);
    setStart(Math.max(0, i));
    bump((n) => n + 1);
    if (paused && i >= 0) sound.paper();
  };
  function choose(i: number) {
    cancel();
    route(i);
  }
  const turn = (n: number) => {
    const next = page + n * size;
    if (next < 0 || next >= album.length) return;
    cancel();
    setStart(next);
    select(index === -1 ? -1 : next);
  };
  const replay = () => {
    cancel();
    if (paused) {
      route(page);
      return;
    }
    const path = Array.from(new Set([0, Math.floor(sheet.length / 2), sheet.length - 1]));
    route(page + path[0]);
    timers.current = path.slice(1).map((n, i) => window.setTimeout(() => route(page + n), 900 * (i + 1)));
  };
  useLayoutEffect(() => {
    if (!active || paused || !serial) return;
    const parent = board.current!,
      path = line.current!;
    const measure = () => {
      const from = parent.querySelector('.roll [aria-pressed=true]')!;
      const to = parent.querySelector(size === 9 ? '.receipt .prints' : '.selected .prints')!;
      if (!from || !to) return;
      const bounds = parent.getBoundingClientRect(),
        a = from.getBoundingClientRect(),
        b = to.getBoundingClientRect();
      const vertical = size === 9;
      const x = (vertical ? a.left + a.width / 2 : a.right) - bounds.left;
      const y = (vertical ? a.bottom : a.top + a.height / 2) - bounds.top;
      const X = b.left + b.width * 0.35 - bounds.left,
        Y = b.top + b.height * 0.5 - bounds.top;
      const m = (x + X) / 2,
        n = (y + Y) / 2;
      path.setAttribute(
        'd',
        vertical ? `M${x} ${y} C${x} ${n} ${X} ${n} ${X} ${Y}` : `M${x} ${y} C${m} ${y} ${m} ${Y} ${X} ${Y}`,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    const anim = path.animate(
      [
        { strokeDashoffset: 1, opacity: 1 },
        { strokeDashoffset: 0, opacity: 1, offset: 0.73 },
        { strokeDashoffset: 0, opacity: 0 },
      ],
      { duration: 650 },
    );
    const arrival = setTimeout(() => {
      sound.paper();
      parent
        .querySelector('.selected .prints')
        ?.animate([{ translate: '0 -3px' }, { translate: '0 0' }], { duration: 190 });
    }, 480);
    return () => {
      anim.cancel();
      clearTimeout(arrival);
      observer.disconnect();
    };
  }, [active, paused, serial, size]);
  const mates = active ? folders[active.folder] : [];
  const inspectList = folder < 0 ? album : folders[folder];
  const [viewerIndex, setViewer] = useState(0);
  const current = inspectList[viewerIndex];
  const move = (by: number) => setViewer((viewerIndex + by + inspectList.length) % inspectList.length);
  const close = () => {
    show(false);
    inspect(-1);
  };
  return (
    <section
      id="example"
      onPointerDown={cancel}
      onKeyDown={(e) => {
        cancel();
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          const by = e.key === 'ArrowRight' ? 1 : -1;
          if (view) move(by);
          else if (folder < 0) turn(by);
        }
      }}
    >
      <div className="section-heading">
        <div>
          <h2>Himachal, in {album.length} photos.</h2>
          <p>Pick a photo and follow it to its folder.</p>
        </div>
        <div className="tools">
          <small>Sample photo diary · Himachal Pradesh</small>
          <div className="row">
            <div className="switcher">
              <button
                aria-pressed={!active}
                onClick={() => {
                  cancel();
                  select(-1);
                  setStart(page);
                }}
              >
                Before
              </button>
              <button aria-pressed={!!active} onClick={() => choose(active ? index : page)}>
                After
              </button>
            </div>
            <button className="text" onClick={replay}>
              <RotateCcw />
              Replay
            </button>
          </div>
        </div>
      </div>
      <div className="grid trip" ref={board}>
        <div
          className="roll"
          onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            const delta = e.changedTouches[0].clientX - touch.current;
            if (Math.abs(delta) > 60) turn(-Math.sign(delta));
          }}
        >
          {sheet.map((p, i) => (
            <button key={p.id} aria-pressed={active === p} aria-label={p.alt} onClick={() => choose(page + i)}>
              <Photo shot={p} />
              {active === p && (
                <span>
                  <Check />
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="receipt" role="status">
          {active ? (
            <>
              <Stack shots={[active]} />
              <span>
                Photo {index + 1} of {album.length} · {groups[active.folder]} · {mates.length} photos
                <span className="sr">{active.alt}</span>
              </span>
            </>
          ) : (
            'Choose a photo to see its folder.'
          )}
        </div>
        <div className="outputs">
          {folders.map((shots, i) => {
            const selected = active?.folder === i;
            return (
              <button
                key={i}
                className={selected ? 'selected' : ''}
                aria-pressed={selected}
                onClick={() => {
                  cancel();
                  inspect(i);
                }}
              >
                <Stack shots={selected ? [active, ...shots.filter((p) => p !== active)] : shots} />
                <span>
                  <strong>{groups[i]}</strong>
                  <small>{shots.length} photos</small>
                </span>
                {selected ? <FolderOpen /> : <Folder />}
              </button>
            );
          })}
        </div>
        <svg className="trace" aria-hidden="true">
          <path ref={line} pathLength="1" strokeDasharray="1" opacity="0" />
        </svg>
      </div>
      <div className="sheet-nav between">
        <div className="row">
          <button className="icon" aria-label="Previous sheet" disabled={!page} onClick={() => turn(-1)}>
            <ChevronLeft />
          </button>
          {page + 1}–{page + sheet.length} of {album.length}
          <button
            className="icon"
            aria-label="Next sheet"
            disabled={page + size >= album.length}
            onClick={() => turn(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <button
          className="text"
          disabled={!active}
          onClick={() => {
            cancel();
            setViewer(index);
            show(true);
          }}
        >
          <Maximize2 /> View photo
        </button>
      </div>
      {(view || folder >= 0) && (
        <Modal
          onClose={close}
          title={view ? current.caption : groups[folder]}
          eyebrow={view ? current.location : 'Himachal'}
          size="lg"
        >
          {view ? (
            <div className="viewer">
              <Photo shot={current} full />
              <Credit shot={current} />
            </div>
          ) : (
            <div className="members">
              {inspectList.map((p, i) => (
                <button
                  key={p.id}
                  aria-label={p.alt}
                  onClick={() => {
                    setViewer(i);
                    show(true);
                  }}
                >
                  <Photo shot={p} />
                </button>
              ))}
            </div>
          )}
          {view && (
            <div className="between">
              <button className="icon" aria-label="Previous photo" onClick={() => move(-1)}>
                <ChevronLeft />
              </button>
              {folder >= 0 ? (
                <button className="text" onClick={() => show(false)}>
                  Back to folder
                </button>
              ) : (
                <button
                  className="text"
                  onClick={() => {
                    close();
                    choose(viewerIndex);
                  }}
                >
                  Show in diary
                </button>
              )}
              <button className="icon" aria-label="Next photo" onClick={() => move(1)}>
                <ChevronRight />
              </button>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}
