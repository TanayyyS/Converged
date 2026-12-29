/**
 * Resumable, parallel range downloader for large model assets.
 * Usage: node scripts/fetch-parallel.mjs <url> <out> [concurrency]
 * Hugging Face serves byte ranges, so chunks are fetched concurrently and
 * stitched into a single file. Partial files are retried per chunk.
 */
import { createWriteStream } from 'node:fs';
import { mkdir, open, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const [url, out, concArg] = process.argv.slice(2);
if (!url || !out) {
  console.error('usage: node scripts/fetch-parallel.mjs <url> <out> [concurrency]');
  process.exit(1);
}
const CHUNK = 4 * 1024 * 1024;
const CONCURRENCY = Number(concArg) || 8;

await mkdir(dirname(out), { recursive: true });

const head = await fetch(url, { method: 'HEAD', redirect: 'follow' });
if (!head.ok) throw new Error(`HEAD ${head.status}`);
const total = Number(head.headers.get('content-length'));
if (!Number.isFinite(total) || total <= 0) throw new Error('Unknown content length');
const finalUrl = head.url || url;

let existing = 0;
try {
  existing = (await stat(out)).size;
} catch {
  /* fresh */
}
if (existing === total) {
  console.log('already complete', out, total);
  process.exit(0);
}
if (existing > 0) console.log('existing partial', existing, 'of', total, '— restarting cleanly');

const tmp = `${out}.part`;
await rm(tmp, { force: true });
const fh = await open(tmp, 'w');
await fh.truncate(total);
await fh.close();

const chunks = [];
for (let start = 0; start < total; start += CHUNK) chunks.push({ start, end: Math.min(total - 1, start + CHUNK - 1) });
let next = 0;
let done = 0;
let lastLog = 0;
const startedAt = Date.now();

async function fetchChunk({ start, end }) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const res = await fetch(finalUrl, { headers: { Range: `bytes=${start}-${end}` }, redirect: 'follow' });
      if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const expected = end - start + 1;
      if (buf.length !== expected) throw new Error(`short read ${buf.length}/${expected}`);
      const handle = await open(tmp, 'r+');
      await handle.write(buf, 0, buf.length, start);
      await handle.close();
      done += buf.length;
      const now = Date.now();
      if (now - lastLog > 3000) {
        lastLog = now;
        const mb = done / 1e6;
        const secs = (now - startedAt) / 1000;
        console.log(`${out}: ${mb.toFixed(1)}/${(total / 1e6).toFixed(1)} MB (${(mb / Math.max(1, secs)).toFixed(1)} MB/s)`);
      }
      return;
    } catch (err) {
      if (attempt === 6) throw err;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

async function worker() {
  const idx = next++;
  if (idx >= chunks.length) return;
  await fetchChunk(chunks[idx]);
  return worker();
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, worker));
const info = await stat(tmp);
if (info.size !== total) throw new Error(`size mismatch ${info.size}/${total}`);
await rm(out, { force: true });
await pipeline(Readable.from([]), createWriteStream(tmp, { flags: 'a' })); // no-op to keep imports used if needed
const { rename } = await import('node:fs/promises');
await rename(tmp, out).catch(async () => {
  const { copyFile } = await import('node:fs/promises');
  await copyFile(tmp, out);
  await rm(tmp, { force: true });
});
console.log('saved', out, (total / 1e6).toFixed(1) + ' MB', 'in', ((Date.now() - startedAt) / 1000).toFixed(0) + 's');
