import { useSession } from '@/store/session';

/** Live-region toast stack. Errors are assertive, everything else polite. */
export function Toaster() {
  const toasts = useSession((s) => s.toasts);
  const dismiss = useSession((s) => s.dismissToast);
  return (
    <div className="toaster" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
          <span className="toast__mark" aria-hidden="true" />
          <div className="toast__text">
            <p className="toast__title">{t.title}</p>
            {t.detail && <p className="toast__detail">{t.detail}</p>}
          </div>
          <button type="button" className="toast__close" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}
