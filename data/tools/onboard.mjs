// Onboard or refresh a city in one step: download its OpenStreetMap places, then resolve, build and verify the curated lists.
// Add the city to data/places/cities.json first; a curated list (tools/places/<slug>.json) is optional.
// Usage: node onboard.mjs <slug> [--refresh]     (--refresh downloads the OpenStreetMap data again)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, TOOLS_DIR } from './lib.mjs';
import { CITIES, listFile } from './cities.mjs';

const [slug, ...options] = process.argv.slice(2);
if (!CITIES[slug]) {
  console.error(`Usage: node onboard.mjs <slug> [--refresh]. Add "${slug ?? '<slug>'}" to data/places/cities.json first.`);
  process.exit(1);
}

function run(script, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(path.join(DATA_DIR, '..', 'scripts', 'import-places-fetch.mjs'), `--city=${slug}`, ...options.filter((o) => o === '--refresh'));
if (fs.existsSync(listFile(slug))) {
  run(path.join(TOOLS_DIR, 'geocode.mjs'), slug);
  run(path.join(TOOLS_DIR, 'build-curated.mjs'));
  run(path.join(TOOLS_DIR, 'verify-curated.mjs'));
}
console.log(`\n${slug} is ready: start the API with IRL_PLACES_IMPORT=${slug} and IRL_CURATED_AUTOLOAD=true (or run scripts/import-places.ps1 -City ${slug}).`);
