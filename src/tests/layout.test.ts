import { describe, expect, it } from 'vitest';
import {
  WS_MOBILE_BREAKPOINT,
  WS_TOP_H,
  WS_TOP_H_MOBILE,
  computeWorkspaceHole,
  holeClearance,
  workspaceHoleMode,
} from '@/graphics/layout';
import type { Phase } from '@/types/photo';

const PHASES: Phase[] = [
  'idle',
  'importing',
  'preparing',
  'orbiting',
  'absorbing',
  'analysing',
  'classifying',
  'distributing',
  'review',
  'exporting',
  'complete',
  'cancelled',
  'error',
];

describe('workspaceHoleMode', () => {
  it('maps active phases to sorting, finished phases to complete and the rest to prepare', () => {
    expect(workspaceHoleMode('preparing')).toBe('sorting');
    expect(workspaceHoleMode('orbiting')).toBe('sorting');
    expect(workspaceHoleMode('absorbing')).toBe('sorting');
    expect(workspaceHoleMode('analysing')).toBe('sorting');
    expect(workspaceHoleMode('classifying')).toBe('sorting');
    expect(workspaceHoleMode('distributing')).toBe('sorting');
    expect(workspaceHoleMode('complete')).toBe('complete');
    expect(workspaceHoleMode('exporting')).toBe('complete');
    expect(workspaceHoleMode('idle')).toBe('prepare');
    expect(workspaceHoleMode('importing')).toBe('prepare');
    expect(workspaceHoleMode('review')).toBe('prepare');
    expect(workspaceHoleMode('cancelled')).toBe('prepare');
    expect(workspaceHoleMode('error')).toBe('prepare');
  });

  it('covers every phase', () => {
    for (const phase of PHASES) expect(['prepare', 'sorting', 'complete']).toContain(workspaceHoleMode(phase));
  });
});

describe('computeWorkspaceHole', () => {
  it('desktop prepare: centred, below the top bar, overlay on, bounded diameter', () => {
    const layout = computeWorkspaceHole(1440, 900, 'prepare');
    expect(layout.variant).toBe('prepare');
    expect(layout.overlay).toBe(true);
    expect(layout.cx).toBe(720);
    expect(layout.diameter).toBeGreaterThanOrEqual(250);
    expect(layout.diameter).toBeLessThanOrEqual(340);
    // cy = top bar + 36 + r
    expect(layout.cy).toBeCloseTo(WS_TOP_H + 36 + layout.diameter / 2, 6);
  });

  it('desktop sorting: centred, larger, inside the viewport width', () => {
    const layout = computeWorkspaceHole(1440, 900, 'sorting');
    expect(layout.variant).toBe('sorting');
    expect(layout.overlay).toBe(true);
    expect(layout.cx).toBe(720);
    expect(layout.diameter).toBeGreaterThanOrEqual(300);
    expect(layout.diameter).toBeLessThanOrEqual(500);
    expect(layout.cy).toBeCloseTo(WS_TOP_H + (900 - WS_TOP_H) * 0.44, 6);
    expect(layout.cx - layout.diameter / 2).toBeGreaterThan(0);
  });

  it('desktop complete: right-aligned, overlay off, bounded diameter', () => {
    const layout = computeWorkspaceHole(1440, 900, 'complete');
    expect(layout.variant).toBe('complete');
    expect(layout.overlay).toBe(false);
    expect(layout.cx).toBeGreaterThan(720);
    expect(layout.cx + layout.diameter / 2).toBeLessThan(1440);
    expect(layout.diameter).toBeGreaterThanOrEqual(240);
    expect(layout.diameter).toBeLessThanOrEqual(360);
    expect(layout.cy).toBe(WS_TOP_H + 156);
  });

  it('switches to the mobile layout below the breakpoint', () => {
    const desktop = computeWorkspaceHole(WS_MOBILE_BREAKPOINT, 800, 'sorting');
    const mobile = computeWorkspaceHole(WS_MOBILE_BREAKPOINT - 1, 800, 'sorting');
    expect(desktop.cx).toBe(WS_MOBILE_BREAKPOINT / 2);
    expect(desktop.diameter).toBeGreaterThan(250);
    expect(mobile.cx).toBe((WS_MOBILE_BREAKPOINT - 1) / 2);
    expect(mobile.diameter).toBeLessThan(desktop.diameter);
    expect(mobile.cy).toBeCloseTo(WS_TOP_H_MOBILE + 14 + Math.min(310, Math.max(215, 800 * 0.27)) / 2, 6);
  });

  it('mobile hole always fits inside the viewport width (320px → 390px)', () => {
    for (const width of [320, 360, 375, 390, 430, 768, 1023]) {
      for (const mode of ['prepare', 'sorting', 'complete'] as const) {
        const layout = computeWorkspaceHole(width, 844, mode);
        expect(layout.diameter).toBeGreaterThan(0);
        expect(layout.cx - layout.diameter / 2).toBeGreaterThanOrEqual(0);
        expect(layout.cx + layout.diameter / 2).toBeLessThanOrEqual(width + 0.001);
        expect(layout.cy - layout.diameter / 2).toBeGreaterThanOrEqual(WS_TOP_H_MOBILE - 0.001);
      }
    }
  });

  it('mobile complete disables the overlay and sits under the mobile bar', () => {
    const layout = computeWorkspaceHole(390, 844, 'complete');
    expect(layout.variant).toBe('complete');
    expect(layout.overlay).toBe(false);
    expect(layout.cx).toBe(195);
    expect(layout.cy).toBe(WS_TOP_H_MOBILE + 138);
    expect(layout.diameter).toBeCloseTo(Math.min(226, 390 * 0.58), 6);
  });

  it('clamps absurdly small viewports and stays finite', () => {
    for (const [w, h] of [
      [100, 100],
      [320, 480],
      [1920, 1080],
      [2560, 1440],
    ]) {
      for (const mode of ['prepare', 'sorting', 'complete'] as const) {
        const layout = computeWorkspaceHole(w, h, mode);
        expect(Number.isFinite(layout.cx)).toBe(true);
        expect(Number.isFinite(layout.cy)).toBe(true);
        expect(layout.diameter).toBeGreaterThan(0);
      }
    }
  });

  it('is deterministic', () => {
    expect(computeWorkspaceHole(1440, 900, 'sorting')).toEqual(computeWorkspaceHole(1440, 900, 'sorting'));
  });
});

describe('holeClearance', () => {
  it('returns the transparent spacer height needed below the bar', () => {
    const layout = computeWorkspaceHole(390, 844, 'prepare');
    const clearance = holeClearance(layout, WS_TOP_H_MOBILE, 24);
    expect(clearance).toBe(Math.ceil(layout.cy + layout.diameter / 2 + 24 - WS_TOP_H_MOBILE));
    expect(clearance).toBeGreaterThan(0);
  });

  it('never returns a negative height', () => {
    expect(holeClearance({ cx: 0, cy: 0, diameter: 10, overlay: false, variant: 'complete' }, 100, 24)).toBe(0);
  });
});
