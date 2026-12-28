// Copies the brand assets this app serves out of brand/dist into public/, and writes src/generated/brand-assets.json
// (which venue-art types and empty-state illustrations exist, so components can fall back gracefully).
// Run after the brand stream rebuilds: `npm run assets:sync`. Never edit the copies by hand.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.resolve(root, '..', '..', 'brand', 'dist');
const publicDir = path.join(root, 'public');

if (!existsSync(dist)) {
  console.warn(`brand/dist not found at ${dist}; keeping the committed copies in public/ and src/generated.`);
  process.exit(0);
}

const copy = (from, to) => cpSync(path.join(dist, from), path.join(publicDir, to), { recursive: true });
const reset = (dir) => {
  rmSync(path.join(publicDir, dir), { recursive: true, force: true });
  mkdirSync(path.join(publicDir, dir), { recursive: true });
};

// Browser-facing files at the site root (favicons, touch icon, manifest icons).
for (const file of readdirSync(path.join(dist, 'web'))) copy(path.join('web', file), file);

reset('brand');
copy('logo/svg', 'brand/logo');
copy('venue-art', 'brand/venue-art');
copy('empty-states', 'brand/empty-states');
for (const file of ['og-default-ivory-1200x630.png', 'og-default-midnight-1200x630.png']) copy(path.join('social', file), path.join('brand', 'social', file));

const venueArt = readdirSync(path.join(dist, 'venue-art'))
  .filter((f) => f.endsWith('.svg') && !f.endsWith('-dark.svg'))
  .map((f) => f.replace(/\.svg$/, ''))
  .sort();
const emptyStates = readdirSync(path.join(dist, 'empty-states'))
  .filter((f) => f.endsWith('.svg') && !f.endsWith('-dark.svg'))
  .map((f) => f.replace(/\.svg$/, ''))
  .sort();

mkdirSync(path.join(root, 'src', 'generated'), { recursive: true });
writeFileSync(path.join(root, 'src', 'generated', 'brand-assets.json'), `${JSON.stringify({ venueArt, emptyStates }, null, 2)}\n`);
console.log(`brand assets synced: ${venueArt.length} venue-art types, ${emptyStates.length} empty states.`);
