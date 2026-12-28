// Build review sheets for all place slots, two slots per sheet (15 thumbnails each), waiting for candidate files that search-commons.mjs has not produced yet.
// Usage: node make-sheets.mjs [--per=15] [--from=0]     Output: cache/sheets/pl-<n>-<slot>.jpg (n = pair number, in slots.json order)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { TOOLS_DIR, CACHE_DIR } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const per = opt('per', '15'), from = opt('from', '0');
const slots = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'slots.json'), 'utf8')).filter((s) => s.kind === 'place');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const have = (id) => fs.existsSync(path.join(CACHE_DIR, 'candidates', `${id}.json`));

for (let i = 0; i < slots.length; i += 2) {
  const pair = slots.slice(i, i + 2).map((s) => s.id);
  for (const id of pair) while (!have(id)) await sleep(20000);
  const name = `pl-${String(i / 2 + 1).padStart(2, '0')}-${pair[0]}`;
  const out = path.join(CACHE_DIR, 'sheets', `${name}.jpg`);
  if (fs.existsSync(out) && from === '0') continue;
  const r = spawnSync('node', [path.join(TOOLS_DIR, 'contact-sheets.mjs'), `--per=${per}`, `--from=${from}`, '--cols=5', '--w=320', '--h=216', `--name=${name}`, ...pair], { encoding: 'utf8' });
  console.log(`${name}: ${pair.join(' + ')} ${r.status === 0 ? 'ok' : 'FAILED ' + r.stderr.slice(0, 200)}`);
}
