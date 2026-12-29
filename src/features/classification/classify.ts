import type { CategoryId, CategoryResult, CategorySuggestion } from '@/types/photo';
import { CATEGORIES, CATEGORY_BY_ID, NEEDS_REVIEW } from './categories';
import { documentLikelihood, heuristicClassify, screenshotLikelihood, type ImageSignals } from './heuristics';
import embeddingsData from './prompt-embeddings.json';

export type PromptEmbeddingsFile = {
  model: string;
  dim: number;
  dtype: string;
  categories: Record<string, { prompts: number; embedding: number[] }>;
};

const PROMPTS = embeddingsData as PromptEmbeddingsFile;

/** CLIP's learned logit scale (exp(4.6052) ≈ 100) for ViT-B/32. */
export const CLIP_LOGIT_SCALE = 100;

/** Categories scored by CLIP — `needs-review` is a routing decision, not a class. */
const SCORED = CATEGORIES.filter((c) => PROMPTS.categories[c.id]);

const textVectors = new Map<CategoryId, Float32Array>(
  SCORED.map((c) => {
    const f = new Float32Array(PROMPTS.dim);
    const src = PROMPTS.categories[c.id].embedding;
    for (let i = 0; i < Math.min(f.length, src.length); i++) f[i] = src[i];
    return [c.id, f];
  }),
);

export type ClassifierThresholds = {
  /** Below this softmax probability the result is routed to Needs Review. */
  reviewTopScore: number;
  /** Below this gap between top-1 and top-2 the result is routed to review. */
  reviewMargin: number;
};

export const DEFAULT_THRESHOLDS: ClassifierThresholds = {
  /** Below ~35% top-1 mass across 22 classes the model is not confident enough. */
  reviewTopScore: 0.35,
  /** A runner-up within 15 points means the top two raw cosines are nearly tied. */
  reviewMargin: 0.15,
};

export function softmax(logits: number[]): number[] {
  if (logits.length === 0) return [];
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

export type ClipScores = {
  suggestions: CategorySuggestion[];
  topScore: number;
  margin: number;
};

/**
 * Zero-shot CLIP inference: cosine similarity between the L2-normalised image
 * embedding and each category's prompt-ensembled text embedding, scaled by
 * CLIP's logit scale and passed through softmax. Pure function — no I/O.
 */
export function scoreEmbedding(embedding: Float32Array): ClipScores {
  let norm = 0;
  for (let i = 0; i < embedding.length; i++) norm += embedding[i] * embedding[i];
  norm = Math.sqrt(norm) || 1;

  const ids: CategoryId[] = [];
  const logits: number[] = [];
  for (const cat of SCORED) {
    const t = textVectors.get(cat.id)!;
    let dot = 0;
    const n = Math.min(embedding.length, t.length);
    for (let d = 0; d < n; d++) dot += (embedding[d] / norm) * t[d];
    ids.push(cat.id);
    logits.push(CLIP_LOGIT_SCALE * dot);
  }
  const probs = softmax(logits);
  const suggestions: CategorySuggestion[] = probs
    .map((score, i) => ({ id: ids[i], score }))
    .sort((a, b) => b.score - a.score);
  const topScore = suggestions[0]?.score ?? 0;
  const margin = topScore - (suggestions[1]?.score ?? 0);
  return { suggestions, topScore, margin };
}

export type ClassificationInput = {
  embedding?: Float32Array | null;
  signals: ImageSignals;
  thresholds?: ClassifierThresholds;
};

/**
 * Turns raw model output + interpretable signals into a routing decision.
 * `needsReview` is set when the model is unsure, when two classes are close,
 * or when the engine had to fall back to heuristics.
 */
export function classifyPhoto(input: ClassificationInput): CategoryResult {
  const { embedding, signals } = input;
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;
  const screenshot = screenshotLikelihood(signals);
  const document = documentLikelihood(signals);

  if (!embedding) {
    const h = heuristicClassify(signals);
    const result: CategoryResult = {
      primary: h.id as CategoryId,
      suggestions: [{ id: h.id as CategoryId, score: 0.5 }],
      topScore: 0.5,
      margin: 0,
      needsReview: true,
      engine: 'heuristic',
      tags: h.tags as CategoryId[],
    };
    return result;
  }

  const { suggestions, topScore, margin } = scoreEmbedding(embedding);
  let primary = suggestions[0].id;
  const needsReview = topScore < thresholds.reviewTopScore || margin < thresholds.reviewMargin;
  const tags: CategoryId[] = suggestions.slice(0, 3).filter((s) => s.score >= 0.08).map((s) => s.id);
  if (tags.length === 0) tags.push(primary);

  // Structural cues never overrule a confident CLIP label: landscape photos
  // have flat skies too. They only break ties the model is already unsure
  // about, and such a tie-break still goes to Needs Review.
  if (needsReview) {
    if (primary !== 'screenshots' && screenshot >= 0.72) {
      primary = 'screenshots';
      if (!tags.includes('screenshots')) tags.unshift('screenshots');
    } else if (primary !== 'documents' && document >= 0.78 && screenshot < 0.4) {
      primary = 'documents';
      if (!tags.includes('documents')) tags.unshift('documents');
    }
  }

  return {
    primary,
    suggestions: suggestions.slice(0, 6),
    topScore,
    margin,
    needsReview,
    engine: 'clip',
    tags: tags.slice(0, 3),
  };
}

/** Human title for the primary category or Needs Review. */
export function categoryTitle(id: CategoryId): string {
  return (id === 'needs-review' ? NEEDS_REVIEW : CATEGORY_BY_ID[id])?.title ?? 'Other';
}

export function categoryBlurb(id: CategoryId): string {
  return CATEGORY_BY_ID[id]?.blurb ?? '';
}

export const PROMPT_MODEL = PROMPTS.model;
export const PROMPT_COUNT = Object.values(PROMPTS.categories).reduce((n, c) => n + c.prompts, 0);
export const CATEGORY_COUNT = SCORED.length;
