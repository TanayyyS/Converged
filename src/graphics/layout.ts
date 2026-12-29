import type { Phase } from '@/types/photo';

export type HoleLayout = {
  cx: number;
  cy: number;
  diameter: number;
  /** Whether the thin SVG orbital markings should be drawn. */
  overlay: boolean;
  /** Visual composition this layout belongs to. */
  variant: 'landing' | 'prepare' | 'sorting' | 'complete';
};

/** Height of the workspace top bar (desktop) — mirrored by `--ws-top-h` in app.css. */
export const WS_TOP_H = 68;
/** Mobile workspace top bar height — mirrored by `--ws-top-h` media query. */
export const WS_TOP_H_MOBILE = 58;
/** Breakpoint below which the workspace uses the single-column mobile layout. */
export const WS_MOBILE_BREAKPOINT = 1024;

/**
 * Workspace compositions. The black hole stays the optical anchor: folders
 * flank it on desktop while the hole sits in a reserved zone above them on
 * mobile. Everything here is a pure function of viewport size + mode so the
 * WebGL scene, the SVG overlay and the DOM spacers all agree on one geometry.
 */
export function computeWorkspaceHole(
  width: number,
  height: number,
  mode: 'prepare' | 'sorting' | 'complete',
): HoleLayout {
  const w = Math.max(320, width);
  const h = Math.max(480, height);
  const mobile = w < WS_MOBILE_BREAKPOINT;

  if (mode === 'complete') {
    if (mobile) {
      const diameter = Math.min(226, w * 0.58);
      return { cx: w / 2, cy: WS_TOP_H_MOBILE + 138, diameter, overlay: false, variant: 'complete' };
    }
    const diameter = Math.min(360, Math.max(240, Math.min(h * 0.36, w * 0.24)));
    const gutter = Math.min(64, Math.max(20, w * 0.04));
    const cx = w - Math.max(gutter + diameter / 2 + 24, w * 0.18);
    return { cx, cy: WS_TOP_H + 156, diameter, overlay: false, variant: 'complete' };
  }

  if (mobile) {
    const top = WS_TOP_H_MOBILE + 14;
    const zone = Math.min(310, Math.max(215, h * 0.27));
    const diameter = Math.min(w * 0.64, zone - 14, 250);
    return { cx: w / 2, cy: top + zone / 2, diameter, overlay: true, variant: mode };
  }

  if (mode === 'prepare') {
    const diameter = Math.min(340, Math.max(250, h * 0.34), w * 0.34);
    const cy = WS_TOP_H + 36 + diameter / 2;
    return { cx: w / 2, cy, diameter, overlay: true, variant: 'prepare' };
  }

  // sorting
  const diameter = Math.min(500, Math.max(300, Math.min(h * 0.44, w * 0.42)));
  const cy = WS_TOP_H + (h - WS_TOP_H) * 0.44;
  return { cx: w / 2, cy, diameter, overlay: true, variant: 'sorting' };
}

export function workspaceHoleMode(phase: Phase): 'prepare' | 'sorting' | 'complete' {
  if (phase === 'complete' || phase === 'exporting') return 'complete';
  if (
    phase === 'preparing' ||
    phase === 'orbiting' ||
    phase === 'absorbing' ||
    phase === 'analysing' ||
    phase === 'classifying' ||
    phase === 'distributing'
  ) {
    return 'sorting';
  }
  return 'prepare';
}

/** Height (CSS px) of transparent space needed under the top bar so the hole stays clear of content. */
export function holeClearance(layout: HoleLayout, topBarHeight: number, gap = 24): number {
  return Math.max(0, Math.ceil(layout.cy + layout.diameter / 2 + gap - topBarHeight));
}
