import type { ReactNode } from 'react';

function ChooseArt() {
  return (
    <svg viewBox="0 0 260 150" className="step-art" role="img" aria-label="Photographs being chosen and falling toward an open folder">
      <defs>
        <linearGradient id="art-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f5dfae" />
          <stop offset="1" stopColor="#c5a46b" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="#3a3428" strokeWidth="1">
        <ellipse cx="130" cy="128" rx="96" ry="12" />
      </g>
      <g transform="translate(44 88) rotate(-8)">
        <rect x="0" y="8" width="66" height="44" rx="8" fill="#121116" stroke="#5b4f3a" />
        <circle cx="18" cy="24" r="5" fill="none" stroke="url(#art-gold)" strokeWidth="1.4" />
        <path d="M4 46 L24 30 L38 42 L48 34 L64 46" fill="none" stroke="url(#art-gold)" strokeWidth="1.4" strokeLinejoin="round" />
      </g>
      <g transform="translate(152 86) rotate(7)">
        <rect x="0" y="8" width="66" height="44" rx="8" fill="#121116" stroke="#5b4f3a" />
        <path d="M10 36 q12 -22 24 -8 q8 8 22 -4" fill="none" stroke="url(#art-gold)" strokeWidth="1.4" />
        <circle cx="50" cy="20" r="4.5" fill="none" stroke="url(#art-gold)" strokeWidth="1.4" />
      </g>
      <g transform="translate(96 40) rotate(-2)">
        <rect x="0" y="0" width="68" height="46" rx="8" fill="#17151b" stroke="url(#art-gold)" strokeWidth="1.5" />
        <circle cx="20" cy="17" r="6" fill="none" stroke="#e8c98e" strokeWidth="1.5" />
        <path d="M4 40 L26 24 L42 36 L52 28 L66 40" fill="none" stroke="#e8c98e" strokeWidth="1.5" strokeLinejoin="round" />
      </g>
      <path d="M130 84v24" stroke="#e8c98e" strokeWidth="1.2" strokeDasharray="2 5" strokeLinecap="round" />
      <path d="M124 102l6 7 6-7" fill="none" stroke="#e8c98e" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <g transform="translate(186 28)">
        <path d="M0 4 h7 l3 4 h9 v9 h-19 z" fill="none" stroke="#e8c98e" strokeWidth="1.3" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

function OrbitArt() {
  return (
    <svg viewBox="0 0 260 150" className="step-art" role="img" aria-label="Thumbnails orbiting a black hole">
      <defs>
        <radialGradient id="art-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#e8c98e" stopOpacity="0.35" />
          <stop offset="1" stopColor="#e8c98e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="130" cy="76" r="56" fill="url(#art-glow)" />
      <g fill="none" stroke="#3d372c" strokeWidth="1">
        <ellipse cx="130" cy="76" rx="104" ry="34" transform="rotate(-14 130 76)" />
        <ellipse cx="130" cy="76" rx="88" ry="26" transform="rotate(18 130 76)" />
        <ellipse cx="130" cy="76" rx="72" ry="22" transform="rotate(-6 130 76)" />
      </g>
      <circle cx="130" cy="76" r="26" fill="url(#art-glow)" opacity="0.8" />
      <circle cx="130" cy="76" r="13" fill="#000" stroke="#e8c98e" strokeWidth="1.4" />
      <ellipse cx="130" cy="76" rx="52" ry="17" transform="rotate(-14 130 76)" fill="none" stroke="#e8c98e" strokeOpacity="0.35" strokeWidth="1" />
      <g transform="translate(30 58) rotate(-14)">
        <rect width="26" height="20" rx="4" fill="#17151b" stroke="#e8c98e" strokeWidth="1.3" />
        <circle cx="8" cy="7" r="2.4" fill="none" stroke="#f5dfae" />
        <path d="M3 17 L9 11 L14 15 L18 12 L23 17" fill="none" stroke="#f5dfae" strokeWidth="1.2" />
      </g>
      <g transform="translate(206 40) rotate(18)">
        <rect width="26" height="20" rx="4" fill="#17151b" stroke="#e8c98e" strokeWidth="1.3" />
        <path d="M3 15 q6 -10 11 -4 q4 4 9 -2" fill="none" stroke="#f5dfae" strokeWidth="1.2" />
      </g>
      <g transform="translate(182 108) rotate(-6)">
        <rect width="24" height="19" rx="4" fill="#17151b" stroke="#b99b6b" strokeWidth="1.3" />
        <circle cx="17" cy="6" r="2.6" fill="none" stroke="#f5dfae" />
        <path d="M3 15 L8 10 L13 14 L17 12" fill="none" stroke="#f5dfae" strokeWidth="1.2" />
      </g>
      <g transform="translate(44 96) rotate(18)">
        <rect width="24" height="19" rx="4" fill="#17151b" stroke="#b99b6b" strokeWidth="1.3" />
        <path d="M3 14 L9 9 L14 13 L21 8" fill="none" stroke="#f5dfae" strokeWidth="1.2" />
      </g>
      <g fill="#f5dfae">
        <circle cx="238" cy="86" r="1.6" />
        <circle cx="22" cy="34" r="1.4" />
        <circle cx="120" cy="18" r="1.2" />
        <circle cx="166" cy="132" r="1.5" />
      </g>
      <path d="M228 22h8M232 18v8" stroke="#e8c98e" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

function FoldersArt() {
  return (
    <svg viewBox="0 0 260 150" className="step-art" role="img" aria-label="Photographs landing in labelled folders">
      <g fill="none" stroke="#3b352a" strokeWidth="1">
        <path d="M20 132h220" strokeDasharray="1 6" strokeLinecap="round" />
      </g>
      {[
        { x: 18, label: 'Nature', count: '8', tone: '#e8c98e' },
        { x: 98, label: 'Food', count: '5', tone: '#d8b77f' },
        { x: 178, label: 'City', count: '6', tone: '#b99b6b' },
      ].map((f, i) => (
        <g key={f.label} transform={`translate(${f.x} ${70 + (i === 1 ? -8 : 0)})`}>
          <path d="M0 12 h22 l5 6 h35 v46 h-62 z" fill="#101014" stroke={f.tone} strokeOpacity="0.75" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M8 28 h44 M8 36 h28" stroke="#5b4f3a" strokeWidth="1" strokeLinecap="round" />
          <rect x="8" y="42" width="16" height="12" rx="3" fill="#1a181d" stroke={f.tone} strokeOpacity="0.7" />
          <rect x="28" y="42" width="16" height="12" rx="3" fill="#1a181d" stroke={f.tone} strokeOpacity="0.45" />
          <text x="36" y="70" textAnchor="middle" fill="#92939c" fontFamily="IBM Plex Mono, monospace" fontSize="8" letterSpacing="1.2">
            {f.label.toUpperCase()} · {f.count}
          </text>
        </g>
      ))}
      <g transform="translate(118 14) rotate(-8)">
        <rect width="24" height="19" rx="4" fill="#17151b" stroke="#e8c98e" strokeWidth="1.3" />
        <circle cx="8" cy="7" r="2.2" fill="none" stroke="#f5dfae" />
        <path d="M3 15 L9 10 L14 14 L18 11 L21 15" fill="none" stroke="#f5dfae" strokeWidth="1.2" />
      </g>
      <path d="M120 40 C 118 52, 110 58, 108 68" fill="none" stroke="#e8c98e" strokeWidth="1" strokeDasharray="2 4" strokeLinecap="round" />
      <path d="M120 40 C 140 44, 160 48, 162 60" fill="none" stroke="#e8c98e" strokeWidth="1" strokeDasharray="2 4" strokeLinecap="round" />
      <path d="M120 40 C 100 44, 64 48, 60 68" fill="none" stroke="#e8c98e" strokeWidth="1" strokeDasharray="2 4" strokeLinecap="round" />
    </svg>
  );
}

const STEPS: { n: string; title: string; body: string; art: ReactNode }[] = [
  {
    n: '01',
    title: 'Choose your photos',
    body:
      'Pick files from anywhere, or drop them on this page. They are opened straight from your disk — no copy is made and nothing is queued for upload.',
    art: <ChooseArt />,
  },
  {
    n: '02',
    title: 'Watch them fall into orbit',
    body:
      'Thumbnails sweep in as the browser hashes files, measures visual similarity and classifies each scene with a quantised CLIP model running locally in a worker.',
    art: <OrbitArt />,
  },
  {
    n: '03',
    title: 'They land in real folders',
    body:
      'Every photograph flies to the folder it belongs to. Review uncertain picks and duplicates, rename or merge folders, then export an organised copy you control.',
    art: <FoldersArt />,
  },
];

const ENGINE_FACTS = [
  { k: 'SHA-256', v: 'Byte-exact duplicate detection' },
  { k: 'CLIP ViT-B/32', v: 'On-device zero-shot scene understanding' },
  { k: 'dHash + LSH', v: 'Near-duplicate and burst grouping' },
  { k: 'Local export', v: 'Streaming ZIP or direct-to-folder' },
];

export function HowItWorks() {
  return (
    <section id="how" className="section how" aria-labelledby="how-title">
      <div className="container">
        <header className="section-head">
          <p className="eyebrow">How it works</p>
          <h2 id="how-title" className="section-title">
            From a total mess to <em className="serif">ordered calm</em>.
          </h2>
          <p className="lede section-head__lede">
            Three quiet acts. The intelligence lives in your browser, the choreography lives in a
            single WebGL scene, and the results are real folders built from real analysis.
          </p>
        </header>

        <ol className="steps">
          {STEPS.map((step) => (
            <li key={step.n} className="step-card">
              <div className="step-card__art">{step.art}</div>
              <div className="step-card__body">
                <p className="mono step-card__n">{step.n}</p>
                <h3 className="step-card__title">{step.title}</h3>
                <p className="step-card__text">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="engine-strip panel" role="list" aria-label="What runs under the hood">
          {ENGINE_FACTS.map((fact) => (
            <div key={fact.k} className="engine-fact" role="listitem">
              <p className="mono engine-fact__k">{fact.k}</p>
              <p className="engine-fact__v">{fact.v}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
