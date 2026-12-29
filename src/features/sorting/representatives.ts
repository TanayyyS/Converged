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
