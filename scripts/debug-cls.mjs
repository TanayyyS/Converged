/* global window */
import { chromium } from 'playwright';
import { mkdir, writeFile, readFile } from 'node:fs/promises';

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:4173', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.getByRole('button', { name: /try the demo/i }).first().click();
const t0 = Date.now();
let last = '';
while (Date.now() - t0 < 240000) {
  const s = await page.evaluate(() => {
    const st = window.__converged?.getState?.();
    return st ? { phase: st.phase, model: st.modelState, engine: st.performance?.engine, prog: st.progress } : null;
  });
  const key = JSON.stringify([s?.phase, s?.model, s?.engine]);
  if (key !== last) {
    last = key;
    console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, JSON.stringify(s));
  }
  if (s?.phase === 'complete' || s?.phase === 'error') break;
  await page.waitForTimeout(250);
}
const data = await page.evaluate(() => {
  const st = window.__converged.getState();
  return Object.values(st.photos).map((p) => ({
    name: p.name,
    category: p.category,
    engine: p.categoryResult?.engine,
    topScore: p.categoryResult?.topScore,
    margin: p.categoryResult?.margin,
    needsReview: p.categoryResult?.needsReview,
    suggestions: p.categoryResult?.suggestions,
    embedding: p.embedding ? Array.from(p.embedding) : null,
    width: p.width,
    height: p.height,
    type: p.type,
    stats: p.colorStats,
    sharpness: p.sharpness,
    isScreenshot: p.isScreenshot,
  }));
});
await mkdir('.cache', { recursive: true });
await writeFile('.cache/cls-debug.json', JSON.stringify(data));
const prompts = JSON.parse(await readFile('src/features/classification/prompt-embeddings.json', 'utf8'));
const cats = Object.keys(prompts.categories);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a));
console.log('\n=== raw cosine similarities (top 5) ===');
for (const p of data) {
  if (!p.embedding) continue;
  const cos = cats
    .map((c) => ({ c, v: dot(p.embedding, prompts.categories[c].embedding) / (norm(p.embedding) * norm(prompts.categories[c].embedding)) }))
    .sort((a, b) => b.v - a.v);
  console.log(
    p.name.padEnd(22),
    `${p.width}x${p.height}`.padEnd(10),
    '→',
    String(p.category).padEnd(12),
    `top=${p.topScore?.toFixed(2)} margin=${p.margin?.toFixed(2)}`,
    '|',
    cos.slice(0, 5).map((x) => `${x.c}:${x.v.toFixed(3)}`).join(' '),
  );
}
console.log('\n=== pixel signals ===');
for (const p of data) {
  const st = p.stats ?? {};
  console.log(
    p.name.padEnd(22),
    `${p.width}x${p.height}`.padEnd(10),
    p.type.padEnd(11),
    'flat', (st.flatRatio ?? 0).toFixed(2),
    'edge', (st.edgeDensity ?? 0).toFixed(2),
    'color', (st.colorfulness ?? 0).toFixed(2),
    'bright', (st.brightness ?? 0).toFixed(2),
    'sat', (st.saturation ?? 0).toFixed(2),
    'sharp', (p.sharpness ?? 0).toFixed(2),
    'isShot', p.isScreenshot,
  );
}
console.log('\ncategory cosine spread for mountains-01:', cats.map((c) => `${c}:${(dot(data.find((p) => p.name === 'mountains-01.jpg').embedding, prompts.categories[c].embedding) / (norm(data.find((p) => p.name === 'mountains-01.jpg').embedding))).toFixed(3)}`).join(' '));
await browser.close();
