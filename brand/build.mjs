// Regenerates everything in brand/dist from src/ (hand-authored SVG), tokens.json and the real Manrope. Run: npm run build
import { resetDist, writeManifest } from './lib/emit.mjs';
import { buildLogos } from './generators/logos.mjs';
import { buildIcons } from './generators/icons.mjs';
import { buildSplash } from './generators/splash.mjs';
import { buildSocial } from './generators/social.mjs';
import { buildVenueArt } from './generators/venue-art.mjs';
import { buildEmptyStates } from './generators/empty-states.mjs';

const steps = { logos: buildLogos, icons: buildIcons, splash: buildSplash, social: buildSocial, 'venue-art': buildVenueArt, 'empty-states': buildEmptyStates };

const t0 = Date.now();
resetDist();
for (const [name, fn] of Object.entries(steps)) {
  const t = Date.now();
  await fn();
  console.log(`  ${name} (${Date.now() - t} ms)`);
}
const files = writeManifest();
console.log(`built ${files.length} files into brand/dist in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
