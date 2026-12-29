import type { ColorStats } from '@/types/photo';

/**
 * Interpretable hand-written signals derived from a 32×32 thumbnail.
 * These are deliberately NOT a classifier on their own — they calibrate the
 * CLIP result and power a clearly-labelled fallback when the model cannot run.
 */

export type ImageSignals = {
  width: number;
  height: number;
  type: string;
  stats: ColorStats;
  /** Laplacian variance normalised to 0..1 — relative sharpness. */
  sharpness: number;
};

// Device screen ratios only — 3:2 is a camera ratio and must not count.
const DEVICE_RATIOS = [9 / 19.5, 9 / 16, 9 / 20, 9 / 21, 3 / 4, 10 / 16, 16 / 10, 16 / 9, 4 / 3];

export function aspectRatio(width: number, height: number): number {
  return height > 0 ? width / height : 1;
}

/**
 * Likelihood that an image is a screenshot or captured screen.
 * Screenshots are flat (large uniform regions), crisp-edged (UI text and
 * borders), frequently match a device aspect ratio, and are often PNG.
 */
export function screenshotLikelihood(s: ImageSignals): number {
  const { stats } = s;
  let score = 0;
  const ratio = aspectRatio(s.width, s.height);
  if (DEVICE_RATIOS.some((r) => Math.abs(ratio - r) < 0.03)) score += 0.16;
  // Screenshots are lossless PNG far more often than camera photographs are.
  if (/png/i.test(s.type)) score += 0.16;
  else if (/webp|avif/i.test(s.type)) score += 0.06;
  // Large uniform regions (backgrounds, cards) with crisp edges — but not the
  // texture-heavy edge density of foliage, clouds or fabric.
  if (stats.flatRatio > 0.55 && stats.edgeDensity > 0.055 && stats.edgeDensity < 0.4) score += 0.34;
  else if (stats.flatRatio > 0.42 && stats.edgeDensity > 0.07 && stats.edgeDensity < 0.35) score += 0.2;
  if (stats.colorfulness < 0.12) score += 0.12;
  // Very small UI text creates dense high-frequency edges while the image is sharp.
  if (s.sharpness > 0.22 && stats.edgeDensity > 0.09) score += 0.12;
  if (s.width >= 2000 && s.height >= 2000) score -= 0.2;
  return Math.max(0, Math.min(1, score));
}

/** Likelihood that an image is a paper document, receipt or ticket. */
export function documentLikelihood(s: ImageSignals): number {
  const { stats } = s;
  let score = 0;
  if (stats.brightness > 0.62 && stats.saturation < 0.22) score += 0.35;
  if (stats.flatRatio > 0.42) score += 0.22;
  if (stats.edgeDensity > 0.045 && stats.edgeDensity < 0.28) score += 0.2;
  if (stats.colorfulness < 0.14) score += 0.12;
  const ratio = aspectRatio(s.width, s.height);
  if (ratio < 0.9 || ratio > 1.15) score -= 0.08; // documents are often portrait-ish / A4
  if (stats.brightness < 0.45) score -= 0.25;
  return Math.max(0, Math.min(1, score));
}

/**
 * Last-resort local classifier from colour statistics only.
 * Honest by construction: it can only distinguish coarse palettes and is
 * always reported with engine: 'heuristic' and routed through review.
 */
export function heuristicClassify(s: ImageSignals & { hasDate?: boolean }): { id: string; tags: string[] } {
  const { stats } = s;
  const screenshot = screenshotLikelihood(s);
  const document = documentLikelihood(s);
  if (screenshot >= 0.62) return { id: 'screenshots', tags: ['screenshots'] };
  if (document >= 0.66) return { id: 'documents', tags: ['documents'] };
  if (stats.brightness < 0.16) return { id: 'night', tags: ['night', 'other'] };
  // Warm low-saturation bright sky tends to be sunrise / sunset.
  if (stats.brightness > 0.45 && stats.saturation > 0.35 && stats.colorfulness > 0.4 && stats.edgeDensity < 0.12) {
    return { id: 'sunset', tags: ['sunset', 'nature'] };
  }
  // Greens and blues dominate outdoor natural scenes.
  if ((stats.greenDominance > 0.08 || stats.blueDominance > 0.12) && stats.edgeDensity > 0.12) {
    return { id: 'nature', tags: ['nature'] };
  }
  if (stats.saturation > 0.4 && stats.edgeDensity > 0.16 && stats.brightness > 0.35) {
    return { id: 'food', tags: ['food'] };
  }
  return { id: 'other', tags: ['other'] };
}
