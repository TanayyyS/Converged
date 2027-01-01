import { describe, it, expect } from 'vitest';
import { frameIndex } from '@/animation/intro';
import { flight } from '@/graphics/thumbnailField';
import { feed, launchRate, localFlight, project, viewpoint } from '@/graphics/streams';
import { album, folders } from '@/features/album';

describe('one film, 330 slots', () => {
  it.each([
    [0, 0],
    [1.35, 40],
    [4, 120],
    [10.9667, 329],
    [10.999, 329],
    [11, null],
    [11.001, null],
  ] as const)('at %s seconds', (t, frame) => expect(frameIndex(t)).toBe(frame));
  it('assigns every slot once', () => {
    for (let i = 0; i < 330; i++) expect(frameIndex((i + 0.5) / 30)).toBe(i);
  });
});
describe('disc projection and capture', () => {
  it('tracks the moving tip from every quadrant', () => {
    for (const time of [0, 8, 16, 24]) {
      const start = flight(0, time),
        end = flight(1, time + 3.45);
      const tip = project(feed(0, launchRate), viewpoint(time));
      expect(start.x).toBeCloseTo(tip.x, 9);
      expect(start.y).toBeCloseTo(tip.y, 9);
      expect(Math.hypot(end.x, end.y) * 640).toBeLessThan(2);
      expect(flight(0.78, time).z).toBeGreaterThan(0);
      expect(flight(0.5, time).size).toBeCloseTo(0.65, 1);
    }
  });
  it('has no reversal or speed jump at either join', () => {
    let r = Infinity;
    for (let i = 0; i <= 1000; i++) {
      const p = localFlight(i / 1000);
      expect(p.radius).toBeLessThan(r);
      r = p.radius;
    }
    for (const t of [0.18, 0.78]) {
      const h = 0.00001,
        before = localFlight(t - h),
        at = localFlight(t),
        after = localFlight(t + h);
      for (const k of ['angle', 'radius'] as const)
        expect(Math.abs(at[k] - before[k] - (after[k] - at[k])) / h).toBeLessThan(0.02);
    }
  });
  it('moves the projected belt independently of material flow and returns after 32 seconds', () => {
    const sample = (t: number) => project({ angle: 1.3, radius: 0.79 }, viewpoint(t));
    expect(sample(0).x).toBeCloseTo(sample(32).x, 9);
    expect(sample(0).y).toBeCloseTo(sample(32).y, 9);
    expect(Math.abs(sample(8).y - sample(24).y)).toBeGreaterThan(0.045);
  });
});
it('has 50 credited photos, each in one folder', () => {
  expect(album).toHaveLength(50);
  expect(new Set(album.map((p) => p.id)).size).toBe(50);
  expect(new Set(album.map((p) => p.source)).size).toBe(50);
  expect(folders.flat()).toHaveLength(album.length);
  for (const p of album) {
    expect(p.creator && p.evidence && p.location && p.credit).toBeTruthy();
    expect(p.license).toMatch(/^https:/);
    expect(Math.min(p.width, p.height)).toBeGreaterThanOrEqual(300);
  }
});
