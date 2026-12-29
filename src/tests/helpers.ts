import type { ColorStats, PhotoMeta } from '@/types/photo';

export function makeFile(name = 'photo.jpg', type = 'image/jpeg', bytes: Uint8Array | string = 'jpeg-bytes'): File {
  const content = typeof bytes === 'string' ? bytes : (bytes as unknown as BlobPart);
  return new File([content], name, { type, lastModified: Date.UTC(2025, 0, 1) });
}

const NEUTRAL_STATS: ColorStats = {
  brightness: 0.5,
  saturation: 0.25,
  edgeDensity: 0.1,
  flatRatio: 0.2,
  colorfulness: 0.3,
  greenDominance: 0,
  blueDominance: 0,
};

export function makePhoto(id: string, overrides: Partial<PhotoMeta> = {}): PhotoMeta {
  const name = overrides.name ?? `${id}.jpg`;
  return {
    id,
    name,
    size: 1024,
    type: 'image/jpeg',
    lastModified: Date.UTC(2025, 0, 1),
    file: makeFile(name),
    status: 'analysed',
    width: 1200,
    height: 900,
    colorStats: { ...NEUTRAL_STATS },
    ...overrides,
  };
}

/** Deterministic unit vector of `dim` dimensions, e.g. basis(3, 1) → [0,1,0]. */
export function basis(dim: number, axis: number, scale = 1): Float32Array {
  const v = new Float32Array(dim);
  v[axis] = scale;
  return v;
}

/** Deterministic pseudo-random vector with a given seed. */
export function seededVector(dim: number, seed: number): Float32Array {
  let t = seed >>> 0;
  const v = new Float32Array(dim);
  for (let i = 0; i < dim; i++) {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    r = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    v[i] = r * 2 - 1;
  }
  return v;
}
