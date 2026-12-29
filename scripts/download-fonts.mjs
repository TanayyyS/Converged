/**
 * Self-hosts the four typefaces used by Converged.
 * Fetches the Google Fonts CSS with a modern UA, then downloads the latin
 * woff2 files so the production app makes zero third-party font requests.
 */
import { mkdir, writeFile } from 'node:fs/promises';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const families = [
  { query: 'Manrope:wght@400;500;600;700', slug: 'manrope' },
  { query: 'Inter:wght@400;500;600', slug: 'inter' },
  { query: 'Instrument+Serif:ital@1', slug: 'instrument-serif-italic' },
  { query: 'IBM+Plex+Mono:wght@400;500', slug: 'ibm-plex-mono' },
];

await mkdir('public/fonts', { recursive: true });
const manifest = [];

for (const family of families) {
  const url = `https://fonts.googleapis.com/css2?family=${family.query}&display=swap`;
  const css = await fetch(url, { headers: { 'User-Agent': UA } }).then((r) => r.text());
  const blocks = css.split('/* latin */').slice(1);
  for (const block of blocks) {
    const weight = /font-weight:\s*(\d+)/.exec(block)?.[1];
    const src = /url\((https:[^)]+\.woff2)\)/.exec(block)?.[1];
    if (!weight || !src) continue;
    const file = `${family.slug}-latin-${weight}.woff2`;
    const bytes = Buffer.from(await fetch(src).then((r) => r.arrayBuffer()));
    await writeFile(`public/fonts/${file}`, bytes);
    manifest.push({ family: family.slug, weight: Number(weight), file, bytes: bytes.length });
    console.log('saved', file, (bytes.length / 1024).toFixed(1) + 'kB');
  }
}

await writeFile('public/fonts/manifest.json', JSON.stringify(manifest, null, 2));
