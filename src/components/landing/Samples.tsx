import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Folder, FolderOpen, RotateCcw, Archive, ChevronDown, Undo2, ArrowRight } from 'lucide-react';
import { useSession } from '@/store/session';
import { pluralize } from '@/utilities/format';

const groups = ['Nature & Landscapes', 'People & Portraits', 'Food & Drinks', 'Streets & Cities'];
const trip = [
  ['trip', 0, 'The road between the hills'],
  ['portrait-01', 1, 'Portrait in daylight'],
  ['coffee-01', 2, 'Coffee stop'],
  ['mountains-02', 0, 'Snow on the ridge'],
  ['friends', 1, 'Friends on the hillside'],
  ['city-02', 3, 'Traffic in town'],
  ['landscape-01', 0, 'Mist in the valley'],
  ['food-02', 2, 'Breakfast bowl'],
  ['evening', 3, 'Street lights after dark'],
  ['food-01', 2, 'Dinner together'],
  ['portrait-02', 1, 'Portrait before dinner'],
  ['mountains-01', 0, 'Mountain peaks'],
] as const;
const folders = groups.map((_, i) => trip.filter((shot) => shot[1] === i));
function Photo({ id }: { id: string }) {
  return <img src={'/demo/' + id + (id === 'screenshot-01' ? '.png' : '.jpg')} alt="" loading="lazy" />;
}
function Stack({ items }: { items: string[] }) {
  return (
    <span className="prints">
      {items.slice(0, 3).map((id) => (
        <Photo key={id} id={id} />
      ))}
    </span>
  );
}

export function Trip() {
  const [chosen, pick] = useState(0),
    [after, setAfter] = useState(true),
    [round, replay] = useState(0);
  const [covers, setCovers] = useState<string[]>([]);
  const selected = trip[chosen],
    active = selected[1];
  const board = useRef<HTMLDivElement>(null),
    line = useRef<SVGPathElement>(null),
    interacted = useRef(false);
  const swept = useRef(false);
  const paused = useSession((s) => s.reducedMotion || !s.animate);
  useEffect(() => {
    if (paused || swept.current || interacted.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !interacted.current) {
          swept.current = true;
          observer.disconnect();
          replay((r) => r + 1);
        }
      },
      { threshold: 0.32 },
    );
    observer.observe(board.current!);
    return () => observer.disconnect();
  }, [paused]);
  useEffect(() => {
    if (!round || paused || interacted.current) return;
    const steps = [0, 1, 2, 5];
    interacted.current = false;
    const timers = steps.map((id, i) =>
      window.setTimeout(() => {
        if (!interacted.current) {
          setAfter(true);
          pick(id);
        }
      }, i * 720),
    );
    return () => timers.forEach(clearTimeout);
  }, [round, paused]);
  useLayoutEffect(() => {
    if (!after || paused || (!round && !interacted.current)) return;
    const parent = board.current!,
      from = parent.querySelector('[aria-pressed=true]')!,
      to = parent.querySelector('.selected .prints')!;
    const path = line.current!;
    const bounds = parent.getBoundingClientRect(),
      a = from.getBoundingClientRect(),
      b = to.getBoundingClientRect();
    const vertical = innerWidth <= 800;
    const x = (vertical ? a.left + a.width / 2 : a.right) - bounds.x,
      y = (vertical ? a.bottom : a.top + a.height / 2) - bounds.y;
    const X = b.left + b.width * 0.35 - bounds.x,
      Y = b.top + b.height * 0.5 - bounds.y;
    const m = (x + X) / 2,
      n = (y + Y) / 2;
    path.setAttribute(
      'd',
      vertical
        ? 'M' + x + ' ' + y + ' C' + x + ' ' + n + ' ' + X + ' ' + n + ' ' + X + ' ' + Y
        : 'M' + x + ' ' + y + ' C' + m + ' ' + y + ' ' + m + ' ' + Y + ' ' + X + ' ' + Y,
    );
    const anim = path.animate(
      [
        { strokeDashoffset: 1, opacity: 1 },
        { strokeDashoffset: 0, opacity: 1, offset: 0.65 },
        { strokeDashoffset: 0, opacity: 0 },
      ],
      { duration: 520 },
    );
    return () => anim.cancel();
  }, [chosen, after, paused, round]);
  function choose(id: number) {
    interacted.current = true;
    pick(id);
    setAfter(true);
    const [name, group] = trip[id];
    setCovers((old) => {
      const next = old.slice();
      next[group] = name;
      return next;
    });
  }
  return (
    <section id="example">
      <div className="section-heading">
        <div>
          <h2>One trip. {['One', 'Two', 'Three', 'Four'][folders.length - 1] ?? folders.length} folders.</h2>
          <p>Pick a photo to see where it lands.</p>
        </div>
        <div className="sample-controls">
          <small>Sample trip · Himachal Pradesh</small>
          <div className="row">
            <div className="segment">
              {['Before', 'After'].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={after === !!i}
                  onClick={() => {
                    interacted.current = true;
                    setAfter(!!i);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className="text"
              onClick={() => {
                interacted.current = false;
                setCovers([]);
                pick(0);
                setAfter(true);
                replay((r) => r + 1);
              }}
            >
              <RotateCcw />
              Replay
            </button>
          </div>
        </div>
      </div>
      <div className={'grid trip' + (after ? '' : ' before')} ref={board}>
        <div className="roll">
          {trip.map(([id, index, alt], i) => (
            <button
              key={id}
              aria-label={alt + ' → ' + groups[index]}
              aria-pressed={after && chosen === i}
              onClick={() => choose(i)}
            >
              <Photo id={id} />
              {after && chosen === i && (
                <span>
                  <Check />
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="outputs" aria-live="polite">
          {after ? (
            folders.map((shots, i) => {
              const cover = active === i ? selected[0] : (covers[i] ?? shots[0][0]);
              return (
                <div key={i} className={active === i ? 'selected' : ''}>
                  <Stack items={[cover, ...shots.map((s) => s[0]).filter((n) => n !== cover)]} />
                  <div>
                    <strong>{groups[i]}</strong>
                    <small>{pluralize(shots.length, 'photo')}</small>
                  </div>
                  {active === i ? <FolderOpen /> : <Folder />}
                </div>
              );
            })
          ) : (
            <div className="unsorted">
              <Stack items={trip.slice(0, 3).map((s) => s[0])} />
              <div>
                <strong>Camera roll</strong>
                <small>{trip.length} photos together</small>
              </div>
            </div>
          )}
        </div>
        <svg className="trace" aria-hidden="true">
          <path ref={line} pathLength="1" strokeDasharray="1" opacity="0" />
        </svg>
      </div>
    </section>
  );
}

const steps = [
  ['Select photos', 'Choose a few favourites or a whole trip.'],
  ['Organise automatically', 'Converged suggests folders and finds duplicate files.'],
  ['Review the details', 'Move a photo or choose which copies to keep.'],
  ['Download your folders', 'Save an organised ZIP and keep your originals.'],
];
export function Workflow() {
  return (
    <section id="how" className="grid split">
      <div>
        <h2>Choose the photos. We’ll group them.</h2>
        <p>Start with a handful of shots. You can always add more before you sort.</p>
      </div>
      <ol>
        {steps.map(([title, copy], i) => (
          <li key={title}>
            <span>0{i + 1}</span>
            <div>
              <h3>{title}</h3>
              <p>{copy}</p>
            </div>
            <div className={'mini step' + i} aria-hidden="true">
              {i === 0 &&
                ['mountains-01', 'friends', 'coffee-01', 'mountains-02'].map((id) => <Photo key={id} id={id} />)}
              {i === 1 && (
                <>
                  <Stack items={['mountains-01', 'mountains-02']} />
                  <Stack items={['coffee-01', 'food-01']} />
                </>
              )}
              {i === 2 && (
                <>
                  <Photo id="mountains-01" />
                  <Photo id="mountains-01" />
                  <Check />
                </>
              )}
              {i === 3 && (
                <>
                  <span>
                    <Archive />
                    Trip.zip
                  </span>
                  <span>
                    <Folder />
                    Nature &amp; Landscapes
                  </span>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Tools() {
  const [exclude, setExclude] = useState(false),
    [moved, move] = useState(-1),
    [cover, setCover] = useState(0);
  const [name, rename] = useState(groups[0]);
  const names = [name.trim() || groups[0], ...groups.slice(1)];
  const counts = folders.map((f, i) => f.length + Number(moved === i) - Number(i === 2));
  const total = trip.length + Number(!exclude);
  return (
    <section className="features">
      <h2>You decide what stays.</h2>
      <p>Try edits on the {trip.length} trip photos and one extra copy. Watch the ZIP preview update.</p>
      <div className="grid tools">
        <article>
          <h3>Spot duplicates.</h3>
          <div className="pairs">
            <div>
              <div className="pair">
                <Photo id="mountains-01" />
                <span className={exclude ? 'omitted' : ''}>
                  <Photo id="mountains-01" />
                </span>
              </div>
              <strong>Exact copy</strong>
              <button className="text" aria-pressed={exclude} onClick={() => setExclude(!exclude)}>
                {exclude ? <Undo2 /> : <Check />}
                {exclude ? 'Restore copy' : 'Exclude copy'}
              </button>
            </div>
            <div>
              <div className="pair">
                <Photo id="mountains-02" />
                <Photo id="mountains-01" />
              </div>
              <strong>Similar subjects</strong>
              <small>Review separately. Both stay.</small>
            </div>
          </div>
        </article>
        <article>
          <h3>Fix a suggestion.</h3>
          <div className="sample-move">
            <Photo id="coffee-01" />
            <div>
              <small>coffee-01.jpg</small>
              <select aria-label="Move sample photo" value={moved} onChange={(e) => move(+e.target.value)}>
                <option value={-1}>Needs review</option>
                {names.map((n, i) => (
                  <option value={i} key={i}>
                    {n}
                  </option>
                ))}
              </select>
              {moved >= 0 ? (
                <button className="text" onClick={() => move(-1)}>
                  <Undo2 />
                  Undo move
                </button>
              ) : (
                <p>Choose a folder for this café stop.</p>
              )}
            </div>
          </div>
        </article>
        <article>
          <h3>Make folders yours.</h3>
          <label className="sample-name">
            <Folder />
            <input
              aria-label="Sample folder name"
              maxLength={45}
              onChange={(e) => rename(e.target.value)}
              onBlur={() => rename(names[0])}
              value={name}
            />
          </label>
          <span className="cover-label">Choose a cover</span>
          <div className="covers">
            {folders[0].map(([id, , alt], i) => (
              <button key={id} aria-label={'Cover with ' + alt} aria-pressed={cover === i} onClick={() => setCover(i)}>
                <Photo id={id} />
                {cover === i && <Check />}
              </button>
            ))}
          </div>
        </article>
        <article>
          <h3>Know what you’ll download.</h3>
          <details className="sample-zip" open>
            <summary>
              <Archive />
              Himachal.zip <small aria-live="polite">{total} files</small>
              <ChevronDown />
            </summary>
            {names.map((n, i) => (
              <div key={i}>
                <Photo id={folders[i][i === 0 ? cover : i === 2 && moved !== 2 ? 1 : 0][0]} />
                {n}
                <small>{pluralize(counts[i], 'file')}</small>
              </div>
            ))}
            {moved < 0 && (
              <div>
                <Folder />
                Needs review<small>1 file</small>
              </div>
            )}
            {!exclude && (
              <div>
                <Folder />
                Duplicates<small>1 file</small>
              </div>
            )}
          </details>
        </article>
      </div>
    </section>
  );
}
const uses = [
  [
    'Trips',
    'Mountain views, portraits and food from one holiday.',
    ['mountains-01', 'friends', 'coffee-01', 'trip'],
    [groups[0], groups[1], groups[2]],
  ],
  [
    'Celebrations',
    'Keep group photographs together and compare similar shots before saving.',
    ['party', 'friends', 'food-01', 'flower-01'],
    ['Events & Celebrations', 'Group Photos', 'Food & Drinks'],
  ],
  [
    'Everyday photos',
    'Separate screenshots from personal photos, pets and work.',
    ['screenshot-01', 'portrait-02', 'animal-01', 'study-01'],
    ['Screenshots', 'People & Portraits', 'Animals & Pets'],
  ],
] as const;
export function Uses() {
  const [active, select] = useState(0);
  const [, caption, images, titles] = uses[active];
  return (
    <section className="uses">
      <div className="section-heading">
        <h2>What’s in your camera roll?</h2>
        <div className="segment">
          {uses.map(([title], i) => (
            <button key={i} aria-pressed={i === active} onClick={() => select(i)}>
              {title}
            </button>
          ))}
        </div>
      </div>
      <figure key={active}>
        <div>
          {images.map((id) => (
            <Photo key={id} id={id} />
          ))}
        </div>
        <figcaption aria-live="polite">
          <p>{caption}</p>
          <span>
            <Folder />
            {titles.join('  ·  ')}
          </span>
        </figcaption>
      </figure>
    </section>
  );
}
export function Comparison() {
  return (
    <section className="grid split compare-work">
      <h2>What gets automated?</h2>
      <div>
        <div>
          <h3>Converged handles</h3>
          <h3>You decide</h3>
        </div>
        {[
          ['Suggests groups by subject', 'Adjust names and move photos'],
          ['Flags identical files', 'Choose which copies to keep'],
          ['Prepares the ZIP', 'Check the contents and download'],
        ].map(([a, b]) => (
          <div key={a}>
            <span>{a}</span>
            <span>
              <ArrowRight />
              {b}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
