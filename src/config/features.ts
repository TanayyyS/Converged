/**
 * Product facts and feature flags. Everything here is honest about what ships:
 * no accounts, no analytics, and no cloud vault backend exists in this build.
 */

export const FEATURES = {
  accounts: false,
  analytics: false,
  cloudUploads: false,
  /** Optional encrypted cloud vault — architecture documented, not configured. */
  cloudVault: false,
} as const;

export const MODEL_FACTS = {
  name: 'CLIP ViT-B/32',
  format: 'ONNX · quantised q8',
  source: 'Xenova/clip-vit-base-patch32',
  license: 'MIT',
  downloadBytes: 89_117_001,
  embeddingDim: 512,
  categoryCount: 22,
} as const;

export const TRUST_LINE = 'No uploads. No account. Originals untouched.';

export const SUPPORTED_FORMATS = 'JPEG, PNG, WebP & AVIF';
