/**
 * Downloads the demo collection. Every photograph is from Unsplash and is used
 * under the Unsplash licence (free to use, attribution recorded in
 * public/demo/ATTRIBUTION.md and in the UI). Images are resized by Unsplash's
 * CDN to keep the demo bundle small.
 */
import { mkdir, writeFile } from 'node:fs/promises';

const OUT = 'public/demo';
await mkdir(OUT, { recursive: true });

const shots = [
  ['mountains-01', '1506905925346-21bda4d32df4', 'Mountain lake at dawn'],
  ['mountains-02', '1464822759023-fed622ff2c3b', 'Snow ridgeline'],
  ['mountains-03', '1519681393784-d120267933ba', 'Alpine night'],
  ['landscape-01', '1470071459604-3b5ec3a7fe05', 'Fog over hills'],
  ['landscape-02', '1441974231531-c6227db76b6e', 'Forest light'],
  ['water-01', '1507525428034-b723cf961d3e', 'Beach shoreline'],
  ['portrait-01', '1517841905240-472988babdf9', 'Portrait in daylight'],
  ['portrait-02', '1500648767791-00dcc994a43e', 'Portrait, warm light'],
  ['food-01', '1504674900247-0877df9cc836', 'Shared table'],
  ['food-02', '1490645935967-10de6ba17061', 'Breakfast bowl'],
  ['coffee-01', '1495474472287-4d71bcdd2085', 'Coffee cup'],
  ['animal-01', '1543466835-00a7907e9de1', 'Dog portrait'],
  ['animal-02', '1518791841217-8f162f1e1131', 'Cat on a bed'],
  ['city-01', '1477959858617-67f85cf4f1df', 'City skyline'],
  ['city-02', '1449824913935-59a10b8d2000', 'Street traffic'],
  ['interior-01', '1566073771259-6a8506099945', 'Hotel room'],
  ['interior-02', '1517248135467-4c7edcad34c4', 'Restaurant interior'],
  ['study-01', '1516321318423-f06f85e504b3', 'Laptop workspace'],
  ['flower-01', '1490750967868-88aa4486c946', 'Flowers'],
  ['sunset-01', '1501785888041-af3ef285b470', 'Lake at sunset'],
];

const attribution = [
  '# Demo photo attribution',
  '',
  'All demo photographs are sourced from [Unsplash](https://unsplash.com) and used under the',
  '[Unsplash Licence](https://unsplash.com/license). Photographer credit is retained below.',
  'These files are sample content only and are clearly labelled inside the app.',
  '',
  '| File | Unsplash photo id | Description |',
  '| --- | --- | --- |',
];

for (const [slug, id, description] of shots) {
  const url = `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=72&fm=jpg`;
  const res = await fetch(url, { headers: { 'User-Agent': 'converged-demo-fetch/1.0' } });
  if (!res.ok) {
    console.warn('FAILED', slug, res.status);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 5000) {
    console.warn('TOO SMALL', slug, buf.length);
    continue;
  }
  await writeFile(`${OUT}/${slug}.jpg`, buf);
  attribution.push(`| ${slug}.jpg | ${id} | ${description} |`);
  console.log('saved', slug, (buf.length / 1024).toFixed(0) + 'kB');
}

await writeFile(`${OUT}/ATTRIBUTION.md`, attribution.join('\n') + '\n');
