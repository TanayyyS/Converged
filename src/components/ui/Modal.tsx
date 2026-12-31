import { useLayoutEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

type Props = {
  open?: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  size?: 'md' | 'lg' | 'xl' | 'drawer';
  children: ReactNode;
  footer?: ReactNode;
};
export function Modal({ open = true, onClose, title, eyebrow, size = 'lg', children, footer }: Props) {
  const id = useId(),
    ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const opener = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={'modal modal--' + size}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <header>
        <div>
          {eyebrow && <small>{eyebrow}</small>}
          <h2 id={id}>{title}</h2>
        </div>
        <button className="icon" aria-label="Close dialog" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="modal-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  );
}
