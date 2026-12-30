/* global window, document */
/**
 * Visual probe: captures landing/workspace screenshots and reports console
 * errors. Development helper — not part of the test suite.
 * Usage: node scripts/probe.mjs <url> <outDir> [scenario]
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const url = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? 'shots';
const scenario = process.argv[4] ?? 'landing';
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

async function open(viewport, opts = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, ...opts });
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
  return { context, page, logs };
}

const errors = [];

if (scenario === 'landing') {
  for (const [name, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 390, height: 844 }],
  ]) {
    const { context, page, logs } = await open(viewport);
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${out}/landing-${name}.png` });
    await page.screenshot({ path: `${out}/landing-${name}-full.png`, fullPage: true });
    const info = await page.evaluate(() => {
      const de = document.documentElement;
      const hero = document.querySelector('.hero')?.getBoundingClientRect();
      const title = document.querySelector('.hero__title')?.getBoundingClientRect();
      const hole = document.querySelector('.hero__hole')?.getBoundingClientRect();
      const canvas = document.querySelector('.orbital-canvas');
      const state = window.__converged;
      return {
        scrollW: de.scrollWidth,
        clientW: de.clientWidth,
        scrollH: de.scrollHeight,
        hero: hero && { top: Math.round(hero.top), bottom: Math.round(hero.bottom), h: Math.round(hero.height) },
        title: title && { top: Math.round(title.top), bottom: Math.round(title.bottom), left: Math.round(title.left), right: Math.round(title.right) },
        hole: hole && { top: Math.round(hole.top), bottom: Math.round(hole.bottom), left: Math.round(hole.left), right: Math.round(hole.right), w: Math.round(hole.width) },
        canvas: canvas ? { w: canvas.width, h: canvas.height } : null,
        debug: state ? Object.keys(state) : null,
        fonts: document.fonts.status,
        scene: window.__converged?.sceneAvailable ?? null,
      };
    });
    console.log(name, JSON.stringify(info));
    if (logs.length) console.log(name, 'LOGS:\n' + logs.join('\n'));
    errors.push(...logs);
    await context.close();
  }
} else if (scenario === 'demo') {
  const mobile = process.argv[5] === 'mobile';
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const name = mobile ? 'mobile' : 'desktop';
  const { context, page, logs } = await open(viewport);
  const requests = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(url) && !u.startsWith('blob:') && !u.startsWith('data:')) requests.push(`${r.method()} ${u}`);
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  const demoBtn = page.getByRole('button', { name: /demo|sample/i }).first();
  console.log('demo button:', await demoBtn.innerText());
  await demoBtn.click();

  const getState = () =>
    page.evaluate(() => {
      const s = window.__converged?.getState?.();
      if (!s) return null;
      return {
        stage: s.stage,
        phase: s.phase,
        progress: s.progress,
        engine: s.performance?.engine ?? null,
        model: s.modelState,
        error: s.error,
        importing: s.importing,
      };
    });

  const shots = new Set(['preparing', 'orbiting', 'absorbing', 'classifying', 'distributing']);
  const seen = new Set();
  const t0 = Date.now();
  let last = null;
  let firstImportShot = false;
  while (Date.now() - t0 < 300000) {
    const s = await getState();
    if (!s) {
      await page.waitForTimeout(250);
      continue;
    }
    if (s.phase !== last) {
      console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] phase -> ${s.phase} (engine=${s.engine} model=${s.model})`);
      last = s.phase;
    }
    if (s.phase === 'importing' && !firstImportShot) {
      firstImportShot = true;
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${out}/prepare-${name}.png` });
      const st = await page.evaluate(() => window.__converged?.getState?.());
      console.log('importing sample:', JSON.stringify(st?.progress));
    }
    if (shots.has(s.phase) && !seen.has(s.phase)) {
      seen.add(s.phase);
      await page.screenshot({ path: `${out}/${s.phase}-${name}.png` });
      console.log(`  captured ${s.phase} (progress: ${JSON.stringify(s.progress)})`);
    }
    if (s.phase === 'complete' || s.phase === 'error' || s.phase === 'cancelled') break;
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/results-${name}.png` });
  await page.screenshot({ path: `${out}/results-${name}-full.png`, fullPage: true });
  const state = await page.evaluate(() => {
    const s = window.__converged?.getState?.();
    if (!s) return null;
    return {
      phase: s.phase,
      photos: Object.keys(s.photos).length,
      engine: s.performance?.engine,
      perf: s.performance,
      modelState: s.modelState,
      modelError: s.modelError,
      folders: s.folders.map((f) => ({ title: f.title, kind: f.kind, n: f.photoIds.length })),
      duplicates: s.duplicates.map((d) => ({ keep: s.photos[d.keepId]?.name, ids: d.photoIds.map((id) => s.photos[id]?.name), bytes: d.reclaimableBytes })),
      similar: s.similarGroups.map((g) => ({ kind: g.kind, ids: g.photoIds.map((id) => s.photos[id]?.name), keep: s.photos[g.suggestedKeepId]?.name })),
      categories: Object.values(s.photos).map((p) => `${p.name}:${p.category}:${p.categoryResult?.engine}:${p.categoryResult?.needsReview ? 'review' : 'ok'}`),
      error: s.error,
    };
  });
  console.log('STATE', JSON.stringify(state, null, 1));
  console.log('EXTERNAL REQUESTS:', requests.length ? requests.join('\n') : 'none');
  if (logs.length) console.log('LOGS:\n' + logs.join('\n'));
  await context.close();
}

await browser.close();
