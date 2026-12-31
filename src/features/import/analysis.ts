/**
 * Main-thread façade over the image-analysis worker pool.
 * A small pool keeps CPU saturated without ever decoding more than
 * `concurrency` full-resolution bitmaps at once.
 */
import type { ColorStats } from '@/types/photo';

export type ImageAnalysisOk = {
  ok: true;
  sha256: string;
  dhash: string;
  width: number;
  height: number;
  thumbBlob: Blob;
  previewBlob: Blob;
  thumbBitmap: ImageBitmap;
  stats: ColorStats;
  sharpness: number;
  dateTaken: number | null;
  gps: { lat: number; lon: number } | null;
  camera?: string;
};

export type ImageAnalysisErr = {
  ok: false;
  code: 'unsupported' | 'corrupt' | 'too_large' | 'unreadable' | 'cancelled';
  message: string;
};

export type ImageAnalysisResult = ImageAnalysisOk | ImageAnalysisErr;

type Pending = { resolve: (r: ImageAnalysisResult) => void };

class ImageWorker {
  private worker: Worker;
  private failed = false;
  private pending = new Map<string, Pending>();

  constructor() {
    this.worker = new Worker(new URL('../../workers/image.worker.ts', import.meta.url), { type: 'module' });
    this.worker.addEventListener('message', (event: MessageEvent<ImageAnalysisResult & { id: string }>) => {
      const { id, ...result } = event.data;
      const p = this.pending.get(id);
      if (!p) {
        if (result.ok) result.thumbBitmap.close();
        return;
      }
      this.pending.delete(id);
      p.resolve(result as ImageAnalysisResult);
    });
    this.worker.addEventListener('error', () => {
      this.failed = true;
      for (const [id, p] of this.pending) {
        this.pending.delete(id);
        p.resolve({ ok: false, code: 'unreadable', message: 'Image worker stopped unexpectedly.' });
      }
    });
  }

  analyse(id: string, file: File): Promise<ImageAnalysisResult> {
    if (this.failed)
      return Promise.resolve({
        ok: false,
        code: 'unreadable',
        message: 'This browser could not start the image reader.',
      });
    return new Promise((resolve) => {
      this.pending.set(id, { resolve });
      this.worker.postMessage({ id, file });
    });
  }

  dispose(): void {
    this.worker.terminate();
    for (const p of this.pending.values()) p.resolve({ ok: false, code: 'cancelled', message: 'Import cancelled.' });
    this.pending.clear();
  }
}

export class ImageWorkerPool {
  private workers: ImageWorker[] = [];
  private next = 0;

  constructor(size: number) {
    const n = Math.max(1, Math.min(6, size));
    try {
      for (let i = 0; i < n; i++) this.workers.push(new ImageWorker());
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  analyse(id: string, file: File): Promise<ImageAnalysisResult> {
    const w = this.workers[this.next % this.workers.length];
    this.next++;
    return w.analyse(id, file);
  }

  dispose(): void {
    for (const w of this.workers) w.dispose();
    this.workers = [];
  }
}

export function defaultPoolSize(): number {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  const mobile = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 767px)').matches;
  return Math.max(1, Math.min(mobile ? 2 : 4, Math.floor(cores / 2)));
}

/**
 * Runs analysis with bounded concurrency. Results are delivered in completion
 * order; `signal` aborts remaining work and releases worker threads.
 */
export async function analyseFiles(
  entries: { id: string; file: File }[],
  options: {
    concurrency?: number;
    signal?: AbortSignal;
    onResult: (id: string, result: ImageAnalysisResult) => void;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<void> {
  const pool = new ImageWorkerPool(Math.min(entries.length, options.concurrency ?? defaultPoolSize()));
  let cursor = 0;
  let done = 0;
  const total = entries.length;

  const abort = () => pool.dispose();
  options.signal?.addEventListener('abort', abort, { once: true });
  const run = async () => {
    while (cursor < entries.length) {
      if (options.signal?.aborted) return;
      const entry = entries[cursor++];
      const result = await pool.analyse(entry.id, entry.file);
      if (options.signal?.aborted) {
        if (result.ok) result.thumbBitmap.close();
        return;
      }
      done++;
      options.onResult(entry.id, result);
      options.onProgress?.(done, total);
    }
  };

  try {
    const lanes = Math.max(1, Math.min(pool['workers'].length, entries.length));
    await Promise.all(Array.from({ length: lanes }, run));
  } finally {
    options.signal?.removeEventListener('abort', abort);
    pool.dispose();
  }
}
