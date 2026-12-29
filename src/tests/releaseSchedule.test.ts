import { describe, expect, it } from 'vitest';
import { RELEASE_DEFAULTS, buildReleaseSchedule, releaseSpreadMs, roundRobinPhotos } from '@/animation/releaseSchedule';
import { evenlyPick } from '@/features/sorting/representatives';

describe('roundRobinPhotos', () => {
  it('interleaves folders and skips empty ones', () => {
    const order = roundRobinPhotos([
      { id: 'a', photoIds: ['a1', 'a2', 'a3'] },
      { id: 'empty', photoIds: [] },
      { id: 'b', photoIds: ['b1'] },
      { id: 'c', photoIds: ['c1', 'c2'] },
    ]);
    expect(order).toEqual([
      { id: 'a1', folderId: 'a' },
      { id: 'b1', folderId: 'b' },
      { id: 'c1', folderId: 'c' },
      { id: 'a2', folderId: 'a' },
      { id: 'c2', folderId: 'c' },
      { id: 'a3', folderId: 'a' },
    ]);
  });

  it('delivers every photo exactly once even if an id appears twice', () => {
    const order = roundRobinPhotos([
      { id: 'a', photoIds: ['dup', 'x'] },
      { id: 'b', photoIds: ['dup', 'y'] },
    ]);
    const ids = order.map((o) => o.id);
    expect(ids.sort()).toEqual(['dup', 'x', 'y']);
  });

  it('handles no folders', () => {
    expect(roundRobinPhotos([])).toEqual([]);
    expect(roundRobinPhotos([{ id: 'a', photoIds: [] }])).toEqual([]);
  });
});

describe('buildReleaseSchedule', () => {
  it('returns an empty schedule for no photos', () => {
    expect(buildReleaseSchedule([])).toEqual([]);
    expect(releaseSpreadMs([])).toBe(0);
  });

  it('assigns monotonically increasing delays with the real folder for each photo', () => {
    const folders = [
      { id: 'f1', photoIds: ['p1', 'p2', 'p3'] },
      { id: 'f2', photoIds: ['p4', 'p5'] },
    ];
    const slots = buildReleaseSchedule(folders);
    expect(slots).toHaveLength(5);
    expect(slots.map((s) => s.id).sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    for (let i = 1; i < slots.length; i++) expect(slots[i].delayMs).toBeGreaterThanOrEqual(slots[i - 1].delayMs);
    expect(slots.find((s) => s.id === 'p4')?.folderId).toBe('f2');
    expect(slots.find((s) => s.id === 'p2')?.folderId).toBe('f1');
    // 5 photos → step = min(28, max(10, 2000/5)) = 28ms
    expect(slots.map((s) => s.delayMs)).toEqual([0, 28, 56, 84, 112]);
    expect(releaseSpreadMs(slots)).toBe(112);
  });

  it('clamps the step to the min/max bounds and respects a custom window', () => {
    const many = buildReleaseSchedule([{ id: 'f', photoIds: Array.from({ length: 500 }, (_, i) => `p${i}`) }]);
    // 2000/500 = 4 → clamped up to minStepMs (10)
    expect(many[1].delayMs - many[0].delayMs).toBe(RELEASE_DEFAULTS.minStepMs);
    expect(many[499].delayMs).toBe(499 * 10);

    const small = buildReleaseSchedule([{ id: 'f', photoIds: ['a', 'b'] }], { windowMs: 100, minStepMs: 1, maxStepMs: 40 });
    // 100/2 = 50 → clamped down to maxStepMs (40)
    expect(small.map((s) => s.delayMs)).toEqual([0, 40]);
  });

  it('is deterministic', () => {
    const folders = [
      { id: 'a', photoIds: ['1', '2'] },
      { id: 'b', photoIds: ['3'] },
    ];
    expect(buildReleaseSchedule(folders)).toEqual(buildReleaseSchedule(folders));
  });
});

describe('evenlyPick', () => {
  it('returns a copy when within the cap', () => {
    const items = [1, 2, 3];
    const out = evenlyPick(items, 5);
    expect(out).toEqual([1, 2, 3]);
    expect(out).not.toBe(items);
  });

  it('includes first and last items and spaces picks evenly', () => {
    expect(evenlyPick([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 4)).toEqual([0, 3, 6, 9]);
    expect(evenlyPick(Array.from({ length: 100 }, (_, i) => i), 5)).toEqual([0, 25, 50, 74, 99]);
  });

  it('returns an empty list for non-positive caps', () => {
    expect(evenlyPick([1, 2, 3], 0)).toEqual([]);
    expect(evenlyPick([1, 2, 3], -2)).toEqual([]);
  });
});
