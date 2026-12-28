// Diagrams for docs/irl/BRAND.md: construction grid, clear space and minimum sizes, and misuse examples. Output: brand/docs/*.png. Run: npm run docs-art
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND_DIR, outline } from '../lib/text.mjs';
import { C, SCHEMES, SYMBOL_INK, horizontalLockup, stackedLockup, svgDoc, symbolAt, symbolInnerMarkup, r } from '../lib/brand.mjs';
import { png } from '../lib/render.mjs';
import { geometry, P, SMALL } from './symbol-geometry.mjs';

const OUT = join(BRAND_DIR, 'docs');
mkdirSync(OUT, { recursive: true });
const VIOLET = C.violet;
const label = (text, x, y, { fill = C.midnight, size = 15, weight = 700, anchor = 'start' } = {}) => {
  const probe = outline(text, { weight, size });
  const left = anchor === 'middle' ? x - (probe.right - probe.left) / 2 : anchor === 'end' ? x - (probe.right - probe.left) : x;
  return `<path fill="${fill}" d="${outline(text, { weight, size, x: left - probe.left, y }).d}"/>`;
};

// 1. Construction grid: the 120 unit grid, ring radii, notch circle, spark angle. Left: the symbol. Right: the small optical cut.
function construction() {
  const S = 5; // px per grid unit
  const panel = (p, ox, oy, title, symbolMarkup) => {
    const g = geometry(p);
    const X = (v) => ox + v * S;
    const Y = (v) => oy + v * S;
    let body = `<rect x="${ox}" y="${oy}" width="${120 * S}" height="${120 * S}" fill="${C.ivory}" stroke="#d8d3c4" stroke-width="2"/>`;
    for (let i = 10; i < 120; i += 10) {
      const major = i === 60;
      body += `<path d="M${X(i)} ${oy}V${oy + 120 * S}M${ox} ${Y(i)}H${ox + 120 * S}" stroke="${major ? '#bdb7a4' : '#e1dccf'}" stroke-width="${major ? 1.6 : 1}"/>`;
    }
    body += `<g transform="translate(${ox} ${oy}) scale(${S})">${symbolMarkup}</g>`;
    const dash = `fill="none" stroke="${VIOLET}" stroke-width="1.6" stroke-dasharray="6 5"`;
    body += `<circle cx="${X(60)}" cy="${Y(60)}" r="${g.Ro * S}" ${dash}/><circle cx="${X(60)}" cy="${Y(60)}" r="${g.Ri * S}" ${dash}/>`;
    body += `<circle cx="${X(60)}" cy="${Y(60)}" r="${p.ringRadius * S}" fill="none" stroke="${VIOLET}" stroke-width="1" opacity=".55"/>`;
    body += `<circle cx="${X(g.S.x)}" cy="${Y(g.S.y)}" r="${g.Rk * S}" ${dash}/>`;
    const rad = (p.sparkAngle * Math.PI) / 180;
    body += `<path d="M${X(60)} ${Y(60)}L${X(60 + 62 * Math.cos(rad))} ${Y(60 + 62 * Math.sin(rad))}" stroke="${VIOLET}" stroke-width="1.6"/>`;
    body += `<path d="M${X(60 + 30)} ${Y(60)}A${30 * S} ${30 * S} 0 0 0 ${X(60 + 30 * Math.cos(rad))} ${Y(60 + 30 * Math.sin(rad))}" fill="none" stroke="${VIOLET}" stroke-width="1.6"/>`;
    body += label(`${Math.abs(p.sparkAngle)}°`, X(60 + 33), Y(60 - 10), { fill: VIOLET, size: 15 });
    const legend = [
      `ring: outer R ${g.Ro}, inner R ${g.Ri} (width ${p.ringWidth}), centre line R ${p.ringRadius}`,
      `point ("you"): R ${p.dotRadius} at the centre (60, 60)`,
      `spark ("the plan"): R ${p.sparkRadius}, centre on the ring centre line at ${Math.abs(p.sparkAngle)}° above the horizontal`,
      `notch: the ring is cut by a circle of R ${g.Rk} around the spark, leaving a ${p.gap} unit gap`,
    ];
    legend.forEach((line, i) => (body += label(line, ox, oy + 120 * S + 30 + i * 22, { size: 14, weight: 600 })));
    body += label(title, ox, oy - 14, { size: 20, weight: 800 });
    return body;
  };
  const W = 2 * 120 * S + 150;
  const H = 120 * S + 70 + 130;
  const left = panel(P, 50, 70, 'Symbol: 120 unit grid, one unit = 1/120 of the height', symbolInnerMarkup({ ink: C.midnight }));
  const right = panel(SMALL, 50 + 120 * S + 50, 70, 'Small optical cut: 16 to 48 px', symbolInnerMarkup({ ink: C.midnight, small: true }));
  writeFileSync(join(OUT, 'construction.png'), png(svgDoc(W, H, `<rect width="${W}" height="${H}" fill="#fff"/>${left}${right}`), W));
}

// 2. Clear space and minimum sizes
function clearSpace() {
  const W = 1240;
  const H = 640;
  let body = `<rect width="${W}" height="${H}" fill="#fff"/>`;
  // clear space: one spark diameter (32 units of 120, about a third of the symbol height) on every side
  const Hs = 150;
  const lock = horizontalLockup(Hs, SCHEMES.light);
  const unit = (Hs * 32) / SYMBOL_INK.size;
  const x0 = 60 + unit;
  const y0 = 80 + unit;
  body += `<rect x="60" y="80" width="${r(lock.width + unit * 2)}" height="${r(Hs + unit * 2)}" fill="#F4F1EA" stroke="${VIOLET}" stroke-width="2" stroke-dasharray="8 6"/>`;
  body += `<rect x="${r(x0)}" y="${r(y0)}" width="${r(lock.width)}" height="${Hs}" fill="none" stroke="#bdb7a4" stroke-width="1.5"/>`;
  body += `<g transform="translate(${r(x0)} ${r(y0)})">${lock.body}</g>`;
  const q = (cx, cy) => `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(unit / 2)}" fill="${C.lime}" stroke="${C.midnight}" stroke-width="1.5"/>`;
  body += q(60 + unit / 2, 80 + unit + Hs / 2) + q(60 + unit + lock.width + unit / 2, 80 + unit + Hs / 2) + q(x0 + lock.width / 2, 80 + unit / 2) + q(x0 + lock.width / 2, 80 + unit + Hs + unit / 2);
  body += label('Clear space: keep one spark diameter free on every side (the lime circles, about 1/3 of the symbol height).', 60, 80 + 2 * unit + Hs + 40, { size: 16, weight: 600 });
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

// 3. Misuse
function misuse() {
  const cell = 300;
  const cols = 4;
  const items = [
    ['Do not stretch or squash', (x, y) => `<g transform="translate(${x + 20} ${y + 60}) scale(1.5 0.8)">${symbolAt(0, 0, 120, SCHEMES.light)}</g>`, C.ivory],
    ['Do not recolour the ring or spark', (x, y) => symbolAt(x + 80, y + 50, 140, { ink: C.violet, spark: '#FF6B6B' }), C.ivory],
    ['Do not outline it', (x, y) => `<g transform="translate(${x + 80} ${y + 50})"><circle cx="70" cy="70" r="64" fill="none" stroke="${C.midnight}" stroke-width="5"/><circle cx="70" cy="70" r="14" fill="none" stroke="${C.midnight}" stroke-width="5"/><circle cx="108" cy="32" r="20" fill="none" stroke="${C.lime}" stroke-width="5"/></g>`, C.ivory],
    ['Do not rotate or tilt', (x, y) => `<g transform="rotate(32 ${x + 150} ${y + 120})">${symbolAt(x + 80, y + 50, 140, SCHEMES.light)}</g>`, C.ivory],
    ['Do not add shadows or glows', (x, y) => `<defs><filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="6" dy="10" stdDeviation="6" flood-color="#000" flood-opacity=".5"/></filter></defs><g filter="url(#sh)">${symbolAt(x + 80, y + 50, 140, SCHEMES.light)}</g>`, C.ivory],
    ['Do not put the lime spark on ivory without the ring', (x, y) => `<circle cx="${x + 150}" cy="${y + 120}" r="46" fill="${C.lime}"/>${label('IRL Around', x + 150, y + 215, { size: 26, weight: 800, anchor: 'middle', fill: C.lime })}`, C.ivory],
    ['Do not use midnight on a dark photo', (x, y) => `<rect x="${x}" y="${y}" width="${cell - 20}" height="${cell - 70}" fill="#26324f"/>${symbolAt(x + 70, y + 40, 140, SCHEMES.light)}`, C.ivory],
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

construction();
clearSpace();
misuse();
console.log('docs/construction.png, docs/clear-space-and-min-size.png, docs/misuse.png');
