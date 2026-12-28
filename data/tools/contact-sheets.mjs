// Build numbered contact sheets from the candidates of one or more slots, for visual review.
// Usage: node contact-sheets.mjs [--from=0] [--per=8] [--cols=4] [--w=400] [--h=270] [--name=review-1] slotId [slotId ...]
// Writes cache/sheets/<name>.jpg: one titled block per slot, tiles numbered with the candidate index in cache/candidates/<slot>.json.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { CACHE_DIR, getBinary } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const from = Number(opt('from', 0));
const per = Number(opt('per', 8));
const slots = args.filter((a) => !a.startsWith('--'));
const name = opt('name', `review-${slots[0]}`);

export function previewUrl(originalUrl, width = 500) {
  // https://upload.wikimedia.org/wikipedia/commons/a/ab/Name.jpg -> .../commons/thumb/a/ab/Name.jpg/500px-Name.jpg
  const m = originalUrl.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f]\/[0-9a-f]{2})\/(.+)$/);
  if (!m) throw new Error(`Unexpected url ${originalUrl}`);
  return `${m[1]}/thumb/${m[2]}/${m[3]}/${width}px-${m[3]}`;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const label = (n) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" rx="6" fill="#000" fill-opacity="0.8"/><text x="30" y="29" font-family="Verdana, Arial, sans-serif" font-size="24" font-weight="bold" fill="#fff" text-anchor="middle">${n}</text></svg>`,
  );
const banner = (text, w) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="34"><rect width="${w}" height="34" fill="#111"/><text x="10" y="24" font-family="Verdana, Arial, sans-serif" font-size="20" font-weight="bold" fill="#ffd54a">${esc(text)}</text></svg>`,
  );

const W = Number(opt('w', 400)), H = Number(opt('h', 270)), GAP = 4, COLS = Number(opt('cols', 4));
const blocks = [];
for (const slot of slots) {
  const cands = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'candidates', `${slot}.json`), 'utf8'));
  const part = cands.slice(from, from + per);
  const tiles = [];
  for (let k = 0; k < part.length; k++) {
    try {
      tiles.push({ i: from + k, buf: await getBinary(previewUrl(part[k].url), 'thumbs') });
    } catch (e) {
      console.error(`  ! ${slot} #${from + k}: ${e.message}`);
    }
  }
  blocks.push({ slot, tiles, total: cands.length });
}

const width = COLS * (W + GAP);
const composites = [];
let y = 0;
for (const b of blocks) {
  composites.push({ input: banner(`${b.slot}   (${from}..${from + per - 1} of ${b.total})`, width), left: 0, top: y });
  y += 36;
  const rows = Math.max(1, Math.ceil(b.tiles.length / COLS));
  for (let k = 0; k < b.tiles.length; k++) {
    const x = (k % COLS) * (W + GAP), ty = y + Math.floor(k / COLS) * (H + GAP);
    const img = await sharp(b.tiles[k].buf).resize(W, H, { fit: 'cover' }).toBuffer();
    composites.push({ input: img, left: x, top: ty });
    composites.push({ input: label(b.tiles[k].i), left: x + 4, top: ty + 4 });
  }
  y += rows * (H + GAP) + 6;
}
fs.mkdirSync(path.join(CACHE_DIR, 'sheets'), { recursive: true });
const out = path.join(CACHE_DIR, 'sheets', `${name}.jpg`);
await sharp({ create: { width, height: y, channels: 3, background: '#222' } }).composite(composites).jpeg({ quality: 78 }).toFile(out);
console.log(out);
