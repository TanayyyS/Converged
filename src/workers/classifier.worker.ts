/// <reference lib="webworker" />
/**
 * On-device CLIP vision encoder (ONNX Runtime Web, quantised ViT-B/32).
 * Assets are self-hosted under /models/clip-vision and /ort, so inference makes
 * no network requests once the model is cached by the browser.
 */
import { env, CLIPVisionModelWithProjection, Tensor } from '@huggingface/transformers';

type LoadRequest = { type: 'load' };
type EmbedRequest = { type: 'embed'; id: string; blob: Blob };
type Incoming = LoadRequest | EmbedRequest;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const SIZE = 224;
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const STD = [0.26862954, 0.26130258, 0.27577711];

let modelPromise: Promise<CLIPVisionModelWithProjection> | null = null;
let lastProgress = 0;

function configureEnv(): void {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = '/models/';
  env.useBrowserCache = true;
  env.useCustomCache = false;
  const wasm = env.backends.onnx.wasm;
  if (wasm) {
    // Self-hosted ORT (no CDN): the WebGPU/JSEP build is what transformers.js
    // loads in browsers, so point both the factory and binary at /ort/.
    const base = new URL('/ort/', ctx.location.origin).href;
    (wasm as unknown as { wasmPaths: { mjs: string; wasm: string } }).wasmPaths = {
      mjs: `${base}ort-wasm-simd-threaded.jsep.mjs`,
      wasm: `${base}ort-wasm-simd-threaded.jsep.wasm`,
    };
    const threads =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
    const isolated = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
    wasm.numThreads = isolated ? Math.max(1, Math.min(4, threads - 1)) : 1;
    wasm.proxy = false;
  }
  env.backends.onnx.logLevel = 'error';
}

async function loadModel(): Promise<CLIPVisionModelWithProjection> {
  if (modelPromise) return modelPromise;
  configureEnv();
  modelPromise = CLIPVisionModelWithProjection.from_pretrained('clip-vision', {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (event: { status?: string; loaded?: number; total?: number; file?: string }) => {
      if (
        event.file?.endsWith('.onnx') &&
        event.status === 'progress' &&
        typeof event.loaded === 'number' &&
        typeof event.total === 'number'
      ) {
        const ratio = event.total > 0 ? event.loaded / event.total : 0;
        if (ratio - lastProgress > 0.01 || ratio >= 1) {
          lastProgress = ratio;
          ctx.postMessage({ type: 'progress', loaded: event.loaded, total: event.total, ratio });
        }
      }
    },
  });
  return modelPromise;
}

/** CLIP preprocessing: aspect-fill 224×224, scale to [0,1], normalise, NCHW. */
async function preprocess(blob: Blob): Promise<Float32Array> {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('Canvas unavailable');
  const scale = Math.max(SIZE / bitmap.width, SIZE / bitmap.height);
  const dw = bitmap.width * scale;
  const dh = bitmap.height * scale;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(bitmap, (SIZE - dw) / 2, (SIZE - dh) / 2, dw, dh);
  const { data } = c.getImageData(0, 0, SIZE, SIZE);
  bitmap.close();

  const out = new Float32Array(3 * SIZE * SIZE);
  const plane = SIZE * SIZE;
  for (let i = 0; i < plane; i++) {
    for (let ch = 0; ch < 3; ch++) {
      out[ch * plane + i] = (data[i * 4 + ch] / 255 - MEAN[ch]) / STD[ch];
    }
  }
  return out;
}

async function embed(id: string, blob: Blob): Promise<void> {
  try {
    const model = await loadModel();
    const input = await preprocess(blob);
    const pixelValues = new Tensor('float32', input, [1, 3, SIZE, SIZE]);
    const output = await model({ pixel_values: pixelValues });
    const embeds = output.image_embeds;
    if (!embeds || !embeds.data) throw new Error('Model returned no image embedding');
    const data = new Float32Array(embeds.data as Float32Array);
    ctx.postMessage({ type: 'embedding', id, data }, { transfer: [data.buffer] });
  } catch (err) {
    ctx.postMessage({ type: 'embed-error', id, message: err instanceof Error ? err.message : String(err) });
  }
}

ctx.addEventListener('message', async (event: MessageEvent<Incoming>) => {
  const msg = event.data;
  if (msg.type === 'load') {
    try {
      await loadModel();
      ctx.postMessage({ type: 'ready', backend: 'wasm', threads: env.backends.onnx.wasm?.numThreads ?? 1 });
    } catch (err) {
      modelPromise = null;
      ctx.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  } else if (msg.type === 'embed') {
    await embed(msg.id, msg.blob);
  }
});
