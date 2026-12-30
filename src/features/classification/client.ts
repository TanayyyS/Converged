import { normalizeVector } from '@/features/duplicates/similarity';

export type ClassifierHandlers = {
  onProgress?: (ratio: number) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
};

type WorkerReply =
  | { type: 'progress'; loaded: number; total: number; ratio: number }
  | { type: 'ready'; backend: string; threads: number }
  | { type: 'error'; message: string }
  | { type: 'embedding'; id: string; data: Float32Array }
  | { type: 'embed-error'; id: string; message: string };

/**
 * Main-thread client for the on-device CLIP worker.
 * One model instance is shared by the session; failures are reported once and
 * the caller transparently falls back to the labelled heuristic engine.
 */
export class ClassifierClient {
  private worker: Worker | null = null;
  private pending = new Map<string, { resolve: (v: Float32Array) => void; reject: (e: Error) => void }>();
  private startPromise: Promise<boolean> | null = null;
  private ready = false;
  private stopLoading?: () => void;
  private dead = false;
  private seq = 0;
  private handlers: ClassifierHandlers = {};

  get isReady(): boolean {
    return this.ready;
  }

  /** Loads the vision model (cached by the browser after the first visit). */
  init(handlers: ClassifierHandlers): Promise<boolean> {
    this.handlers = handlers;
    if (this.ready && this.worker) return Promise.resolve(true);
    if (this.startPromise) return this.startPromise;

    this.startPromise = new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      this.stopLoading = () => done(false);
      try {
        this.worker = new Worker(new URL('../../workers/classifier.worker.ts', import.meta.url), { type: 'module' });
      } catch (err) {
        this.dead = true;
        this.handlers.onError?.(err instanceof Error ? err.message : 'Worker unavailable');
        done(false);
        return;
      }

      this.worker.addEventListener('message', (event: MessageEvent<WorkerReply>) => {
        const msg = event.data;
        switch (msg.type) {
          case 'progress':
            this.handlers.onProgress?.(msg.ratio);
            break;
          case 'ready':
            this.ready = true;
            this.handlers.onReady?.();
            done(true);
            break;
          case 'error':
            this.dead = true;
            this.failAll(new Error(msg.message));
            this.handlers.onError?.(msg.message);
            done(false);
            break;
          case 'embedding': {
            const p = this.pending.get(msg.id);
            if (p) {
              this.pending.delete(msg.id);
              p.resolve(msg.data);
            }
            break;
          }
          case 'embed-error': {
            const p = this.pending.get(msg.id);
            if (p) {
              this.pending.delete(msg.id);
              p.reject(new Error(msg.message));
            }
            break;
          }
        }
      });

      this.worker.addEventListener('error', (event) => {
        this.dead = true;
        const message = event.message || 'The on-device model worker stopped unexpectedly.';
        this.failAll(new Error(message));
        this.handlers.onError?.(message);
        done(false);
      });

      // Start the download / cache lookup.
      this.worker.postMessage({ type: 'load' });
      // Watchdog: if the worker never answers, fall back instead of hanging.
      window.setTimeout(() => {
        if (!settled && !this.ready) {
          done(false);
          this.handlers.onError?.('The on-device model took too long to start.');
        }
      }, 120_000);
    });

    this.startPromise.catch(() => false);
    return this.startPromise;
  }

  /** Returns the L2-normalised 512-d CLIP embedding of an image thumbnail. */
  embed(blob: Blob): Promise<Float32Array> {
    if (!this.worker || this.dead) return Promise.reject(new Error('Model unavailable'));
    const id = `e${++this.seq}`;
    return new Promise<Float32Array>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: 'embed', id, blob });
      window.setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('Inference timed out'));
        }
      }, 45_000);
    }).then(normalizeVector);
  }

  private failAll(err: Error): void {
    for (const [, p] of this.pending) p.reject(err);
    this.pending.clear();
  }

  dispose(): void {
    this.handlers = {};
    this.stopLoading?.();
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    this.dead = false;
    this.startPromise = null;
    this.failAll(new Error('Session cleared'));
  }
}
