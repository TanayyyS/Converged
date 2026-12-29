import type { DuplicateGroup, PhotoMeta, SimilarGroup, SimilarityKind } from '@/types/photo';

/* ------------------------------------------------------------------ memory */

/** Union–find (disjoint set) for O(α(n)) grouping. */
export class UnionFind {
  private parent: number[];
  private rank: number[];

  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
    this.rank = new Array(n).fill(0);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) root = this.parent[root];
    while (this.parent[x] !== root) {
      const next = this.parent[x];
      this.parent[x] = root;
      x = next;
    }
    return root;
  }

  union(a: number, b: number): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    if (this.rank[ra] < this.rank[rb]) this.parent[ra] = rb;
    else if (this.rank[ra] > this.rank[rb]) this.parent[rb] = ra;
    else {
      this.parent[rb] = ra;
      this.rank[ra]++;
    }
    return true;
  }
}

/* ------------------------------------------------------------ exact duplicates */

/**
 * Files that look like a manual or OS-made copy ("photo copy.jpg",
 * "photo (1).jpg", "photo - Copy.jpg") should lose a keeper tie-break against
 * the plainly named original.
 */
export function copyNameRank(name: string): number {
  const base = name.replace(/\.[^.]+$/, '').trim();
  return /\bcopy\b|\(\d+\)$|副本|kopie|kopie\b|copie\b/i.test(base) ? 1 : 0;
}

/** Groups photos whose SHA-256 of original bytes is identical. */
export function buildDuplicateGroups(photos: PhotoMeta[]): DuplicateGroup[] {
  const byHash = new Map<string, PhotoMeta[]>();
  for (const p of photos) {
    if (!p.sha256) continue;
    const list = byHash.get(p.sha256);
    if (list) list.push(p);
    else byHash.set(p.sha256, [p]);
  }
  const groups: DuplicateGroup[] = [];
  for (const [hash, members] of byHash) {
    if (members.length < 2) continue;
    // Prefer the earliest captured file as the original; tie-break on larger
    // size, then a non-"copy" name, then the older file, then alphabetical.
    const sorted = [...members].sort((a, b) => {
      const da = a.dateSource === 'exif' && a.dateTaken ? a.dateTaken : Number.POSITIVE_INFINITY;
      const db = b.dateSource === 'exif' && b.dateTaken ? b.dateTaken : Number.POSITIVE_INFINITY;
      return (
        da - db ||
        b.size - a.size ||
        copyNameRank(a.name) - copyNameRank(b.name) ||
        (a.lastModified || 0) - (b.lastModified || 0) ||
        a.name.localeCompare(b.name)
      );
    });
    const keepId = sorted[0].id;
    const reclaimableBytes = members.reduce((sum, m) => sum + (m.id === keepId ? 0 : m.size), 0);
    groups.push({ id: `dup_${hash.slice(0, 8)}`, hash, photoIds: sorted.map((m) => m.id), reclaimableBytes, keepId });
  }
  return groups;
}

/* ------------------------------------------------------------- perceptual hash */

/** Hamming distance between two equal-length hex strings. */
export function hammingHex(a: string, b: string): number {
  let dist = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist + Math.abs(a.length - b.length) * 4;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function normalizeVector(v: Float32Array): Float32Array {
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / norm;
  return out;
}

/* ------------------------------------------------------------- LSH candidates */

/** Deterministic PRNG so buckets are stable between runs (mulberry32). */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Random-hyperplane LSH: projects a 512-d embedding onto 16 random directions
 * and keeps the sign bits. Two near-identical photos collide with high
 * probability, so only colliding pairs need an exact cosine comparison.
 * Two independent tables are used to limit false negatives.
 */
export class EmbeddingLSH {
  private planes: Float32Array[];
  private bits = 16;
  readonly tables: Map<number, number[]>[];

  constructor(dim = 512, seed = 0x51a7, tableCount = 2) {
    const rand = mulberry32(seed);
    this.planes = Array.from({ length: tableCount * this.bits }, () => {
      const p = new Float32Array(dim);
      for (let d = 0; d < dim; d++) p[d] = rand() * 2 - 1;
      return p;
    });
    this.tables = Array.from({ length: tableCount }, () => new Map<number, number[]>());
  }

  /** Returns one 16-bit bucket key per table for index `idx`. */
  insert(idx: number, embedding: Float32Array): void {
    for (let t = 0; t < this.tables.length; t++) {
      let key = 0;
      for (let b = 0; b < this.bits; b++) {
        const plane = this.planes[t * this.bits + b];
        let dot = 0;
        const n = Math.min(plane.length, embedding.length);
        for (let d = 0; d < n; d++) dot += plane[d] * embedding[d];
        if (dot >= 0) key |= 1 << b;
      }
      const bucket = this.tables[t].get(key);
      if (bucket) bucket.push(idx);
      else this.tables[t].set(key, [idx]);
    }
  }
}

/* ----------------------------------------------------------- similar grouping */

export type SimilarityThresholds = {
  /** Minimum cosine for "looks like the same scene". */
  similarCosine: number;
  /** Lower bound considered as an uncertain match. */
  uncertainCosine: number;
  /** Max 64-bit dHash Hamming distance for a burst. */
  burstHamming: number;
  /** Max seconds between captures to be treated as a burst. */
  burstSeconds: number;
  /** Below this collection size, brute force is faster than LSH. */
  bruteForceLimit: number;
};

export const SIMILARITY_DEFAULTS: SimilarityThresholds = {
  similarCosine: 0.9,
  uncertainCosine: 0.82,
  burstHamming: 16,
  burstSeconds: 6,
  bruteForceLimit: 220,
};

type Pair = {
  i: number;
  j: number;
  cosine: number;
  hamming: number;
  secondsApart: number | null;
  aspectDiff: number;
  kind: SimilarityKind;
};

function aspectOf(p: PhotoMeta): number {
  return p.width && p.height ? p.width / p.height : 1;
}

function classifyPair(a: PhotoMeta, b: PhotoMeta, cos: number, ham: number, t: SimilarityThresholds): SimilarityKind | null {
  const aspectDiff = Math.abs(aspectOf(a) - aspectOf(b));
  const bothDated = a.dateSource === 'exif' && b.dateSource === 'exif' && a.dateTaken && b.dateTaken;
  const secondsApart = bothDated ? Math.abs(a.dateTaken! - b.dateTaken!) / 1000 : null;
  const closeInTime = secondsApart !== null && secondsApart <= t.burstSeconds;
  const sameAspect = aspectDiff < 0.02;

  if (closeInTime && sameAspect && ham <= t.burstHamming && cos >= t.uncertainCosine) return 'burst';
  if (cos >= t.similarCosine && ham <= 24) return 'similar';
  // Re-encoded / cropped edits keep a near-identical perceptual hash.
  if (ham <= 8 && cos >= t.uncertainCosine && sameAspect) return 'edited';
  if (cos >= t.similarCosine) return 'similar';
  if (cos >= t.uncertainCosine && ham <= 20) return 'uncertain';
  return null;
}

function bestOriginal(members: PhotoMeta[]): string {
  let best = members[0];
  let bestScore = -Infinity;
  for (const p of members) {
    const megapixels = ((p.width ?? 0) * (p.height ?? 0)) / 1e6;
    const sharp = Math.min(1, Math.max(0, p.colorStats?.edgeDensity ?? 0) * 2);
    const exposure = 1 - Math.min(1, Math.abs((p.colorStats?.brightness ?? 0.5) - 0.5) * 2);
    // Prefer the earliest capture inside a burst (usually the moment people posed).
    const timeBonus = p.dateTaken ? -p.dateTaken / 1e13 : 0;
    const score = megapixels * 0.5 + sharp * 0.3 + exposure * 0.2 + timeBonus;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best.id;
}

/**
 * Finds visually similar photos without an O(n²) sweep on large collections:
 *  - small collections: every pair is compared;
 *  - large collections: candidates come from random-hyperplane LSH buckets on
 *    the 512-d embedding, plus a perceptual-hash prefix index for edited copies
 *    (photos without an embedding).
 * Pairs are then scored exactly and grouped with union–find.
 */
export function buildSimilarGroups(
  photos: PhotoMeta[],
  thresholds: SimilarityThresholds = SIMILARITY_DEFAULTS,
  exactDuplicateGroups: DuplicateGroup[] = [],
): SimilarGroup[] {
  const dupCopy = new Set<string>();
  for (const g of exactDuplicateGroups) for (const id of g.photoIds) if (id !== g.keepId) dupCopy.add(id);

  // Exact duplicates are handled by SHA-256; keep the primary representative only.
  const items = photos.filter((p) => p.dhash && !dupCopy.has(p.id));
  const n = items.length;
  if (n < 2) return [];

  const candidatePairs = new Set<string>();
  const addPair = (i: number, j: number) => {
    if (i === j) return;
    const a = Math.min(i, j);
    const b = Math.max(i, j);
    candidatePairs.add(`${a}:${b}`);
  };

  if (n <= thresholds.bruteForceLimit) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) addPair(i, j);
  } else {
    const dim = items.find((p) => p.embedding)?.embedding?.length ?? 512;
    const lsh = new EmbeddingLSH(dim);
    items.forEach((p, i) => {
      if (p.embedding) lsh.insert(i, p.embedding);
    });
    for (const table of lsh.tables) {
      for (const bucket of table.values()) {
        // Guard against pathological buckets: cap comparisons per bucket.
        const limit = Math.min(bucket.length, 48);
        for (let x = 0; x < limit; x++) for (let y = x + 1; y < limit; y++) addPair(bucket[x], bucket[y]);
      }
    }
    // Perceptual-hash prefix index catches edits even when embeddings differ.
    const prefix = new Map<string, number[]>();
    items.forEach((p, i) => {
      const key = p.dhash!.slice(0, 4);
      const bucket = prefix.get(key);
      if (bucket) {
        for (const j of bucket.slice(-64)) addPair(i, j);
        bucket.push(i);
      } else prefix.set(key, [i]);
    });
  }

  const uf = new UnionFind(n);
  const edges: Pair[] = [];
  for (const key of candidatePairs) {
    const [i, j] = key.split(':').map(Number);
    const a = items[i];
    const b = items[j];
    const cos = a.embedding && b.embedding ? cosine(a.embedding, b.embedding) : 0;
    const ham = hammingHex(a.dhash!, b.dhash!);
    const kind = classifyPair(a, b, cos, ham, thresholds);
    if (!kind) continue;
    const bothDated = a.dateSource === 'exif' && b.dateSource === 'exif' && a.dateTaken && b.dateTaken;
    edges.push({
      i,
      j,
      cosine: cos,
      hamming: ham,
      secondsApart: bothDated ? Math.abs(a.dateTaken! - b.dateTaken!) / 1000 : null,
      aspectDiff: Math.abs(aspectOf(a) - aspectOf(b)),
      kind,
    });
    // "uncertain" is presented as a review hint, never merged into a group.
    if (kind !== 'uncertain') uf.union(i, j);
  }

  const clusters = new Map<number, Pair[]>();
  for (const e of edges) {
    if (e.kind === 'uncertain') continue;
    const root = uf.find(e.i);
    const list = clusters.get(root);
    if (list) list.push(e);
    else clusters.set(root, [e]);
  }

  const groups: SimilarGroup[] = [];
  for (const pairList of clusters.values()) {
    const memberIdx = new Set<number>();
    for (const e of pairList) {
      memberIdx.add(e.i);
      memberIdx.add(e.j);
    }
    if (memberIdx.size < 2) continue;
    const members = [...memberIdx].map((i) => items[i]);
    const kinds = pairList.map((e) => e.kind);
    const kind: SimilarityKind = kinds.includes('burst')
      ? 'burst'
      : kinds.includes('edited')
        ? 'edited'
        : 'similar';
    const evidence = pairList
      .sort((a, b) => b.cosine - a.cosine || a.hamming - b.hamming)
      .slice(0, 6)
      .map((e) => ({
        a: items[e.i].id,
        b: items[e.j].id,
        cosine: e.cosine,
        hamming: e.hamming,
        secondsApart: e.secondsApart,
      }));
    groups.push({
      id: `sim_${members[0].id}`,
      kind,
      photoIds: members.map((m) => m.id),
      evidence,
      suggestedKeepId: bestOriginal(members),
      excludedIds: [],
    });
  }

  return groups.sort((a, b) => b.photoIds.length - a.photoIds.length);
}

/** Pairwise "uncertain" hints are surfaced separately so they never auto-merge. */
export function buildReviewPairs(photos: PhotoMeta[], thresholds = SIMILARITY_DEFAULTS): SimilarGroup[] {
  const result: SimilarGroup[] = [];
  const items = photos.filter((p) => p.embedding && p.dhash).slice(0, 600);
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const cos = cosine(a.embedding!, b.embedding!);
      if (cos < thresholds.uncertainCosine || cos >= thresholds.similarCosine) continue;
      const ham = hammingHex(a.dhash!, b.dhash!);
      if (ham > 22) continue;
      result.push({
        id: `pair_${a.id}_${b.id}`,
        kind: 'uncertain',
        photoIds: [a.id, b.id],
        evidence: [{ a: a.id, b: b.id, cosine: cos, hamming: ham, secondsApart: null }],
        suggestedKeepId: bestOriginal([a, b]),
        excludedIds: [],
      });
    }
    if (result.length > 40) break;
  }
  return result;
}

export function bestOriginalId(members: PhotoMeta[]): string {
  return bestOriginal(members);
}
