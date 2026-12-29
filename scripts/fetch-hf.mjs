/**
 * Reliable large-file fetch from Hugging Face using parallel curl range
 * requests (one curl process per part, verified by exact byte length).
 * Usage: node scripts/fetch-hf.mjs <url> <out> [expected-sha256|-] [chunkKiB] [concurrency]
 */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const [url, out, expectedHash = '-', chunkKiB = '2048', concArg = '6'] = process.argv.slice(2);
if (!url || !out) {
  console.error('usage: node scripts/fetch-hf.mjs <url> <out> [sha256|-] [chunkKiB] [concurrency]');
  process.exit(1);
}
const CHUNK = Math.max(256, Number(chunkKiB) || 2048) * 1024;
const CONCURRENCY = Math.max(1, Number(concArg) || 6);
const curl = process.platform === 'win32' ? 'curl.exe' : 'curl';

function run(args, timeoutMs = 0) {
  return new Promise((resolve, reject) => {
    execFile(curl, args, { maxBuffer: 4 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${err.message}\n${stderr}`));
      else resolve(stdout);
    });
  });
}

async function sha256File(path) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

async function fileSize(path) {
  try {
    return (await stat(path)).size;
  } catch {
    return -1;
  }
}

await mkdir(dirname(out), { recursive: true });

let head;
try {
  head = await run(['-sIL', '--max-time', '30', url], 40_000);
} catch (e) {
  console.error(String(e));
  process.exit(1);
}
const sizes = [...head.matchAll(/^content-length:\s*(\d+)/gim)].map((m) => Number(m[1]));
const total = Math.max(0, ...sizes);
if (!total) throw new Error('Could not determine content length');

if ((await fileSize(out)) === total) {
  if (expectedHash === '-' || (await sha256File(out)) === expectedHash.toLowerCase()) {
    console.log('already complete', out, total);
    process.exit(0);
  }
}

const partsDir = `${out}.parts`;
await mkdir(partsDir, { recursive: true });

const ranges = [];
for (let start = 0, i = 0; start < total; start += CHUNK, i++) {
  ranges.push({ i, start, end: Math.min(total - 1, start + CHUNK - 1) });
}
const name = (i) => join(partsDir, String(i).padStart(3, '0') + '.part');
const startedAt = Date.now();

let todo = [];
for (const r of ranges) {
  const expected = r.end - r.start + 1;
  const have = await fileSize(name(r.i));
  if (have === expected) continue;
  if (have >= 0) await rm(name(r.i), { force: true });
  todo.push(r);
}
console.log(
  `downloading ${out}: ${(total / 1e6).toFixed(1)} MB · ${ranges.length} parts · ${todo.length} to fetch`,
);

let next = 0;
let finishedCount = ranges.length - todo.length;
let lastLog = 0;
async function fetchPart(r) {
  const expected = r.end - r.start + 1;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      await run(
        [
          '-sL',
          '--fail',
          '--retry',
          '2',
          '--retry-delay',
          '2',
          '--max-time',
          '300',
          '-r',
          `${r.start}-${r.end}`,
          '-o',
          name(r.i),
          url,
        ],
        320_000,
      );
      if ((await fileSize(name(r.i))) === expected) return;
      await rm(name(r.i), { force: true });
      throw new Error('size mismatch');
    } catch (e) {
      await rm(name(r.i), { force: true });
      if (attempt === 6) throw new Error(`part ${r.i} failed: ${String(e).slice(0, 200)}`, { cause: e });
      await new Promise((res) => setTimeout(res, 600 * attempt));
    }
  }
}

async function worker() {
  while (next < todo.length) {
    const r = todo[next++];
    await fetchPart(r);
    finishedCount++;
    const now = Date.now();
    if (now - lastLog > 4000 || finishedCount === ranges.length) {
      lastLog = now;
      const msg = `${out}: ${finishedCount}/${ranges.length} parts (${((now - startedAt) / 1000).toFixed(0)}s)`;
      console.log(msg);
      if (finishedCount === ranges.length) process.stdout.write('\n');
    }
  }
}
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));

const tmp = `${out}.assembling`;
const dest = createWriteStream(tmp);
for (const r of ranges) {
  await pipeline(createReadStream(name(r.i)), dest, { end: false });
}
await new Promise((resolve, reject) => {
  dest.on('error', reject);
  dest.end(resolve);
});
await rm(out, { force: true });
await rename(tmp, out);
await rm(partsDir, { recursive: true, force: true });

const gotHash = await sha256File(out);
console.log(`saved ${out}: ${(await stat(out)).size} bytes in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
console.log(`sha256 ${gotHash}`);
if (expectedHash !== '-' && gotHash !== expectedHash.toLowerCase()) {
  throw new Error(`sha256 mismatch: expected ${expectedHash}`);
}
