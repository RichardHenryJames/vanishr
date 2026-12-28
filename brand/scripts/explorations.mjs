// Renders every brand/explorations/concept-*.svg at 16/32/64/512 px on ivory, midnight and a busy synthetic photograph,
// plus a magnified small-size sheet (nearest-neighbour) to judge 16 px legibility. Run: npm run explore
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BRAND_DIR } from '../lib/text.mjs';
import { rasterize, png } from '../lib/render.mjs';
import { encodePng, nearestUpscale } from '../lib/png.mjs';
import { photoSvg } from '../lib/photo.mjs';

const dir = process.argv[2] ? resolve(process.argv[2]) : join(BRAND_DIR, 'explorations');
const IVORY = '#F4F1EA';
const MIDNIGHT = '#171A2C';
const photoPng = png(photoSvg(1600, 900), 1600);
const photoUri = `data:image/png;base64,${photoPng.toString('base64')}`;

const concepts = readdirSync(dir).filter((f) => /^concept-.*\.svg$/.test(f)).sort();
const inner = (file) => readFileSync(join(dir, file), 'utf8').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

const backgrounds = [
  { name: 'ivory', fill: IVORY, ink: MIDNIGHT },
  { name: 'midnight', fill: MIDNIGHT, ink: IVORY },
  { name: 'photo', fill: null, ink: IVORY },
];

const sym = (markup, ink, x, y, size) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 120 120" color="${ink}">${markup}</svg>`;
const backdrop = (bg, x, y, w, h) =>
  bg.fill
    ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg.fill}"/>`
    : `<svg x="${x}" y="${y}" width="${w}" height="${h}"><image href="${photoUri}" x="${-(x % 300) - 60}" y="${-60}" width="1600" height="900"/></svg>`;

for (const file of concepts) {
  const markup = inner(file);
  const W = 1680;
  const H = 660;
  let body = '';
  backgrounds.forEach((bg, i) => {
    const x = 20 + i * 550;
    body += backdrop(bg, x, 20, 540, 620);
    body += sym(markup, bg.ink, x + 14, 34, 512);
    let sx = x + 24;
    for (const s of [64, 32, 16]) {
      body += sym(markup, bg.ink, sx, 560, s);
      sx += s + 40;
    }
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#888"/>${body}</svg>`;
  writeFileSync(join(dir, `sheet-${file.replace(/^concept-|\.svg$/g, '')}.png`), png(svg, W));
}

// Magnified small sizes: 16 px at 8x and 32 px at 4x, per concept (rows) and background (column pairs).
const cell = 128;
const gap = 12;
const cols = backgrounds.length * 2;
const sheet = { width: cols * (cell + gap) + gap, height: concepts.length * (cell + gap) + gap };
const out = Buffer.alloc(sheet.width * sheet.height * 4, 0x88);
for (let p = 3; p < out.length; p += 4) out[p] = 255;
const photoBase = rasterize(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><image href="${photoUri}" x="-500" y="-250" width="1600" height="900"/></svg>`, 400);

concepts.forEach((file, row) => {
  const markup = inner(file);
  backgrounds.forEach((bg, bi) => {
    [16, 32].forEach((size, si) => {
      const bgMarkup = bg.fill ? `<rect width="${size}" height="${size}" fill="${bg.fill}"/>` : '';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bgMarkup}${sym(markup, bg.ink, 0, 0, size)}</svg>`;
      const px = rasterize(svg, size);
      if (!bg.fill) {
        // composite over a crop of the photograph at 1:1 so the magnified pixels are real
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const b = ((y + 100 + row * 20) * photoBase.width + (x + 100 + row * 20)) * 4;
          const a = px.data[i + 3] / 255;
          for (let c = 0; c < 3; c++) px.data[i + c] = Math.round(px.data[i + c] * a + photoBase.data[b + c] * (1 - a));
          px.data[i + 3] = 255;
        }
      }
      const up = nearestUpscale(px, cell / size);
      const ox = gap + (bi * 2 + si) * (cell + gap);
      const oy = gap + row * (cell + gap);
      for (let y = 0; y < cell; y++) up.data.copy(out, ((oy + y) * sheet.width + ox) * 4, y * cell * 4, (y + 1) * cell * 4);
    });
  });
});
writeFileSync(join(dir, 'sheet-small-sizes-magnified.png'), encodePng({ ...sheet, channels: 4, data: out }));
console.log(`explorations: ${concepts.length} concepts rendered into ${dir}`);
