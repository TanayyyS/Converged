/**
 * Fetches the assets Converged serves from its own origin, so inference and
 * styling never touch a third-party CDN at runtime.
 *
 *  1. CLIP ViT-B/32 vision encoder (Xenova/clip-vit-base-patch32, MIT):
 *     small JSON configs via fetch, the ~89 MB ONNX weights via
 *     scripts/fetch-hf.mjs (parallel curl ranges + SHA-256 verification).
 *     The text encoder is NOT shipped — category prompt embeddings are
 *     precomputed once by scripts/build-embeddings.mjs.
 *  2. ONNX Runtime Web WASM binaries copied from the installed
 *     onnxruntime-web package (no CDN download).
 *
 * Usage: npm run models:download
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main';
const OUT = join(ROOT, 'public/models/clip-vision');

const VISION_ONNX = {
  remote: 'onnx/vision_model_quantized.onnx',
  local: 'onnx/vision_model_quantized.onnx',
  bytes: 89_117_001,
  sha256: '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299',
};

async function sha256File(path) {
  const hash = createHash('sha256');
  hash.update(await readFile(path));
  return hash.digest('hex');
}

async function ensureJson(remote, local) {
  const target = join(OUT, local);
  try {
    const info = await stat(target);
    if (info.size > 100) {
      console.log(`exists   ${local} (${info.size} B)`);
      return;
    }
  } catch {
    /* download below */
  }
  const res = await fetch(`${BASE}/${remote}`);
  if (!res.ok) throw new Error(`${remote}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(target, buf);
  console.log(`saved    ${local} (${buf.length} B)`);
}

await mkdir(join(OUT, 'onnx'), { recursive: true });
await ensureJson('config.json', 'config.json');
await ensureJson('preprocessor_config.json', 'preprocessor_config.json');

// Vision encoder — verified by exact byte length and SHA-256.
const onnxTarget = join(OUT, VISION_ONNX.local);
let onnxOk = false;
try {
  const info = await stat(onnxTarget);
  if (info.size === VISION_ONNX.bytes && (await sha256File(onnxTarget)) === VISION_ONNX.sha256) {
    onnxOk = true;
    console.log(`verified ${VISION_ONNX.local} (${(info.size / 1e6).toFixed(1)} MB, sha256 ok)`);
  } else {
    console.warn(`re-downloading ${VISION_ONNX.local}: existing file failed verification`);
  }
} catch {
  /* download below */
}
if (!onnxOk) {
  console.log(`fetching ${VISION_ONNX.remote} via scripts/fetch-hf.mjs …`);
  await new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [
        join(ROOT, 'scripts/fetch-hf.mjs'),
        `${BASE}/${VISION_ONNX.remote}`,
        onnxTarget,
        VISION_ONNX.sha256,
        '2048',
        '6',
      ],
      { stdio: 'inherit' },
      (err) => (err ? reject(err) : resolve()),
    );
    child.on('error', reject);
  });
}

// ONNX Runtime Web WASM binaries, copied from the installed package.
const require = createRequire(import.meta.url);
const ortDist = join(dirname(require.resolve('onnxruntime-web/package.json')), 'dist');
const ortOut = join(ROOT, 'public/ort');
const ortFiles = [
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
];
await mkdir(ortOut, { recursive: true });
for (const file of ortFiles) {
  await copyFile(join(ortDist, file), join(ortOut, file));
  const info = await stat(join(ortOut, file));
  console.log(`copied   ort/${file} (${(info.size / 1e6).toFixed(1)} MB)`);
}

console.log('\nAssets ready. Prompt embeddings: src/features/classification/prompt-embeddings.json');
console.log('Rebuild them with `npm run models:embeddings` (needs the cached text model in .cache/clip-text/model).');
