import { Check, CloudOff } from 'lucide-react';
import { DataFlow } from './DataFlow';

const POINTS = [
  {
    title: 'No photo uploads, by construction',
    body: 'Photos are read through the browser File API and processed in Web Workers. There is no upload endpoint and no code path that sends image bytes anywhere.',
  },
  {
    title: 'No analytics, no accounts, no trackers',
    body: 'No cookies, no fingerprinting, no third-party scripts, no sign-in. Nothing to leak because there is nothing collected.',
  },
  {
    title: 'Self-hosted everything',
    body: 'Fonts, the ONNX vision model and the WASM runtime ship from this same origin. The only network requests are the page assets and the demo photographs if you open the demo.',
  },
  {
    title: 'Originals stay read-only',
    body: 'Converged never writes to your source files. Export creates a new organised copy — a ZIP download or a folder you explicitly choose.',
  },
];

export function Privacy() {
  return (
    <section id="privacy" className="section privacy" aria-labelledby="privacy-title">
      <div className="container privacy__grid">
        <div className="privacy__copy">
          <p className="eyebrow">Privacy by architecture</p>
          <h2 id="privacy-title" className="section-title">
            Your photos never leave <em className="serif">this page</em>.
          </h2>
          <p className="lede privacy__lede">
            Privacy here is not a setting you have to trust — it is the shape of the system. The
            image pipeline runs where your files already are: inside your browser.
          </p>

          <ul className="privacy__points">
            {POINTS.map((p) => (
              <li key={p.title} className="privacy__point">
                <span className="privacy__check" aria-hidden="true">
                  <Check size={14} strokeWidth={2} />
                </span>
                <div>
                  <h3>{p.title}</h3>
                  <p>{p.body}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="vault-note panel">
            <span className="vault-note__icon" aria-hidden="true">
              <CloudOff size={18} strokeWidth={1.6} />
            </span>
            <div>
              <p className="vault-note__title">
                Optional encrypted cloud vault <span className="tag tag--muted">Not configured</span>
              </p>
              <p className="vault-note__text">
                We have not built a sync service. If one is added later it would be opt-in,
                end-to-end encrypted and off by default — see <code>docs/VAULT.md</code> for the
                design constraints. Today, nothing is stored outside your browser and disk.
              </p>
            </div>
          </div>
        </div>

        <div className="privacy__flow">
          <DataFlow />
        </div>
      </div>
    </section>
  );
}
