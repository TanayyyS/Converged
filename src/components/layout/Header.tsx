import { useState, useEffect, useRef } from 'react';
import { Menu, X, Pause, Play } from 'lucide-react';
import { Logo } from '../brand/Logo';
import { Sound } from '../ui/Sound';
import { useSession } from '@/store/session';
import { openPhotoPicker } from '@/features/import/picker';

export function Links() {
  return (
    <>
      <a href="#example">Photo diary</a>
      <a href="#how">How it works</a>
      <a href="#privacy">Privacy</a>
      <a href="#faq">FAQ</a>
    </>
  );
}
export function Header() {
  const [open, toggle] = useState(false),
    [scrolled, setScrolled] = useState(false),
    [past, setPast] = useState(false);
  const animate = useSession((s) => s.animate),
    reduced = useSession((s) => s.reducedMotion || !s.sceneAvailable);
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const actions = document.querySelector('.hero .actions')!;
    const scroll = () => {
      setScrolled(scrollY > 10);
      setPast(
        actions.getBoundingClientRect().bottom <=
          (menu.current?.closest('header')?.getBoundingClientRect().bottom ?? 68),
      );
    };
    const escape = (e: KeyboardEvent) => {
      if (open && e.key === 'Escape') {
        toggle(false);
        menu.current?.focus();
      }
    };
    const outside = (e: Event) => {
      if (!(e.target as Element)?.closest('.top')) toggle(false);
    };
    scroll();
    window.addEventListener('scroll', scroll);
    window.addEventListener('resize', scroll);
    window.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    return () => {
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', scroll);
      window.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
  return (
    <header
      className={'top ' + (open || scrolled ? 'solid' : '')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
    >
      <div className="wrap">
        <a href="#top" onClick={() => toggle(false)}>
          <Logo />
        </a>
        <div className="row switches">
          {past && (
            <button
              className="primary small"
              onClick={() => {
                toggle(false);
                openPhotoPicker();
              }}
            >
              Select photos
            </button>
          )}
          <button
            ref={menu}
            className="icon menu"
            aria-controls="sections"
            aria-expanded={open}
            aria-label="Menu"
            onClick={() => toggle(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <nav
          id="sections"
          className={open ? 'open' : ''}
          onClick={(e) => {
            if ((e.target as Element).closest('a')) toggle(false);
          }}
        >
          <div className="links">
            <Links />
          </div>
          <div className="row">
            {!reduced && (
              <button
                className="icon"
                aria-label={animate ? 'Pause motion' : 'Resume motion'}
                title={animate ? 'Pause motion' : 'Resume motion'}
                onClick={() => useSession.getState().setAnimate(!animate)}
              >
                {animate ? <Pause /> : <Play />}
              </button>
            )}
            <Sound />
          </div>
        </nav>
      </div>
    </header>
  );
}
