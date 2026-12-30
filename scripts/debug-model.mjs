/* global window */
import { chromium } from 'playwright';

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('console', (m) => {
  const t = m.text();
  if (/GPU stall|glBlitFramebuffer/.test(t)) return;
  console.log(`[console.${m.type()}] ${t}`);
});
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
page.on('request', (r) => {
  const u = r.url();
  if (/\/models\/|\/ort\//.test(u)) {
    console.log(`[req] ${r.method()} ${u.replace('http://localhost:4173', '')} ${JSON.stringify(r.headers()).slice(0, 300)}`);
  }
});
page.on('response', async (r) => {
  const u = r.url();
  if (/\/models\/|\/ort\//.test(u)) {
    const h = r.headers();
    console.log(`[res] ${r.status()} ${u.replace('http://localhost:4173', '')} len=${h['content-length']} type=${h['content-type']} range=${h['content-range']} enc=${h['content-encoding']}`);
  }
});
page.on('requestfailed', (r) => {
  if (/\/models\/|\/ort\//.test(r.url())) console.log(`[FAILED] ${r.url().replace('http://localhost:4173', '')} ${r.failure()?.errorText}`);
});
await page.goto('http://localhost:4173', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.getByRole('button', { name: /try the demo/i }).first().click();
const t0 = Date.now();
let last = '';
while (Date.now() - t0 < 240000) {
  const s = await page.evaluate(() => {
    const st = window.__converged?.getState?.();
    return st ? { phase: st.phase, model: st.modelState, err: st.modelError, engine: st.performance?.engine, prog: st.progress } : null;
  });
  const key = JSON.stringify([s?.phase, s?.model, s?.engine]);
  if (key !== last) {
    last = key;
    console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, JSON.stringify(s));
  }
  if (s?.phase === 'complete' || s?.phase === 'error') break;
  await page.waitForTimeout(200);
}
console.log('final', JSON.stringify(await page.evaluate(() => {
  const st = window.__converged?.getState?.();
  return { phase: st?.phase, model: st?.modelState, modelError: st?.modelError, engine: st?.performance?.engine, folders: st?.folders.map((f) => `${f.title}:${f.photoIds.length}`) };
})));
await browser.close();
