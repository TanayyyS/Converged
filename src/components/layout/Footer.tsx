import { Logo } from '@/components/brand/Logo';

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <svg className="footer-orbit" viewBox="0 0 1440 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <ellipse cx="1180" cy="250" rx="520" ry="210" fill="none" stroke="rgb(232 201 142 / 0.14)" strokeWidth="1" />
        <ellipse cx="1180" cy="250" rx="360" ry="145" fill="none" stroke="rgb(232 201 142 / 0.08)" strokeWidth="1" strokeDasharray="2 9" />
        <circle cx="770" cy="111" r="3.4" fill="var(--gold)" fillOpacity="0.75" />
        <circle cx="1330" cy="50" r="2.2" fill="var(--ivory)" fillOpacity="0.6" />
        <path d="M 1148 30 h 12 M 1154 24 v 12" stroke="var(--gold)" strokeOpacity="0.6" strokeWidth="1" />
      </svg>

      <div className="container site-footer__inner">
        <div className="site-footer__brand">
          <a href="#top" className="brand-link" aria-label="Converged — back to top">
            <span className="brand">
              <Logo size={26} />
              <span className="brand__word">Converged</span>
            </span>
          </a>
          <p className="site-footer__tagline">
            Where <em className="serif">memories</em> fall into place.
          </p>
          <p className="site-footer__note">On-device AI photo organisation. No account, no uploads, no tracking.</p>
        </div>

        <nav className="site-footer__nav" aria-label="Footer">
          <div>
            <p className="label">Product</p>
            <a href="#how">How it works</a>
            <a href="#top">Select photos</a>
          </div>
          <div>
            <p className="label">Trust</p>
            <a href="#privacy">Privacy</a>
            <a href="#privacy">How your data is handled</a>
          </div>
          <div>
            <p className="label">Learn</p>
            <a href="#faq">FAQ</a>
            <a href="#faq">Supported formats</a>
          </div>
        </nav>
      </div>

      <div className="container site-footer__bottom">
        <p>© {year} Converged. All rights reserved.</p>
        <p className="mono">LOCAL-FIRST · NO ANALYTICS · NO PHOTO UPLOADS</p>
      </div>
    </footer>
  );
}
