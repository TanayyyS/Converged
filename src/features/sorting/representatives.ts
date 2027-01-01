import type { PhotoMeta } from '@/types/photo';
/** Deterministic evenly spaced subset (includes first and last item). */
export function evenlyPick<T>(items: T[], cap: number): T[] {
  if (cap <= 0) return [];
  if (items.length <= cap) return [...items];
  const out: T[] = [];
  const n = items.length;
  for (let i = 0; i < cap; i++) {
    const idx = Math.round((i * (n - 1)) / (cap - 1));
    out.push(items[idx]);
  }
  return out;
}
export function representatives(photos: PhotoMeta[], compact: boolean) {
  const pool = photos.filter((p) => p.thumbUrl);
  const cap = compact ? 4 : 8;
  const distinct = new Map<string, string>();
  for (const p of pool) {
    const key = p.sha256 ?? p.id;
    if (!distinct.has(key)) distinct.set(key, p.id);
  }
  return evenlyPick(pool.length > cap ? [...distinct.values()] : pool.map((p) => p.id), cap);
}
