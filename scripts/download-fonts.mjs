// Reproduce the Latin upright subset and its OFL text from pinned Fontsource archives.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'converged-fonts-'));
for (const name of ['bricolage-grotesque', 'sora', 'source-sans-3']) {
  const display = name === 'bricolage-grotesque';
  const version = display ? '6.0.3' : '6.0.2';
  const url = 'https://registry.npmjs.org/@fontsource-variable/' + name + '/-/' + name + '-' + version + '.tgz';
  const response = await fetch(url);
  if (!response.ok) throw Error(response.statusText);
  const archive = join(dir, name + '.tgz');
  writeFileSync(archive, new Uint8Array(await response.arrayBuffer()));
  for (const [file, ext] of [
    ['LICENSE', '-OFL.txt'],
    ['files/' + name + '-latin-' + (display ? 'standard' : 'wght') + '-normal.woff2', '.woff2'],
  ]) {
    writeFileSync('public/fonts/' + name + ext, execFileSync('tar', ['-xOf', archive, 'package/' + file]));
  }
}
