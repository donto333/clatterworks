// Renders the game's screenshots: for each entry of shots.json it opens game/ with that entry's
// query in headless Chrome (through tools/drive-browser.mjs) and saves the frame the game drew to
// screenshots/<name>. Nothing is edited afterwards: each file is the browser's own capture.
//
//   node tools/take-screenshots.mjs

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shots = JSON.parse(readFileSync(join(repo, 'shots.json'), 'utf8'));
const MAX_BYTES = 256 * 1024;
mkdirSync(join(repo, 'screenshots'), { recursive: true });

let failed = false;
for (const shot of shots) {
  const out = join(repo, 'screenshots', shot.name);
  const run = spawnSync(process.execPath, [join(repo, 'tools', 'drive-browser.mjs'), '--query', shot.query, '--out', out, '--wait', '900', '--quality', '86'], { stdio: 'inherit' });
  const bytes = run.status === 0 ? statSync(out).size : 0;
  if (run.status !== 0 || bytes > MAX_BYTES) {
    console.error(`${shot.name}: ${run.status !== 0 ? 'the page reported an error' : `${bytes} bytes is over the ${MAX_BYTES}-byte cap`}`);
    failed = true;
  }
}
process.exitCode = failed ? 1 : 0;
