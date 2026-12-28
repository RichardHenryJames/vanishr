// Fills the generated blocks of docs/irl/BRAND.md (file table, contrast table, type scale, venue art table) from dist/manifest.json and the shared tokens,
// so the documentation cannot drift from what is exported. Run after npm run build: npm run docs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BRAND_DIR } from '../lib/text.mjs';
import { DIST } from '../lib/emit.mjs';
import { SHARED_TOKENS, contrast } from '../lib/tokens.mjs';
import { tokens } from '../lib/brand.mjs';

const DOC = join(BRAND_DIR, '..', 'docs', 'irl', 'BRAND.md');
let doc = readFileSync(DOC, 'utf8');
const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf8'));
const shared = await import(pathToFileURL(SHARED_TOKENS).href);

function fill(name, markdown) {
  const start = `<!-- GENERATED:${name}:start -->`;
  const end = `<!-- GENERATED:${name}:end -->`;
  const a = doc.indexOf(start);
  const b = doc.indexOf(end);
  if (a < 0 || b < 0) throw new Error(`BRAND.md lacks the ${name} markers`);
  doc = doc.slice(0, a + start.length) + '\n' + markdown.trim() + '\n' + doc.slice(b);
}

const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`);
const size = (f) => (f.width && f.height ? `${f.width} x ${f.height}${f.alpha === true ? ', alpha' : f.alpha === false ? ', opaque' : ''}` : f.sizes ? f.sizes.join('/') + ' px' : '');

// 1. every exported file
{
  const groups = [
    ['logo', 'Logos'],
    ['app', 'App icons'],
    ['android', 'Android'],
    ['expo', 'Expo asset set (same artwork at the sizes Expo asks for)'],
    ['web', 'Web'],
    ['splash', 'Splash'],
    ['social', 'Social, store and share images'],
    ['venue-art', 'Venue art kit'],
    ['empty-states', 'Empty-state illustrations'],
  ];
  let md = `Every file below is produced by \`npm run build\` in \`brand/\` (${manifest.count} files plus \`manifest.json\`). Paths are relative to \`brand/dist/\`.\n\n`;
  for (const [dir, title] of groups) {
    const files = manifest.files.filter((f) => f.group === dir);
    md += `#### ${title} (${files.length} files)\n\n`;
    const collapse = files.length > 24;
    if (collapse) md += `<details><summary>Show all ${files.length} files</summary>\n\n`;
    md += '| File | Size | Weight | Use |\n|---|---|---|---|\n';
    for (const f of files) md += `| \`${f.path}\` | ${size(f)} | ${kb(f.bytes)} | ${f.use.replaceAll('|', '/')} |\n`;
    if (collapse) md += '\n</details>\n';
    md += '\n';
  }
  md += `#### Index\n\n| File | Use |\n|---|---|\n| \`manifest.json\` | Machine-readable list of every file above (path, bytes, size, use), written by the build and checked by \`npm run verify\`. |\n`;
  fill('files', md);
}

// 2. contrast
{
  const level = (r) => (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA large / graphics only' : 'fails: decoration only');
  const row = (fg, bg, fgName, bgName, use) => {
    const r = contrast(fg, bg);
    return `| ${fgName} \`${fg}\` | ${bgName} \`${bg}\` | **${r.toFixed(2)}:1** | ${level(r)} | ${use} |`;
  };
  const { brand, light, dark } = tokens;
  const lines = [
    '| Foreground | Background | Ratio | WCAG 2.x | Use |',
    '|---|---|---|---|---|',
    row(light.text, light.background, 'Text midnight', 'Ivory', 'All body and headline text in light mode'),
    row(light.textSecondary, light.background, 'Secondary text', 'Ivory', 'Body-size secondary text, meta, captions (use this one, not the brand grey)'),
    row(brand.gray, light.background, 'Brand grey', 'Ivory', 'Large type (24 px+ or 18.7 px bold) and decoration only; fails for body-size text'),
    row(light.textSecondary, light.surfaceRaised, 'Secondary text', 'White card', 'Secondary text on cards'),
    row(light.textTertiary, light.surface, 'Tertiary text', 'Surface', 'Placeholders and disabled hints (not required to be read)'),
    row(brand.midnight, brand.lime, 'Midnight', 'Electric lime', 'Text and icons on lime buttons, chips and the Create button'),
    row(brand.lime, light.background, 'Electric lime', 'Ivory', 'Never as text or an icon on ivory; fills and rings only, always next to midnight'),
    row(light.violet, light.background, 'Soft violet', 'Ivory', 'Graphic accent only, never text; text on violet fills is midnight'),
    row(brand.midnight, light.violet, 'Midnight', 'Soft violet', 'Text on violet fills'),
    row(light.danger, light.background, 'Danger', 'Ivory', 'Error text on ivory'),
    row(light.success, light.background, 'Success', 'Ivory', 'Success text on ivory'),
    row(light.warning, light.background, 'Warning', 'Ivory', 'Warning icon and text on ivory (keep text 16 px bold+ or pair with an icon and midnight label)'),
    row(dark.text, dark.background, 'Text ivory', 'Midnight', 'All body and headline text in dark mode'),
    row(dark.textSecondary, dark.background, 'Secondary text', 'Midnight', 'Secondary text in dark mode'),
    row(dark.textSecondary, dark.surface, 'Secondary text', 'Dark surface', 'Secondary text on cards in dark mode'),
    row(dark.textTertiary, dark.background, 'Tertiary text', 'Midnight', 'Placeholders and disabled hints'),
    row(brand.lime, dark.background, 'Electric lime', 'Midnight', 'Accent text, icons, rings and the spark on midnight'),
    row(dark.violet, dark.background, 'Violet (dark)', 'Midnight', 'Accent text and icons on midnight'),
    row(dark.danger, dark.background, 'Danger (dark)', 'Midnight', 'Error text on midnight'),
    row(dark.success, dark.background, 'Success (dark)', 'Midnight', 'Success text on midnight'),
    row(dark.warning, dark.background, 'Warning (dark)', 'Midnight', 'Warning text on midnight'),
    row('#FFFFFF', brand.midnight, 'White', 'Midnight', 'White text on the dark scrim over photography'),
  ];
  fill('contrast', lines.join('\n'));
}

// 3. type scale
{
  const use = {
    display: 'Editorial headings, hero titles', headline: 'Page titles', section: 'Section headings (rails)', subsection: 'Sub headings, sheet titles', eventTitle: 'Event and place titles on cards',
    body: 'Running text', bodyStrong: 'Emphasis inside body text', secondary: 'Secondary copy under titles', meta: 'Date, venue, distance chips', label: 'Overlines and tab labels (uppercase)', button: 'Button text', caption: 'Captions, legal, timestamps',
  };
  let md = '| Style | Size / line (px or dp) | Weight | Tracking | Use |\n|---|---|---|---|---|\n';
  for (const [name, s] of Object.entries(shared.type)) md += `| \`${name}\` | ${s.size} / ${s.line} | ${s.weight} | ${s.tracking > 0 ? '+' : ''}${s.tracking} em${s.uppercase ? ', UPPERCASE' : ''} | ${use[name] ?? ''} |\n`;
  fill('type', md);
}

// 4. venue art
{
  const spec = JSON.parse(readFileSync(join(DIST, 'venue-art', 'venue-art.json'), 'utf8'));
  let md = '| Type | Category | V1004 icon | Pattern | Light gradient | Caption contrast light / dark |\n|---|---|---|---|---|---|\n';
  for (const id of spec.order) {
    const t = spec.types[id];
    md += `| \`${id}\` | ${t.category ?? '(none)'} | \`${t.icon}\` | ${t.pattern} | \`${t.light.from}\` to \`${t.light.to}\` | ${t.light.captionContrast}:1 / ${t.dark.captionContrast}:1 |\n`;
  }
  fill('venue', md);
}

writeFileSync(DOC, doc);
console.log('docs/irl/BRAND.md generated blocks updated');
