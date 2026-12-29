import { useEffect, useState } from 'react';
import { Menu, Volume2, VolumeX, X } from 'lucide-react';
import { Brand } from '@/components/brand/Logo';
import { openPhotoPicker } from '@/features/import/picker';
import { useSoundToggle } from '@/hooks/useSound';

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#privacy', label: 'Privacy' },
  { href: '#faq', label: 'FAQ' },
];

export function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { soundOn, toggleSound } = useSoundToggle();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const selectPhotos = () => {
    setMenuOpen(false);
    openPhotoPicker();
  };

  return (
    <header className={`site-header${scrolled || menuOpen ? ' is-scrolled' : ''}`}>
      <div className="site-header__inner">
        <a href="#top" className="brand-link" aria-label="Converged — back to top">
          <Brand />
        </a>

        <nav className="nav-links" aria-label="Primary">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className="nav-link">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="icon-btn sound-toggle"
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Turn ambient sound off' : 'Turn ambient sound on'}
            title={soundOn ? 'Ambient sound on' : 'Ambient sound off'}
            onClick={toggleSound}
          >
            {soundOn ? <Volume2 size={18} strokeWidth={1.6} aria-hidden="true" /> : <VolumeX size={18} strokeWidth={1.6} aria-hidden="true" />}
          </button>
          <button type="button" className="btn btn-primary btn-sm header-cta" onClick={selectPhotos}>
            Select photos
          </button>
          <button
            type="button"
            className="icon-btn menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X size={20} strokeWidth={1.6} aria-hidden="true" /> : <Menu size={20} strokeWidth={1.6} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-menu" className="mobile-menu">
          <nav aria-label="Mobile">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="mobile-menu__link" onClick={() => setMenuOpen(false)}>
                {item.label}
              </a>
            ))}
          </nav>
          <button type="button" className="btn btn-primary mobile-menu__cta" onClick={selectPhotos}>
            Select photos
          </button>
          <p className="mobile-menu__note">Processed on your device. Originals stay untouched.</p>
        </div>
      )}
    </header>
  );
}
