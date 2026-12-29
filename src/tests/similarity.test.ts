import { describe, expect, it } from 'vitest';
import {
  EmbeddingLSH,
  SIMILARITY_DEFAULTS,
  UnionFind,
  buildDuplicateGroups,
  buildReviewPairs,
  buildSimilarGroups,
  cosine,
  hammingHex,
  normalizeVector,
} from '@/features/duplicates/similarity';
import type { DuplicateGroup, PhotoMeta } from '@/types/photo';
import { basis, makePhoto, seededVector } from './helpers';

describe('UnionFind', () => {
  it('merges sets and reports redundant unions', () => {
    const uf = new UnionFind(6);
    expect(uf.union(0, 1)).toBe(true);
    expect(uf.union(2, 3)).toBe(true);
    expect(uf.union(1, 3)).toBe(true);
    expect(uf.union(0, 2)).toBe(false);
    expect(uf.find(0)).toBe(uf.find(3));
    expect(uf.find(4)).not.toBe(uf.find(0));
  });
});

describe('hammingHex', () => {
  it('counts differing bits across hex nibbles', () => {
    expect(hammingHex('0000000000000000', '0000000000000000')).toBe(0);
    expect(hammingHex('0000000000000000', 'ffffffffffffffff')).toBe(64);
    expect(hammingHex('0000000000000000', '0000000000000001')).toBe(1);
    expect(hammingHex('f0', '0f')).toBe(8);
  });

  it('treats length mismatch as four bits per missing nibble', () => {
    expect(hammingHex('ff', 'ffff')).toBe(8);
  });
});

describe('cosine / normalizeVector', () => {
  it('is 1 for identical, 0 for orthogonal, -1 for opposite', () => {
    const a = basis(4, 0);
    const b = basis(4, 1);
    expect(cosine(a, a)).toBeCloseTo(1, 6);
    expect(cosine(a, b)).toBeCloseTo(0, 6);
    expect(cosine(a, basis(4, 0, -1))).toBeCloseTo(-1, 6);
  });

  it('returns 0 for zero vectors', () => {
    expect(cosine(new Float32Array(4), basis(4, 0))).toBe(0);
  });

  it('normalises to unit length without mutating the source', () => {
    const src = new Float32Array([3, 4]);
    const out = normalizeVector(src);
    expect(src[0]).toBe(3);
    expect(Math.hypot(out[0], out[1])).toBeCloseTo(1, 6);
    expect(out[0]).toBeCloseTo(0.6, 6);
  });
});

describe('buildDuplicateGroups', () => {
  it('groups only identical SHA-256 hashes', () => {
    const photos = [
      makePhoto('a', { sha256: 'a'.repeat(64) }),
      makePhoto('b', { sha256: 'a'.repeat(64) }),
      makePhoto('c', { sha256: 'b'.repeat(64) }),
      makePhoto('d'),
    ];
    const groups = buildDuplicateGroups(photos);
    expect(groups).toHaveLength(1);
    expect(groups[0].hash).toBe('a'.repeat(64));
    expect(groups[0].photoIds.sort()).toEqual(['a', 'b']);
    expect(groups[0].id).toBe(`dup_${'a'.repeat(8)}`);
  });

  it('prefers the earliest EXIF capture as keeper, then larger size, then name', () => {
    const photos = [
      makePhoto('late', { name: 'z.jpg', sha256: 'h'.repeat(64), dateSource: 'exif', dateTaken: 2000, size: 900 }),
      makePhoto('early', { name: 'y.jpg', sha256: 'h'.repeat(64), dateSource: 'exif', dateTaken: 1000, size: 100 }),
      makePhoto('big', { name: 'a.jpg', sha256: 'h'.repeat(64), size: 5000 }),
      makePhoto('small', { name: 'b.jpg', sha256: 'h'.repeat(64), size: 1000 }),
    ];
    const [group] = buildDuplicateGroups(photos);
    expect(group.keepId).toBe('early');
    expect(group.photoIds).toEqual(['early', 'late', 'big', 'small']);
    expect(group.reclaimableBytes).toBe(900 + 5000 + 1000);
  });

  it('prefers the plainly named original over a "copy" file when everything else ties', () => {
    const photos = [
      makePhoto('copy', { name: 'mountains-01 copy.jpg', sha256: 'h'.repeat(64), size: 129_470, lastModified: 2_000 }),
      makePhoto('orig', { name: 'mountains-01.jpg', sha256: 'h'.repeat(64), size: 129_470, lastModified: 1_000 }),
      makePhoto('paren', { name: 'mountains-01 (1).jpg', sha256: 'h'.repeat(64), size: 129_470, lastModified: 500 }),
    ];
    const [group] = buildDuplicateGroups(photos);
    expect(group.keepId).toBe('orig');
    expect(group.photoIds).toEqual(['orig', 'paren', 'copy']);
    expect(group.reclaimableBytes).toBe(129_470 * 2);
  });

  it('still prefers an earlier EXIF capture even if its filename contains "copy"', () => {
    const photos = [
      makePhoto('orig', { name: 'beach.jpg', sha256: 'h'.repeat(64), size: 1000, lastModified: 1000 }),
      makePhoto('exif', { name: 'beach copy.jpg', sha256: 'h'.repeat(64), size: 1000, dateSource: 'exif', dateTaken: 500, lastModified: 500 }),
    ];
    const [group] = buildDuplicateGroups(photos);
    expect(group.keepId).toBe('exif');
  });

  it('ignores photos without a hash', () => {
    expect(buildDuplicateGroups([makePhoto('a'), makePhoto('b')])).toEqual([]);
  });
});

describe('buildSimilarGroups', () => {
  const dim = 64;
  const vec = (axis: number) => basis(dim, axis);
  const blob = (seed: number) => seededVector(dim, seed);

  it('groups a burst: close in time, same aspect, small Hamming distance', () => {
    const a = makePhoto('a', {
      embedding: vec(0),
      dhash: '0000000000000000',
      dateSource: 'exif',
      dateTaken: 1_000_000,
      width: 1200,
      height: 800,
    });
    const b = makePhoto('b', {
      embedding: normalizeVector(new Float32Array([...vec(0)].map((v, i) => (i === 0 ? 1 : i === 1 ? 0.3 : v)))),
      dhash: '0000000000000003',
      dateSource: 'exif',
      dateTaken: 1_002_000,
      width: 1200,
      height: 800,
    });
    const groups = buildSimilarGroups([a, b]);
    expect(groups).toHaveLength(1);
    expect(groups[0].kind).toBe('burst');
    expect(groups[0].photoIds.sort()).toEqual(['a', 'b']);
    expect(groups[0].evidence[0].secondsApart).toBe(2);
    expect(groups[0].evidence[0].cosine).toBeGreaterThan(0.9);
  });

  it('groups same-scene photos as similar regardless of time', () => {
    const a = makePhoto('a', { embedding: vec(2), dhash: 'ffffffffffffffff', width: 1600, height: 900 });
    const b = makePhoto('b', { embedding: vec(2), dhash: 'fffffffffffffffe', width: 900, height: 1600 });
    const groups = buildSimilarGroups([a, b]);
    expect(groups).toHaveLength(1);
    expect(groups[0].kind).toBe('similar');
  });

  it('marks re-encoded / cropped edits as edited (near-identical hash, same aspect)', () => {
    const a = makePhoto('a', { embedding: vec(3), dhash: '0000000000000000', width: 1200, height: 800 });
    const b = makePhoto('b', { embedding: vec(3), dhash: '00000000000000ff', width: 1200, height: 800 });
    // Cosine 1.0 and hamming 8 → "similar" branch fires before "edited" unless cosine is below similarCosine.
    const c = makePhoto('c', {
      embedding: normalizeVector(Float32Array.from({ length: dim }, (_, i) => (i === 3 ? 1 : i === 4 ? 0.62 : 0))),
      dhash: '00000000000000ff',
      width: 1200,
      height: 800,
    });
    void b;
    const groups = buildSimilarGroups([a, c]);
    expect(groups).toHaveLength(1);
    expect(groups[0].kind).toBe('edited');
  });

  it('keeps uncertain pairs out of merged groups', () => {
    const a = makePhoto('a', { embedding: vec(5), dhash: '0000000000000000', width: 1200, height: 800 });
    // cosine ≈ 0.86 (between 0.82 and 0.9), hamming 16 (≤ 20) → uncertain
    const b = makePhoto('b', {
      embedding: normalizeVector(Float32Array.from({ length: dim }, (_, i) => (i === 5 ? 1 : i === 6 ? 0.6 : 0))),
      dhash: '000000000000ffff',
      width: 1200,
      height: 800,
    });
    expect(buildSimilarGroups([a, b])).toEqual([]);
    const pairs = buildReviewPairs([a, b]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].kind).toBe('uncertain');
    expect(pairs[0].photoIds).toEqual(['a', 'b']);
  });

  it('does not group unrelated photos', () => {
    const a = makePhoto('a', { embedding: blob(1), dhash: '0000000000000000' });
    const b = makePhoto('b', { embedding: blob(2), dhash: 'ffffffffffffffff' });
    expect(buildSimilarGroups([a, b])).toEqual([]);
  });

  it('excludes exact duplicate copies (handled by SHA-256) from similarity', () => {
    const a = makePhoto('a', { embedding: vec(7), dhash: '0000000000000000' });
    const copy = makePhoto('copy', { embedding: vec(7), dhash: '0000000000000000' });
    const other = makePhoto('other', { embedding: vec(7), dhash: '0000000000000001' });
    const dups: DuplicateGroup[] = [
      { id: 'dup_x', hash: 'x', photoIds: ['a', 'copy'], reclaimableBytes: 1024, keepId: 'a' },
    ];
    const groups = buildSimilarGroups([a, copy, other], SIMILARITY_DEFAULTS, dups);
    expect(groups).toHaveLength(1);
    expect(groups[0].photoIds).not.toContain('copy');
    expect(groups[0].photoIds.sort()).toEqual(['a', 'other']);
  });

  it('chains transitive matches into one group and picks a deterministic suggested keeper', () => {
    const a = makePhoto('a', { embedding: vec(8), dhash: '0000000000000000', width: 4000, height: 3000 });
    const b = makePhoto('b', {
      embedding: Float32Array.from({ length: dim }, (_, i) => (i === 8 ? 0.9063 : i === 9 ? 0.4226 : 0)),
      dhash: '0000000000000001',
      width: 1200,
      height: 900,
    });
    const c = makePhoto('c', {
      embedding: Float32Array.from({ length: dim }, (_, i) => (i === 8 ? 0.6428 : i === 9 ? 0.766 : 0)),
      dhash: '0000000000000000',
      width: 1000,
      height: 750,
    });
    const groups = buildSimilarGroups([a, b, c]);
    expect(groups).toHaveLength(1);
    expect(groups[0].photoIds.sort()).toEqual(['a', 'b', 'c']);
    expect(groups[0].suggestedKeepId).toBe('a');
  });

  it('uses the LSH path for collections above the brute-force limit without losing an identical pair', () => {
    const thresholds = { ...SIMILARITY_DEFAULTS, bruteForceLimit: 4 };
    const photos: PhotoMeta[] = [];
    for (let i = 0; i < 12; i++) {
      photos.push(
        makePhoto(`p${i}`, {
          embedding: seededVector(dim, 100 + i),
          dhash: seededVector(dim, 200 + i).slice(0, 8).reduce((s, v) => s + (v > 0 ? 'f' : '0'), ''),
        }),
      );
    }
    // p3 and p9 are near-identical, p10 is an exact copy of p3's embedding & hash
    photos[10] = makePhoto('p10', {
      embedding: photos[3].embedding,
      dhash: photos[3].dhash,
      width: photos[3].width,
      height: photos[3].height,
    });
    photos[9] = makePhoto('p9', { embedding: photos[3].embedding, dhash: '0'.repeat(16) });
    photos[3] = makePhoto('p3', { embedding: photos[3].embedding, dhash: '0'.repeat(16) });
    const groups = buildSimilarGroups(photos, thresholds);
    const flat = groups.flatMap((g) => g.photoIds);
    expect(flat).toContain('p3');
    expect(flat).toContain('p9');
    expect(flat).toContain('p10');
    expect(new Set(flat).size).toBe(flat.length);
  });
});

describe('EmbeddingLSH', () => {
  it('is deterministic for a fixed seed and collides identical vectors', () => {
    const a = new EmbeddingLSH(32, 42);
    const b = new EmbeddingLSH(32, 42);
    const v = seededVector(32, 7);
    a.insert(0, v);
    a.insert(1, v);
    b.insert(0, v);
    b.insert(1, v);
    for (let t = 0; t < a.tables.length; t++) {
      const bucketsA = [...a.tables[t].values()];
      const bucketsB = [...b.tables[t].values()];
      expect(bucketsA).toEqual(bucketsB);
      expect(bucketsA.some((bucket) => bucket.includes(0) && bucket.includes(1))).toBe(true);
    }
  });
});
