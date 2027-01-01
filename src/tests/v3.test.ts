import { beforeEach, describe, expect, it } from 'vitest';
import { removeFromSelection } from '@/features/sorting/sessionController';
import { exportSnapshot, needsWarning, useSession } from '@/store/session';
import { deliveries, flight, tip } from '@/graphics/thumbnailField';
import { camera, duration, prelude, revealAt } from '@/graphics/blackhole';
import { makePhoto } from './helpers';

describe('selection lifecycle', () => {
  beforeEach(() => {
    useSession.getState().reset();
    useSession.setState({ stage: 'workspace' });
    useSession.getState().addPhotos([makePhoto('a'), makePhoto('b')]);
  });
  it('removes selected entries only before a sort', () => {
    useSession.setState({ phase: 'orbiting' });
    removeFromSelection(['a']);
    expect(useSession.getState().photoOrder).toEqual(['a', 'b']);
    useSession.setState({ phase: 'idle' });
    removeFromSelection(['a']);
    expect(Object.keys(useSession.getState().photos)).toEqual(['b']);
    expect(useSession.getState().photoOrder).toEqual(['b']);
  });
  it('warns for unsaved personal edits and clears the export snapshot on reset', () => {
    useSession.setState({ phase: 'complete' });
    expect(needsWarning(useSession.getState())).toBe(true);
    useSession.setState({ lastExport: exportSnapshot(useSession.getState()) });
    expect(needsWarning(useSession.getState())).toBe(false);
    useSession.getState().setCollectionName('New name');
    expect(needsWarning(useSession.getState())).toBe(true);
    useSession.setState({ demoLoaded: true });
    expect(needsWarning(useSession.getState())).toBe(false);
    useSession.getState().reset();
    expect(useSession.getState().lastExport).toBeNull();
  });
});
it('lands on the measured centre and size without a camera cut', () => {
  const field = { x: 195, y: 430, d: 290 };
  expect(camera(field, 390, 844, duration)).toEqual(field);
  expect(Math.abs(camera(field, 390, 844, duration - 0.001).d - field.d)).toBeLessThan(0.01);
});
it('caps the moving sample and keeps assignments and full folder counts', () => {
  const folders = Array.from({ length: 7 }, (_, i) => ({
    id: String(i),
    kind: 'category' as const,
    title: 'Subject',
    createdAt: 0,
    photoIds: Array.from({ length: 20 }, (_, j) => i + '-' + j),
  }));
  for (const mobile of [true, false]) {
    const waves = deliveries(folders, mobile);
    expect(waves.flatMap((w) => w.folders)).toEqual(folders);
    for (const { shots } of waves) {
      expect(shots.length).toBeLessThanOrEqual(mobile ? 8 : 16);
      for (const shot of shots) expect(folders[+shot.folderId].photoIds).toContain(shot.id);
    }
  }
});

it('fits the full shadow before revealing the page', () => {
  expect(revealAt - prelude).toBe(11);
  for (const [w, h] of [
    [1440, 900],
    [1366, 768],
    [390, 844],
    [360, 800],
  ]) {
    const { x, y, d } = camera({ x: 0, y: 0, d: 0 }, w, h, revealAt);
    expect(y - 0.64 * d).toBeGreaterThan(0);
    expect(y + 0.61 * d).toBeLessThan(h);
    expect(x - d).toBeGreaterThan(0);
    expect(x + d).toBeLessThan(w);
  }
});

it('feeds a shrinking upright print from the left tip through a far pass to the aperture', () => {
  expect(flight(0)).toMatchObject({ ...tip, size: 1, opacity: 1 });
  let back = false,
    frontAgain = false;
  for (let i = 1; i <= 1000; i++) {
    const prev = flight((i - 1) / 1000),
      p = flight(i / 1000);
    expect(p.size).toBeLessThan(prev.size);
    expect(Math.abs(p.turn)).toBeLessThan(0.13);
    expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(0.014);
    if (p.behind) back = true;
    if (back && !p.behind && p.opacity === 1) frontAgain = true;
  }
  expect(frontAgain).toBe(true);
  const end = flight(1);
  expect(Math.hypot(end.x, end.y)).toBeCloseTo(0);
  expect(end.size + end.opacity).toBe(0);
});
