import { createReadStream, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Cross-origin isolation unlocks multi-threaded WASM (ONNX Runtime) and
 * high-resolution timers. Without it the app transparently falls back to a
 * single WASM thread, so the local build stays fully functional.
 */
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

const BINARY_PREFIXES = ['/models/', '/ort/'];
const MIME: Record<string, string> = {
  '.onnx': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

/**
 * Serves the self-hosted model weights and ONNX Runtime binaries with exact
 * `Content-Length`, a correct `Content-Type` and no on-the-fly compression.
 * The dev/preview server would otherwise gzip-stream an 89 MB `.onnx` file as
 * chunked transfer encoding (unknown MIME type), which browsers reject with
 * `ERR_CACHE_WRITE_FAILURE` and which wastes CPU re-compressing every reload.
 */
function binaryAssets(): Plugin {
  const handle = (
    root: string,
    req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse,
    next: () => void,
  ) => {
    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0];
    if (!BINARY_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      res.statusCode = 400;
      res.end('Bad request');
      return;
    }
    const base = resolve(root);
    const filePath = resolve(base, `.${decoded}`);
    if (filePath !== base && !filePath.startsWith(base + sep)) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }

    let stat;
    try {
      stat = statSync(filePath);
    } catch {
      return next();
    }
    if (!stat.isFile()) return next();

    const ext = extname(filePath).toLowerCase();
    const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    const immutable = ext !== '.json';
    const headers: Record<string, string> = {
      ...isolationHeaders,
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Last-Modified': stat.mtime.toUTCString(),
    };

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }

    const range = typeof req.headers.range === 'string' ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.range.trim()) : null;
    if (range && (range[1] || range[2])) {
      let start: number;
      let end: number;
      if (!range[1]) {
        const suffix = parseInt(range[2], 10);
        start = Math.max(0, stat.size - suffix);
        end = stat.size - 1;
      } else {
        start = parseInt(range[1], 10);
        end = range[2] ? parseInt(range[2], 10) : stat.size - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      end = Math.min(end, stat.size - 1);
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': String(end - start + 1),
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, { ...headers, 'Content-Length': String(stat.size) });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(filePath).pipe(res);
  };

  return {
    name: 'converged-binary-assets',
    configureServer(server) {
      const root = server.config.publicDir;
      server.middlewares.use((req, res, next) => handle(root, req, res, next));
    },
    configurePreviewServer(server) {
      const root = resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, res, next) => handle(root, req, res, next));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), binaryAssets()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: { include: ['exifr', '@huggingface/transformers'] },
  worker: {
    format: 'es',
  },
  server: {
    headers: isolationHeaders,
    port: 5173,
  },
  preview: {
    headers: isolationHeaders,
  },
  build: {
    outDir: process.env.CONVERGED_BUILD || 'dist',
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const clean = id.replace(/\\/g, '/');
          if (clean.includes('/node_modules/three/')) return 'three';
          if (clean.includes('/node_modules/fflate/')) return 'zip';
          if (clean.includes('@huggingface/transformers') || clean.includes('onnxruntime')) return 'ai';
          return undefined;
        },
      },
    },
  },
});
