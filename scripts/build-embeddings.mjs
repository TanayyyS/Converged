/**
 * Build-time only: computes CLIP text embeddings for every category prompt so
 * the browser never has to download or run the text encoder (~64 MB).
 *
 * Reads the cached text model from .cache/clip-text/model (populated once by
 * `scripts/build-embeddings.mjs --fetch` / `scripts/fetch-text-model.mjs`).
 *
 * Output: src/features/classification/prompt-embeddings.json
 * Run:    npm run models:embeddings   (requires the cached model)
 */
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { CATEGORIES } from '../src/features/classification/categories.ts';

const CACHE = '.cache/clip-text';
const MODEL_DIR = `${CACHE}/model`;

const required = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'vocab.json', 'merges.txt', 'onnx/text_model_quantized.onnx'];
for (const file of required) {
  try {
    const info = await stat(`${MODEL_DIR}/${file}`);
    if (info.size < 64) throw new Error('too small');
  } catch {
    console.error(`Missing ${MODEL_DIR}/${file}. Fetch the text model first (see docs/MODEL.md).`);
    process.exit(1);
  }
}

const { env, AutoTokenizer, CLIPTextModelWithProjection } = await import('@huggingface/transformers');
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = `${CACHE}/`;
env.useBrowserCache = false;

const modelId = 'model';
const tokenizer = await AutoTokenizer.from_pretrained(modelId);
const textModel = await CLIPTextModelWithProjection.from_pretrained(modelId, { dtype: 'q8' });

const out = { model: 'Xenova/clip-vit-base-patch32', dim: 512, dtype: 'q8', categories: {} };

for (const cat of CATEGORIES) {
  const inputs = tokenizer(cat.prompts, { padding: true, truncation: true });
  const { text_embeds } = await textModel(inputs);
  const data = text_embeds.data;
  const dim = text_embeds.dims[1];
  const mean = new Float32Array(dim);
  for (let p = 0; p < cat.prompts.length; p++) {
    // Normalise each prompt embedding, then average (prompt ensembling).
    let norm = 0;
    for (let d = 0; d < dim; d++) norm += data[p * dim + d] ** 2;
    norm = Math.sqrt(norm) || 1;
    for (let d = 0; d < dim; d++) mean[d] += data[p * dim + d] / norm;
  }
  let norm = 0;
  for (let d = 0; d < dim; d++) norm += mean[d] ** 2;
  norm = Math.sqrt(norm) || 1;
  const embedding = Array.from(mean, (v) => Number((v / norm).toFixed(6)));
  out.categories[cat.id] = { prompts: cat.prompts.length, embedding };
  console.log('embedded', cat.id, cat.prompts.length, 'prompts');
}

await mkdir('src/features/classification', { recursive: true });
const json = JSON.stringify(out);
await writeFile('src/features/classification/prompt-embeddings.json', json);
console.log('wrote prompt-embeddings.json', (json.length / 1024).toFixed(1) + ' kB');
