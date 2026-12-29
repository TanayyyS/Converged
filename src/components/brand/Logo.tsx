type Props = { size?: number; className?: string; muted?: boolean };

/**
 * Original Converged mark: an abstract orbital circle with a subtle break in
 * its circumference and a celestial node just outside the gap.
 */
export function Logo({ size = 28, className, muted }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M21.6 4.9A12.4 12.4 0 1 0 28.2 16.6"
        stroke={muted ? '#92939c' : 'var(--gold)'}
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      <circle cx="25.9" cy="9.7" r="2" fill="var(--ivory)" />
      <circle cx="16" cy="16" r="2.15" fill={muted ? '#92939c' : 'var(--gold)'} />
      <path
        d="M16 2.9v2.2M16 26.9v2.2M2.9 16h2.2M26.9 16h2.2"
        stroke={muted ? '#676870' : 'var(--gold)'}
        strokeOpacity="0.55"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`brand${compact ? ' brand--compact' : ''}`}>
      <Logo size={26} />
      <span className="brand__word">Converged</span>
    </span>
  );
}
