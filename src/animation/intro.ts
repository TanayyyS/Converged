import { duration } from '@/graphics/blackhole';

const key = 'converged.intro';
export const replayIntro = () => window.dispatchEvent(new Event('replay-intro'));

export function firstVisit() {
  try {
    const seen = sessionStorage.getItem(key);
    sessionStorage.setItem(key, 'seen');
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return (
      !seen && !location.hash && nav?.type !== 'back_forward' && !matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

// Development only. ?frame=1.1 freezes the camera without changing the session.
export function inspectTime() {
  if (import.meta.env.DEV) {
    const value = new URLSearchParams(location.search).get('frame');
    if (value !== null && isFinite(+value)) return Math.max(0, Math.min(duration, +value));
  }
}
