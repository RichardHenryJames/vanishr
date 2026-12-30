// Diagrams for docs/irl/BRAND.md: clear space and minimum sizes, and misuse examples. Output: brand/docs/*.png. Run: npm run docs-art
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND_DIR, outline } from '../lib/text.mjs';
import { C, SCHEMES, SYMBOL_INK, horizontalLockup, stackedLockup, svgDoc, symbolAt, symbolInnerMarkup, r } from '../lib/brand.mjs';
import { png } from '../lib/render.mjs';

const OUT = join(BRAND_DIR, 'docs');
mkdirSync(OUT, { recursive: true });
const VIOLET = C.violet;
const label = (text, x, y, { fill = C.midnight, size = 15, weight = 700, anchor = 'start' } = {}) => {
  const probe = outline(text, { weight, size });
  const left = anchor === 'middle' ? x - (probe.right - probe.left) / 2 : anchor === 'end' ? x - (probe.right - probe.left) : x;
  return `<path fill="${fill}" d="${outline(text, { weight, size, x: left - probe.left, y }).d}"/>`;
};

// 1. Clear space and minimum sizes
function clearSpace() {
  const W = 1240;
  const H = 640;
  let body = `<rect width="${W}" height="${H}" fill="#fff"/>`;
  // clear space: a third of the symbol height on every side
  const Hs = 150;
  const lock = horizontalLockup(Hs, SCHEMES.light);
  const unit = (Hs * 33) / SYMBOL_INK.size;
  const x0 = 60 + unit;
  const y0 = 80 + unit;
  body += `<rect x="60" y="80" width="${r(lock.width + unit * 2)}" height="${r(Hs + unit * 2)}" fill="#F4F1EA" stroke="${VIOLET}" stroke-width="2" stroke-dasharray="8 6"/>`;
  body += `<rect x="${r(x0)}" y="${r(y0)}" width="${r(lock.width)}" height="${Hs}" fill="none" stroke="#bdb7a4" stroke-width="1.5"/>`;
  body += `<g transform="translate(${r(x0)} ${r(y0)})">${lock.body}</g>`;
  const q = (cx, cy) => `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(unit / 2)}" fill="${C.lime}" stroke="${C.midnight}" stroke-width="1.5"/>`;
  body += q(60 + unit / 2, 80 + unit + Hs / 2) + q(60 + unit + lock.width + unit / 2, 80 + unit + Hs / 2) + q(x0 + lock.width / 2, 80 + unit / 2) + q(x0 + lock.width / 2, 80 + unit + Hs + unit / 2);
  body += label('Clear space: keep a third of the symbol height free on every side (the lime circles).', 60, 80 + 2 * unit + Hs + 40, { size: 16, weight: 600 });
  // minimum sizes at 1:1
  const my = 470;
  body += label('Minimum sizes, drawn at 1:1 pixels', 60, my - 24, { size: 18, weight: 800 });
  let x = 60;
  for (const [size, small, caption] of [[16, true, '16 px small cut'], [24, true, '24 px small cut'], [32, true, '32 px small cut'], [48, false, '48 px'], [64, false, '64 px']]) {
    const colours = { ...SCHEMES.light, small };
    body += small
      ? `<g transform="translate(${x} ${my}) scale(${size / 100}) translate(-10 -10)">${symbolInnerMarkup(colours)}</g>`
      : symbolAt(x, my, size, colours);
    body += label(caption, x, my + 90, { size: 12, weight: 600 });
    x += Math.max(size, 80) + 24;
  }
  const lh = horizontalLockup(24, SCHEMES.light);
  body += `<g transform="translate(${x + 20} ${my})">${lh.body}</g>` + label(`horizontal: symbol 24 px (${Math.round(lh.width)} px wide)`, x + 20, my + 90, { size: 12, weight: 600 });
  const st = stackedLockup(40, SCHEMES.light);
  body += `<g transform="translate(${x + 340} ${my - 10})">${st.body}</g>` + label(`stacked: symbol 40 px`, x + 340, my + 90, { size: 12, weight: 600 });
  writeFileSync(join(OUT, 'clear-space-and-min-size.png'), png(svgDoc(W, H, body), W));
}

// 2. Misuse
function misuse() {
  const cell = 300;
  const cols = 4;
  const items = [
    ['Do not stretch or squash', (x, y) => `<g transform="translate(${x + 20} ${y + 60}) scale(1.5 0.8)">${symbolAt(0, 0, 120, SCHEMES.light)}</g>`, C.ivory],
    ['Do not recolour the pin', (x, y) => symbolAt(x + 80, y + 50, 140, { ink: C.violet, spark: C.lime }), C.ivory],
    ['Do not outline it', (x, y) => `<g transform="translate(${x + 80} ${y + 50})"><path d="M70 136C55 119 36 100 36 77a34 34 0 0 1 68 0c0 23-19 42-34 59z" fill="none" stroke="${C.midnight}" stroke-width="5"/></g>`, C.ivory],
    ['Do not rotate or tilt', (x, y) => `<g transform="rotate(32 ${x + 150} ${y + 120})">${symbolAt(x + 80, y + 50, 140, SCHEMES.light)}</g>`, C.ivory],
    ['Do not add shadows or glows', (x, y) => `<defs><filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="6" dy="10" stdDeviation="6" flood-color="#000" flood-opacity=".5"/></filter></defs><g filter="url(#sh)">${symbolAt(x + 80, y + 50, 140, SCHEMES.light)}</g>`, C.ivory],
    ['Do not show the friends without the pin', (x, y) => `<g transform="translate(${x + 150} ${y + 110})"><circle cx="-30" cy="-20" r="22" fill="${C.lime}"/><circle cx="30" cy="-20" r="22" fill="${C.violet}"/></g>`, C.ivory],
    ['Do not put the midnight pin on a dark photo', (x, y) => `<rect x="${x}" y="${y}" width="${cell - 20}" height="${cell - 70}" fill="#23263A"/>${symbolAt(x + 70, y + 40, 140, SCHEMES.light)}`, C.ivory],
    ['Do not change the wordmark type', (x, y) => `${symbolAt(x + 20, y + 90, 70, SCHEMES.light)}<path fill="${C.midnight}" d="${outline('IRL Around', { weight: 300, size: 25, x: x + 104, y: y + 136, tracking: 0.12 }).d}"/>`, C.ivory],
  ];
  const rows = Math.ceil(items.length / cols);
  const W = cols * cell + 20;
  const H = rows * (cell - 10) + 20;
  let body = `<rect width="${W}" height="${H}" fill="#fff"/>`;
  items.forEach(([title, draw, bg], i) => {
    const x = 20 + (i % cols) * cell;
    const y = 20 + Math.floor(i / cols) * (cell - 10);
    body += `<rect x="${x}" y="${y}" width="${cell - 20}" height="${cell - 70}" rx="12" fill="${bg}" stroke="#e1dccf"/>`;
    body += draw(x, y);
    body += `<circle cx="${x + cell - 44}" cy="${y + 26}" r="14" fill="#C8362F"/><path d="M${x + cell - 51} ${y + 19}l14 14M${x + cell - 37} ${y + 19}l-14 14" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`;
    const lines = title.length > 30 ? [title.slice(0, title.lastIndexOf(' ', 30)), title.slice(title.lastIndexOf(' ', 30) + 1)] : [title];
    lines.forEach((l, k) => (body += label(l, x, y + cell - 40 + k * 20, { size: 15, weight: 700 })));
  });
  writeFileSync(join(OUT, 'misuse.png'), png(svgDoc(W, H, body), W));
}

clearSpace();
misuse();
console.log('docs/clear-space-and-min-size.png, docs/misuse.png');
