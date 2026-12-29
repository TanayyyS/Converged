import { describe, expect, it } from 'vitest';
import {
  CATEGORY_COUNT,
  CLIP_LOGIT_SCALE,
  DEFAULT_THRESHOLDS,
  PROMPT_COUNT,
  PROMPT_MODEL,
  categoryBlurb,
  categoryTitle,
  classifyPhoto,
  scoreEmbedding,
  softmax,
} from '@/features/classification/classify';
import {
  documentLikelihood,
  heuristicClassify,
  screenshotLikelihood,
  type ImageSignals,
} from '@/features/classification/heuristics';
import { CATEGORIES } from '@/features/classification/categories';
import embeddings from '@/features/classification/prompt-embeddings.json';
import type { ColorStats } from '@/types/photo';

const baseStats: ColorStats = {
  brightness: 0.5,
  saturation: 0.3,
  edgeDensity: 0.1,
  flatRatio: 0.2,
  colorfulness: 0.3,
  greenDominance: 0,
  blueDominance: 0,
};

function signals(overrides: Partial<ImageSignals> = {}, stats: Partial<ColorStats> = {}): ImageSignals {
  return {
    width: 1600,
    height: 1200,
    type: 'image/jpeg',
    sharpness: 0.1,
    ...overrides,
    stats: { ...baseStats, ...stats },
  };
}

describe('precomputed prompt embeddings', () => {
  it('contains 22 scored categories, 512-d embeddings and a plausible prompt count', () => {
    expect(CATEGORY_COUNT).toBe(22);
    expect(Object.keys(embeddings.categories)).toHaveLength(22);
    expect(embeddings.dim).toBe(512);
    expect(PROMPT_COUNT).toBeGreaterThanOrEqual(22 * 4);
    expect(PROMPT_MODEL.toLowerCase()).toContain('clip');
    for (const c of CATEGORIES) {
      const entry = embeddings.categories[c.id as keyof typeof embeddings.categories];
      expect(entry, `missing embedding for ${c.id}`).toBeDefined();
      expect(entry.embedding).toHaveLength(512);
      expect(entry.prompts).toBeGreaterThanOrEqual(4);
      const norm = Math.sqrt(entry.embedding.reduce((s, v) => s + v * v, 0));
      expect(norm).toBeGreaterThan(0.9);
      expect(norm).toBeLessThan(1.1);
    }
  });
});

describe('softmax', () => {
  it('returns a normalised distribution', () => {
    const p = softmax([1, 2, 3]);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(p[2]).toBeGreaterThan(p[1]);
    expect(p[1]).toBeGreaterThan(p[0]);
  });

  it('is numerically stable for large logits and empty for no logits', () => {
    const p = softmax([1000, 1000]);
    expect(p[0]).toBeCloseTo(0.5, 6);
    expect(softmax([])).toEqual([]);
  });
});

describe('scoreEmbedding', () => {
  it('scores a category text vector as that category with near-certain probability', () => {
    const target = 'sunset' as keyof typeof embeddings.categories;
    const vec = Float32Array.from(embeddings.categories[target].embedding);
    const { suggestions, topScore, margin } = scoreEmbedding(vec);
    expect(suggestions).toHaveLength(22);
    expect(suggestions[0].id).toBe(target);
    expect(topScore).toBeGreaterThan(0.9);
    expect(margin).toBeGreaterThan(0.5);
    // scores descend and sum to 1
    expect(suggestions.reduce((s, x) => s + x.score, 0)).toBeCloseTo(1, 5);
    for (let i = 1; i < suggestions.length; i++) expect(suggestions[i - 1].score).toBeGreaterThanOrEqual(suggestions[i].score);
  });

  it('is scale-invariant (normalises the image embedding)', () => {
    const vec = Float32Array.from(embeddings.categories['food'].embedding);
    const scaled = vec.map((v) => v * 7);
    expect(scoreEmbedding(scaled).suggestions[0].id).toBe('food');
    expect(scoreEmbedding(scaled).topScore).toBeCloseTo(scoreEmbedding(vec).topScore, 5);
  });

  it('produces the top-scoring category for every stored text vector (sanity on the real file)', () => {
    for (const id of Object.keys(embeddings.categories)) {
      const vec = Float32Array.from(embeddings.categories[id as keyof typeof embeddings.categories].embedding);
      expect(scoreEmbedding(vec).suggestions[0].id, id).toBe(id);
    }
  });

  it('gives a low margin for a blend of two category vectors', () => {
    const a = embeddings.categories.sunset.embedding;
    const b = embeddings.categories.water.embedding;
    const blend = Float32Array.from(a, (v, i) => v + b[i]);
    const { suggestions, margin, topScore } = scoreEmbedding(blend);
    expect(['sunset', 'water']).toContain(suggestions[0].id);
    expect(topScore).toBeLessThan(0.9);
    expect(margin).toBeLessThan(0.35);
    expect(CLIP_LOGIT_SCALE).toBe(100);
  });
});

describe('classifyPhoto', () => {
  it('routes missing embeddings to a clearly-labelled heuristic fallback that always needs review', () => {
    const result = classifyPhoto({ embedding: null, signals: signals() });
    expect(result.engine).toBe('heuristic');
    expect(result.needsReview).toBe(true);
    expect(result.suggestions).toEqual([{ id: result.primary, score: 0.5 }]);
    expect(result.margin).toBe(0);
    expect(['screenshots', 'documents', 'night', 'sunset', 'nature', 'food', 'other']).toContain(result.primary);
  });

  it('classifies a confident CLIP match with engine "clip"', () => {
    const vec = Float32Array.from(embeddings.categories.food.embedding);
    const result = classifyPhoto({ embedding: vec, signals: signals() });
    expect(result.engine).toBe('clip');
    expect(result.primary).toBe('food');
    expect(result.needsReview).toBe(false);
    expect(result.tags[0]).toBe('food');
    expect(result.topScore).toBeGreaterThan(0.9);
    expect(result.suggestions.length).toBeLessThanOrEqual(6);
  });

  it('routes low-confidence results to review (top score below threshold)', () => {
    // Near-uniform embedding → flat softmax.
    const vec = new Float32Array(512);
    const result = classifyPhoto({ embedding: vec, signals: signals() });
    expect(result.engine).toBe('clip');
    expect(result.needsReview).toBe(true);
    expect(result.topScore).toBeLessThan(DEFAULT_THRESHOLDS.reviewTopScore);
    expect(result.topScore).toBeCloseTo(1 / 22, 5);
    expect(result.margin).toBeCloseTo(0, 6);
  });

  it('routes ambiguous results to review (margin below threshold) and honours custom thresholds', () => {
    const a = embeddings.categories.sunset.embedding;
    const b = embeddings.categories.water.embedding;
    const blend = Float32Array.from(a, (v, i) => v + b[i]);
    const strict = classifyPhoto({
      embedding: blend,
      signals: signals(),
      thresholds: { reviewTopScore: 0.9, reviewMargin: 0.9 },
    });
    expect(strict.needsReview).toBe(true);
    const lenient = classifyPhoto({
      embedding: blend,
      signals: signals(),
      thresholds: { reviewTopScore: 0, reviewMargin: 0 },
    });
    expect(lenient.needsReview).toBe(false);
  });

  it('never lets pixel heuristics overrule a confident CLIP label', () => {
    const vec = Float32Array.from(embeddings.categories.food.embedding);
    const ui = signals(
      { width: 1170, height: 2532, type: 'image/png', sharpness: 0.4 },
      { flatRatio: 0.62, edgeDensity: 0.11, colorfulness: 0.05 },
    );
    expect(screenshotLikelihood(ui)).toBeGreaterThanOrEqual(0.72);
    const result = classifyPhoto({ embedding: vec, signals: ui });
    expect(result.primary).toBe('food');
    expect(result.needsReview).toBe(false);
    expect(result.tags[0]).toBe('food');
    expect(result.suggestions[0].id).toBe('food');
  });

  it('breaks an uncertain CLIP tie towards screenshots and keeps it in review', () => {
    // A flat (zero) embedding gives every category the same score → needsReview.
    const uncertain = new Float32Array(512);
    const ui = signals(
      { width: 1170, height: 2532, type: 'image/png', sharpness: 0.4 },
      { flatRatio: 0.62, edgeDensity: 0.11, colorfulness: 0.05 },
    );
    const result = classifyPhoto({ embedding: uncertain, signals: ui });
    expect(result.engine).toBe('clip');
    expect(result.needsReview).toBe(true);
    expect(result.primary).toBe('screenshots');
    expect(result.tags[0]).toBe('screenshots');
    // The model scores were not fabricated: every suggestion is the real 1/22.
    expect(result.suggestions.every((s) => Math.abs(s.score - 1 / 22) < 1e-6)).toBe(true);
  });

  it('breaks an uncertain CLIP tie towards documents for bright, flat, text-like scans', () => {
    const uncertain = new Float32Array(512);
    const scan = signals({ width: 1240, height: 1754 }, { brightness: 0.85, saturation: 0.05, flatRatio: 0.45, edgeDensity: 0.12, colorfulness: 0.03 });
    expect(documentLikelihood(scan)).toBeGreaterThanOrEqual(0.78);
    expect(screenshotLikelihood(scan)).toBeLessThan(0.4);
    const result = classifyPhoto({ embedding: uncertain, signals: scan });
    expect(result.primary).toBe('documents');
    expect(result.needsReview).toBe(true);
    expect(result.tags[0]).toBe('documents');
  });

  it('never claims identity or sensitive attributes in tags', () => {
    const vec = Float32Array.from(embeddings.categories.people.embedding);
    const result = classifyPhoto({ embedding: vec, signals: signals() });
    const allowed = new Set<string>(CATEGORIES.map((c) => c.id));
    for (const tag of result.tags) expect(allowed.has(tag)).toBe(true);
    expect(result.tags).not.toContain('needs-review');
  });
});

describe('heuristics', () => {
  it('screenshot likelihood rewards flat crisp PNGs at device aspect ratios', () => {
    const ui = screenshotLikelihood(signals({ width: 1170, height: 2532, type: 'image/png', sharpness: 0.3 }, { flatRatio: 0.6, edgeDensity: 0.1, colorfulness: 0.1 }));
    const photo = screenshotLikelihood(signals({ width: 6000, height: 4000 }, { flatRatio: 0.05, edgeDensity: 0.2, colorfulness: 0.6 }));
    expect(ui).toBeGreaterThan(0.7);
    expect(photo).toBeLessThan(0.2);
  });

  it('does not flag 3:2 landscape photos with a flat sky as screenshots', () => {
    // Real signals measured from a 1200×800 mountain JPEG: flat sky + crisp ridges.
    const landscape = signals(
      { width: 1200, height: 800, type: 'image/jpeg', sharpness: 0.49 },
      { flatRatio: 0.47, edgeDensity: 0.35, colorfulness: 0.11 },
    );
    expect(screenshotLikelihood(landscape)).toBeLessThan(0.5);
    // A 1200×798 beach JPEG with a very flat sky.
    const beach = signals(
      { width: 1200, height: 798, type: 'image/jpeg', sharpness: 0.21 },
      { flatRatio: 0.63, edgeDensity: 0.16, colorfulness: 0.11 },
    );
    expect(screenshotLikelihood(beach)).toBeLessThan(0.6);
  });

  it('document likelihood rewards bright, low-saturation, flat images and penalises dark ones', () => {
    const doc = documentLikelihood(signals({ width: 1240, height: 1754 }, { brightness: 0.85, saturation: 0.05, flatRatio: 0.45, edgeDensity: 0.12, colorfulness: 0.03 }));
    const night = documentLikelihood(signals({}, { brightness: 0.1, saturation: 0.05, flatRatio: 0.7, edgeDensity: 0.12, colorfulness: 0.05 }));
    expect(doc).toBeGreaterThanOrEqual(0.78);
    expect(night).toBeLessThan(0.3);
  });

  it('heuristicClassify maps coarse palettes to expected fallback buckets', () => {
    expect(heuristicClassify(signals({ width: 1170, height: 2532, type: 'image/png', sharpness: 0.4 }, { flatRatio: 0.62, edgeDensity: 0.11, colorfulness: 0.05 })).id).toBe('screenshots');
    expect(heuristicClassify(signals({}, { brightness: 0.08 })).id).toBe('night');
    expect(heuristicClassify(signals({}, { brightness: 0.6, saturation: 0.6, colorfulness: 0.6, edgeDensity: 0.05 })).id).toBe('sunset');
    expect(heuristicClassify(signals({}, { greenDominance: 0.2, edgeDensity: 0.2 })).id).toBe('nature');
    expect(heuristicClassify(signals({}, { saturation: 0.6, edgeDensity: 0.25, brightness: 0.5 })).id).toBe('food');
    expect(heuristicClassify(signals({}, { brightness: 0.5, saturation: 0.1, colorfulness: 0.1, edgeDensity: 0.01, flatRatio: 0.05, greenDominance: 0, blueDominance: 0 })).id).toBe('other');
  });
});

describe('category helpers', () => {
  it('titles and blurbs resolve for real categories and needs-review', () => {
    expect(categoryTitle('food')).toBe('Food & Drinks');
    expect(categoryTitle('needs-review')).toBe('Needs Review');
    expect(categoryBlurb('food')).toContain('Meals');
    expect(categoryBlurb('needs-review')).toBe('Uncertain results');
  });
});
