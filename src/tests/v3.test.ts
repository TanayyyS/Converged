import { beforeEach, describe, expect, it } from 'vitest';
import { removeFromSelection } from '@/features/sorting/sessionController';
import { exportSnapshot, needsWarning, useSession } from '@/store/session';
import { deliveries } from '@/graphics/thumbnailField';
import { camera, duration } from '@/graphics/blackhole';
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
