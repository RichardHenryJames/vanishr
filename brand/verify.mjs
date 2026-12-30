// Checks brand/dist: every file exists with the expected dimensions and properties, SVGs are clean and renderable, safe zones hold, the venue art matches V1004,
// contrast ratios meet the stated minimums. Exit code 1 on any failure. Run: npm run verify (after npm run build)
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BRAND_DIR } from './lib/text.mjs';
import { DIST } from './lib/emit.mjs';
import { decodePng, pngInfo, readIco } from './lib/png.mjs';
import { rasterize } from './lib/render.mjs';
import { contrast } from './lib/tokens.mjs';
import { tokens } from './lib/brand.mjs';

let failures = 0;
let checks = 0;
const fail = (msg) => { failures++; console.error('  FAIL ' + msg); };
const check = (cond, msg) => { checks++; if (!cond) fail(msg); };

const manifestPath = join(DIST, 'manifest.json');
if (!existsSync(manifestPath)) { console.error('dist/manifest.json is missing: run npm run build first'); process.exit(1); }
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const byPath = new Map(manifest.files.map((f) => [f.path, f]));

// 1. manifest and disk agree, nothing stray
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const onDisk = walk(DIST).map((f) => relative(DIST, f).replaceAll('\\', '/')).filter((f) => f !== 'manifest.json');
for (const f of manifest.files) {
  const abs = join(DIST, f.path);
  if (!existsSync(abs)) fail(`${f.path} is in the manifest but not on disk`);
  else if (statSync(abs).size !== f.bytes) fail(`${f.path} size differs from the manifest`);
  if (f.bytes === 0) fail(`${f.path} is empty`);
}
for (const f of onDisk) check(byPath.has(f), `${f} is on disk but not in the manifest`);
console.log(`files: ${manifest.files.length} in manifest, ${onDisk.length} on disk`);

// 2. dimensions and alpha, written out independently of the generator
const PNG = {
  'app/ios-app-icon-1024.png': [1024, 1024, false],
  'app/play-store-icon-512.png': [512, 512, false],
  'android/adaptive-foreground-432.png': [432, 432, true],
  'android/adaptive-background-432.png': [432, 432, false],
  'android/adaptive-monochrome-432.png': [432, 432, true],
  'android/notification-icon-96.png': [96, 96, true],
  'expo/icon.png': [1024, 1024, false],
  'expo/adaptive-icon-foreground.png': [1024, 1024, true],
  'expo/adaptive-icon-background.png': [1024, 1024, false],
  'expo/adaptive-icon-monochrome.png': [1024, 1024, true],
  'expo/notification-icon.png': [96, 96, true],
  'web/favicon-16.png': [16, 16, true],
  'web/favicon-32.png': [32, 32, true],
  'web/favicon-48.png': [48, 48, true],
  'web/apple-touch-icon-180.png': [180, 180, false],
  'web/icon-192.png': [192, 192, true],
  'web/icon-512.png': [512, 512, true],
  'web/icon-maskable-512.png': [512, 512, false],
  'splash/splash-icon-on-midnight.png': [1024, 1024, true],
  'splash/splash-icon-on-ivory.png': [1024, 1024, true],
  'splash/splash-preview-midnight-1284x2778.png': [1284, 2778, false],
  'splash/splash-preview-ivory-1284x2778.png': [1284, 2778, false],
  'social/avatar-400.png': [400, 400, false],
  'social/instagram-avatar-320.png': [320, 320, false],
  'social/linkedin-avatar-400.png': [400, 400, false],
  'social/og-default-ivory-1200x630.png': [1200, 630, false],
  'social/og-default-midnight-1200x630.png': [1200, 630, false],
  'social/x-header-1500x500.png': [1500, 500, false],
  'social/linkedin-banner-1584x396.png': [1584, 396, false],
  'social/play-feature-graphic-1024x500.png': [1024, 500, false],
  'social/instagram-story-template-ivory-1080x1920.png': [1080, 1920, false],
  'social/instagram-story-template-midnight-1080x1920.png': [1080, 1920, false],
};
for (const [rel, [w, h, alpha]] of Object.entries(PNG)) {
  const abs = join(DIST, rel);
  if (!existsSync(abs)) { fail(`${rel} missing`); continue; }
  const i = pngInfo(readFileSync(abs));
  check(i.width === w && i.height === h, `${rel} is ${i.width}x${i.height}, expected ${w}x${h}`);
  check((i.colorType === 6) === alpha, `${rel} ${alpha ? 'must have' : 'must not have'} an alpha channel (colour type ${i.colorType})`);
}
const icoPath = join(DIST, 'web/favicon.ico');
if (!existsSync(icoPath)) fail('web/favicon.ico missing');
else {
  const ico = readIco(readFileSync(icoPath));
  check(JSON.stringify(ico.map((e) => e.width)) === '[16,32,48]', `favicon.ico must hold 16, 32 and 48 px images, has ${ico.map((e) => e.width)}`);
}
for (const slug of ['light-bg', 'dark-bg', 'mono-midnight', 'mono-white']) {
  for (const base of ['irl-around-horizontal', 'irl-around-stacked', 'irl-wordmark', 'irl-symbol', 'irl-symbol-small']) {
    for (const ext of ['svg', 'png']) check(existsSync(join(DIST, `logo/${ext}/${base}-${slug}.${ext}`)), `logo/${ext}/${base}-${slug}.${ext} missing`);
  }
}
check(pngInfo(readFileSync(join(DIST, 'logo/png/irl-symbol-light-bg.png'))).width === 1024, 'logo symbol PNG must be 1024 wide');
for (const f of ['web/favicon.svg', 'android/adaptive-foreground.svg', 'android/adaptive-background.svg', 'android/adaptive-monochrome.svg', 'app/app-icon.svg']) check(existsSync(join(DIST, f)), `${f} missing`);

// 3. SVG hygiene and renderability
const svgs = manifest.files.filter((f) => f.format === 'svg');
for (const f of svgs) {
  const text = readFileSync(join(DIST, f.path), 'utf8');
  check(!/<text[\s>]/.test(text) && !/font-family/.test(text), `${f.path} depends on a font (<text> or font-family): outline the text`);
  check(!/<image[\s>]/.test(text) && !/<script/.test(text), `${f.path} embeds an image or script`);
  check(!/@\w+@/.test(text) && !text.includes('currentColor'), `${f.path} has an unresolved colour placeholder`);
  check(text.startsWith('<svg') && /viewBox=/.test(text), `${f.path} must start with <svg and have a viewBox`);
  try {
    const px = rasterize(text, 64);
    let ink = 0;
    for (let i = 3; i < px.data.length; i += 4) if (px.data[i] > 16) ink++;
    check(ink > 20, `${f.path} renders blank`);
  } catch (e) { fail(`${f.path} does not render: ${e.message}`); }
}
console.log(`svg: ${svgs.length} files render without fonts or placeholders`);

// 4. safe zones: every visible pixel of the layer must sit inside the circle
function maxRadius(rel) {
  const px = decodePng(readFileSync(join(DIST, rel)));
  const cx = (px.width - 1) / 2;
  const cy = (px.height - 1) / 2;
  let max = 0;
  for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
    if (px.data[(y * px.width + x) * 4 + 3] > 8) max = Math.max(max, Math.hypot(x - cx, y - cy));
  }
  return max;
}
for (const [rel, radius, label] of [
  ['android/adaptive-foreground-432.png', 66 * 2, '66 dp safe circle'],
  ['android/adaptive-monochrome-432.png', 66 * 2, '66 dp safe circle'],
  ['expo/adaptive-icon-foreground.png', (1024 / 108) * 33, '66 dp safe circle'],
  ['expo/adaptive-icon-monochrome.png', (1024 / 108) * 33, '66 dp safe circle'],
  ['splash/splash-icon-on-midnight.png', 1024 / 3, 'two-thirds circle (Android 12 splash)'],
  ['splash/splash-icon-on-ivory.png', 1024 / 3, 'two-thirds circle (Android 12 splash)'],
]) {
  const m = maxRadius(rel);
  check(m <= radius + 1.5, `${rel}: artwork reaches ${m.toFixed(1)} px from the centre, the ${label} allows ${radius.toFixed(1)} px`);
}
{
  const px = decodePng(readFileSync(join(DIST, 'web/icon-maskable-512.png')));
  let max = 0;
  // the white pin is the artwork; the coral to rose field behind it is the background
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const i = (y * 512 + x) * 3;
    if (px.data[i] > 235 && px.data[i + 1] > 235 && px.data[i + 2] > 235) max = Math.max(max, Math.hypot(x - 255.5, y - 255.5));
  }
  check(max > 100 && max <= 0.4 * 512 + 1.5, `icon-maskable-512.png: artwork reaches ${max.toFixed(1)} px, the 80 percent safe circle allows ${(0.4 * 512).toFixed(1)}`);
}
{
  const px = decodePng(readFileSync(join(DIST, 'android/notification-icon-96.png')));
  let bad = 0;
  let any = 0;
  for (let i = 0; i < px.data.length; i += 4) {
    if (px.data[i + 3] > 0) { any++; if (px.data[i] !== 255 || px.data[i + 1] !== 255 || px.data[i + 2] !== 255) bad++; }
  }
  check(any > 400 && bad === 0, `notification icon must be white on transparent (${bad} non-white visible pixels, ${any} visible)`);
}
{
  // 16 px favicon must still show the white pin on the warm field, with the friends inside it
  const px = decodePng(readFileSync(join(DIST, 'web/favicon-16.png')));
  let pin = 0;
  let warm = 0;
  for (let i = 0; i < px.data.length; i += 4) {
    const [red, green, blue, alpha] = px.data.slice(i, i + 4);
    if (alpha <= 200) continue;
    if (red > 220 && green > 220 && blue > 220) pin++;
    else if (red > 200 && green < 160 && blue < 140) warm++;
  }
  check(pin >= 18 && warm >= 40, `favicon-16.png must show the white pin (${pin} px) on the coral to rose field (${warm} px)`);
}

// 5. venue art against V1004
{
  const spec = JSON.parse(readFileSync(join(DIST, 'venue-art/venue-art.json'), 'utf8'));
  const sql = join(BRAND_DIR, '..', 'irl-api', 'src', 'main', 'resources', 'db', 'irl', 'V1004__irl_places.sql');
  const expected = ['restaurant', 'cafe', 'bar', 'pub', 'brewery', 'nightclub', 'fast_food', 'street_food', 'dessert', 'food_court', 'park', 'garden', 'lake', 'beach', 'viewpoint', 'trail', 'museum', 'art_gallery', 'theatre', 'cinema', 'heritage', 'market', 'mall', 'bowling', 'arcade', 'sports_venue', 'amusement', 'bookstore', 'coworking', 'activity_centre', 'other'];
  check(JSON.stringify(spec.order) === JSON.stringify(expected), 'venue-art.json order must be the 31 venue types of the brief');
  if (existsSync(sql)) {
    const text = readFileSync(sql, 'utf8');
    const rows = [...text.matchAll(/\('([a-z_]+)',\s*(?:'[a-z-]+'|NULL),\s*'[^']*',\s*'[^']*',\s*'([a-z0-9-]+)',\s*\d+\)/g)];
    check(rows.length === 31, `expected 31 venue types in V1004, parsed ${rows.length}`);
    for (const [, id, icon] of rows) {
      check(spec.types[id]?.icon === icon, `venue-art.json icon for ${id} is "${spec.types[id]?.icon}", V1004 says "${icon}"`);
    }
  } else console.log('  (V1004 not found, skipped the database cross-check)');
  check(spec.aspect === '4:3' && spec.width * 3 === spec.height * 4, 'venue art must be 4:3');
  for (const id of expected) {
    const t = spec.types[id];
    if (!t) { fail(`venue-art.json lacks ${id}`); continue; }
    for (const v of ['light', 'dark']) {
      check(existsSync(join(DIST, t[v].svg)), `${id} ${v} svg missing`);
      check(t[v].captionContrast >= 4.5, `${id} ${v}: white caption contrast ${t[v].captionContrast} < 4.5`);
      const head = readFileSync(join(DIST, t[v].svg), 'utf8').slice(0, 200);
      check(/viewBox="0 0 800 600"/.test(head), `${t[v].svg} must be an 800 x 600 (4:3) viewBox`);
    }
  }
  console.log(`venue art: ${Object.keys(spec.types).length} types x light/dark, lowest caption contrast ${Math.min(...Object.values(spec.types).flatMap((t) => [t.light.captionContrast, t.dark.captionContrast]))}:1`);
}

// 6. empty states: nine, light and dark, under 8 KB
for (const n of ['no-events', 'no-plans', 'no-communities', 'no-activity', 'no-results', 'offline', 'error', 'nobody-going', 'sign-in-required']) {
  for (const s of ['', '-dark']) {
    const f = byPath.get(`empty-states/${n}${s}.svg`);
    check(f && f.bytes < 8 * 1024, `empty-states/${n}${s}.svg must exist and be under 8 KB (${f?.bytes})`);
  }
}

// 7. colour pairs the brand promises (also printed into docs/irl/BRAND.md)
const { brand, light, dark } = tokens;
const pairs = [
  [light.text, light.background, 12, 'text on ivory'],
  [light.textSecondary, light.background, 4.5, 'secondary text on ivory (body size)'],
  [dark.text, dark.background, 12, 'text on midnight'],
  [dark.textSecondary, dark.background, 4.5, 'secondary text on midnight'],
  [brand.midnight, brand.lime, 7, 'midnight text on lime (buttons)'],
  [brand.lime, brand.midnight, 7, 'lime on midnight'],
  ['#FFFFFF', brand.midnight, 12, 'white on midnight'],
];
for (const [fg, bg, min, label] of pairs) check(contrast(fg, bg) >= min, `${label}: ${contrast(fg, bg).toFixed(2)}:1 is below ${min}:1`);

console.log(failures ? `\nVERIFY FAILED: ${failures} problem(s) in ${checks} checks` : `\nVERIFY OK: ${checks} checks passed`);
process.exit(failures ? 1 : 0);
