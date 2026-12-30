import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Logo } from '../brand/Logo';
import { Sound } from '../ui/Sound';
import { openPhotoPicker } from '@/features/import/picker';

export function Header() {
  const [open, setOpen] = useState(false),
    [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const scroll = () => setScrolled(scrollY > 16);
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    scroll();
    window.addEventListener('scroll', scroll);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <header className={'top ' + (scrolled || open ? 'solid' : '')}>
      <div className="wrap">
        <a href="#top" onClick={() => setOpen(false)}>
          <Logo />
        </a>
        <nav className={open ? 'open' : ''} onClick={() => setOpen(false)}>
          <a href="#how">How it works</a>
          <a href="#privacy">Privacy</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="row">
          <Sound />
          <button
            className="small"
            onClick={() => {
              setOpen(false);
              openPhotoPicker();
            }}
          >
            Select photos
          </button>
          <button className="icon menu" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
