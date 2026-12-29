/**
 * Release choreography — pure and deterministic.
 *
 * Every accepted photograph must be delivered exactly once, round-robin across
 * folders so destinations are interleaved rather than bulk-filled. The step is
 * derived from the real photo count so small collections feel deliberate and
 * large ones stay brisk, with a hard time budget.
 */

export type ScheduleFolder = { id: string; photoIds: string[] };

export type ReleaseSlot = {
  id: string;
  folderId: string;
  /** When this photograph starts emerging, in milliseconds from release start. */
  delayMs: number;
};

export type ScheduleOptions = {
  /** Preferred total spread of release starts. */
  windowMs?: number;
  maxStepMs?: number;
  minStepMs?: number;
};

export const RELEASE_DEFAULTS = {
  windowMs: 2000,
  maxStepMs: 28,
  minStepMs: 10,
} as const;

export function roundRobinPhotos(folders: ScheduleFolder[]): { id: string; folderId: string }[] {
  const queues = folders.map((f) => ({ id: f.id, items: [...f.photoIds] })).filter((q) => q.items.length > 0);
  const seen = new Set<string>();
  const ordered: { id: string; folderId: string }[] = [];
  let remaining = queues.reduce((n, q) => n + q.items.length, 0);
  let qi = 0;
  let guard = 0;
  while (remaining > 0 && queues.length > 0 && guard < 1_000_000) {
    guard++;
    const q = queues[qi % queues.length];
    qi++;
    const id = q.items.shift();
    if (!id) continue;
    remaining--;
    if (seen.has(id)) continue;
    seen.add(id);
    ordered.push({ id, folderId: q.id });
  }
  return ordered;
}

export function buildReleaseSchedule(
  folders: ScheduleFolder[],
  options: ScheduleOptions = {},
): ReleaseSlot[] {
  const { windowMs, maxStepMs, minStepMs } = { ...RELEASE_DEFAULTS, ...options };
  const ordered = roundRobinPhotos(folders);
  const n = ordered.length;
  if (n === 0) return [];
  const step = Math.min(maxStepMs, Math.max(minStepMs, windowMs / n));
  return ordered.map((item, idx) => ({
    id: item.id,
    folderId: item.folderId,
    delayMs: Math.round(idx * step),
  }));
}

/** Total time until the last photograph starts emerging (excluding its flight). */
export function releaseSpreadMs(slots: ReleaseSlot[]): number {
  if (slots.length === 0) return 0;
  return slots[slots.length - 1].delayMs;
}
