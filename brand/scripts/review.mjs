// Renders review sheets into brand/review/ so the output can be LOOKED at (the brief asks for visual verification, not just file checks).
// Run after `npm run build`: npm run review
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND_DIR } from '../lib/text.mjs';
import { C, SCHEMES, svgDoc, symbolAt } from '../lib/brand.mjs';
import { png } from '../lib/render.mjs';
import { decodePng, encodePng, nearestUpscale } from '../lib/png.mjs';
import { photoSvg } from '../lib/photo.mjs';

const DIST = join(BRAND_DIR, 'dist');
const OUT = join(BRAND_DIR, 'review');
mkdirSync(OUT, { recursive: true });
const read = (rel) => readFileSync(join(DIST, rel));
const uri = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
const save = (name, svg, width) => {
  writeFileSync(join(OUT, name), png(svg, width));
  console.log('review/' + name);
};

// Labels are outlined with Manrope (resvg is run without system fonts).
import { outline } from '../lib/text.mjs';
const tag = (text, x, y, fill = '#ffffff', size = 15) => `<path fill="${fill}" d="${outline(text, { weight: 600, size, x, y }).d}"/>`;

function magnified(buf, factor, bg) {
  const px = decodePng(buf);
  if (px.channels === 4 && bg) {
    for (let i = 0; i < px.data.length; i += 4) {
      const a = px.data[i + 3] / 255;
      for (let c = 0; c < 3; c++) px.data[i + c] = Math.round(px.data[i + c] * a + bg[c] * (1 - a));
      px.data[i + 3] = 255;
    }
  }
  return encodePng(nearestUpscale(px, factor));
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// 1. App icon at 48 px (natural and magnified), plus the favicon at 16 px on light and dark tabs
{
  const icon48 = png(readFileSync(join(DIST, 'app/app-icon.svg'), 'utf8'), 48);
  const ico = readFileSync(join(DIST, 'web/favicon-16.png'));
  let body = `<rect width="900" height="380" fill="#808080"/>`;
  body += tag('app icon at 48 px (left), magnified 6x (right)', 20, 28);
  body += `<image href="${uri(icon48)}" x="20" y="50" width="48" height="48"/>`;
  body += `<image href="${uri(magnified(icon48, 6))}" x="100" y="50" width="288" height="288"/>`;
  body += tag('favicon 16 px: natural on light/dark tab, magnified 16x', 420, 28);
  body += `<rect x="420" y="50" width="120" height="30" fill="#F4F1EA"/><image href="${uri(ico)}" x="430" y="57" width="16" height="16"/>`;
  body += `<rect x="560" y="50" width="120" height="30" fill="#202337"/><image href="${uri(ico)}" x="570" y="57" width="16" height="16"/>`;
  body += `<image href="${uri(magnified(ico, 16))}" x="420" y="100" width="256" height="256"/>`;
  save('app-icon-48-and-favicon-16.png', svgDoc(900, 380, body), 900);
}

// 2. Adaptive icon under four launcher masks, with the 66 dp safe circle, and the monochrome themed icon
{
  const fg = uri(read('android/adaptive-foreground-432.png'));
  const bg = uri(read('android/adaptive-background-432.png'));
  const mono = uri(read('android/adaptive-monochrome-432.png'));
  const S = 216; // half size render of the 432 px layers
  const masks = {
    circle: `<circle cx="${S / 2}" cy="${S / 2}" r="${S / 2}"/>`,
    squircle: (() => {
      const n = 4;
      let d = '';
      for (let i = 0; i <= 120; i++) {
        const t = (i / 120) * Math.PI * 2;
        const x = S / 2 + (S / 2) * Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** (2 / n);
        const y = S / 2 + (S / 2) * Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** (2 / n);
        d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
      }
      return `<path d="${d}Z"/>`;
    })(),
    'rounded square': `<rect width="${S}" height="${S}" rx="${S * 0.22}"/>`,
    teardrop: `<path d="M${S / 2} 0 A${S / 2} ${S / 2} 0 0 1 ${S} ${S / 2} L${S} ${S} L${S / 2} ${S} A${S / 2} ${S / 2} 0 0 1 0 ${S / 2} A${S / 2} ${S / 2} 0 0 1 ${S / 2} 0Z" transform="rotate(0)"/>`,
  };
  // The adaptive canvas is 108 dp but the visible mask is 72 dp: crop the 432 layers to the middle 288 px (144 at this scale), scaled to S.
  const cell = 260;
  const W = 4 * cell + 20;
  let body = `<defs><linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9b08c"/><stop offset="1" stop-color="#7a8fb8"/></linearGradient></defs><rect width="${W}" height="${cell * 2 + 80}" fill="url(#wall)"/>`;
  Object.entries(masks).forEach(([name, shape], i) => {
    const x = 20 + i * cell;
    const id = `m${i}`;
    const visible = S * (108 / 72); // layer drawn larger so only the central 72 dp lands inside the S x S mask
    const off = (S - visible) / 2;
    body += `<defs><clipPath id="${id}">${shape}</clipPath></defs>`;
    body += `<g transform="translate(${x} 40)"><g clip-path="url(#${id})"><image href="${bg}" x="${off}" y="${off}" width="${visible}" height="${visible}"/><image href="${fg}" x="${off}" y="${off}" width="${visible}" height="${visible}"/></g></g>`;
    body += tag(name, x, 30, '#171A2C', 16);
    // second row: same crop with the 66 dp safe circle drawn
    body += `<g transform="translate(${x} ${40 + cell})"><g clip-path="url(#${id})"><image href="${bg}" x="${off}" y="${off}" width="${visible}" height="${visible}"/><image href="${fg}" x="${off}" y="${off}" width="${visible}" height="${visible}"/></g><circle cx="${S / 2}" cy="${S / 2}" r="${(S / 72) * 33}" fill="none" stroke="#ff3b6b" stroke-width="2" stroke-dasharray="6 4"/></g>`;
  });
  body += tag('top: adaptive icon (foreground over background) under four masks. bottom: same with the 66 dp safe circle in red', 20, cell * 2 + 70, '#171A2C', 15);
  save('adaptive-icon-masks.png', svgDoc(W, cell * 2 + 80, body), W);

  // Themed (monochrome) icon: system tints the alpha with a colour from the wallpaper
  const themes = [['#D3E3FD', '#0B1B3A'], ['#2C3A27', '#CFE9B4'], ['#E8E3FF', '#2A1F66'], ['#303030', '#E6E6E6']];
  let b2 = `<rect width="${themes.length * cell + 20}" height="${cell + 50}" fill="#bdbdbd"/>`;
  themes.forEach(([bgc, fgc], i) => {
    const x = 20 + i * cell;
    const visible = S * (108 / 72);
    const off = (S - visible) / 2;
    // recolour the alpha mask with an SVG filter
    b2 += `<defs><clipPath id="t${i}"><circle cx="${S / 2}" cy="${S / 2}" r="${S / 2}"/></clipPath><filter id="tint${i}" color-interpolation-filters="sRGB"><feFlood flood-color="${fgc}" result="f"/><feComposite in="f" in2="SourceAlpha" operator="in"/></filter></defs>`;
    b2 += `<g transform="translate(${x} 30)"><g clip-path="url(#t${i})"><rect width="${S}" height="${S}" fill="${bgc}"/><image href="${mono}" x="${off}" y="${off}" width="${visible}" height="${visible}" filter="url(#tint${i})"/></g></g>`;
  });
  b2 += tag('Android 13 themed icons: monochrome layer tinted by four example wallpaper palettes', 20, cell + 38, '#171A2C', 14);
  save('adaptive-icon-monochrome-themed.png', svgDoc(themes.length * cell + 20, cell + 50, b2), themes.length * cell + 20);
}

// 4. Venue art contact sheets (light and dark) with a white caption laid over each card, the way the app uses them
{
  const spec = JSON.parse(readFileSync(join(DIST, 'venue-art', 'venue-art.json'), 'utf8'));
  for (const variant of ['light', 'dark']) {
    const cols = 6;
    const cw = 320;
    const ch = 240;
    const gap = 14;
    const ids = spec.order;
    const rows = Math.ceil(ids.length / cols);
    const W = cols * (cw + gap) + gap;
    const H = rows * (ch + gap) + gap;
    let body = `<rect width="${W}" height="${H}" fill="${variant === 'light' ? C.ivory : C.midnight}"/>`;
    ids.forEach((id, i) => {
      const x = gap + (i % cols) * (cw + gap);
      const y = gap + Math.floor(i / cols) * (ch + gap);
      const file = spec.types[id][variant].svg;
      body += `<clipPath id="c${i}"><rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="16"/></clipPath>`;
      body += `<image href="${uri(png(readFileSync(join(DIST, file), 'utf8'), 640))}" x="${x}" y="${y}" width="${cw}" height="${ch}" clip-path="url(#c${i})"/>`;
      body += `<path fill="#fff" d="${outline(id.replace(/_/g, ' '), { weight: 800, size: 22, x: x + 16, y: y + ch - 38, tracking: -0.015 }).d}"/>`;
      body += `<path fill="#fff" fill-opacity=".85" d="${outline('0.6 km  ·  Sample', { weight: 600, size: 13, x: x + 16, y: y + ch - 16 }).d}"/>`;
    });
    save(`venue-art-${variant}.png`, svgDoc(W, H, body), W);
  }
}

// 5. Empty-state illustrations on ivory and midnight, with the kind of sentence and button the apps put under them
{
  const names = ['no-events', 'no-plans', 'no-communities', 'no-activity', 'no-results', 'offline', 'error', 'nobody-going', 'sign-in-required'];
  const copy = { 'no-events': 'No events yet', 'no-plans': 'No plans yet', 'no-communities': 'No communities yet', 'no-activity': 'All quiet here', 'no-results': 'Nothing matches', offline: 'You are offline', error: 'Something went wrong', 'nobody-going': 'Be the first to go', 'sign-in-required': 'Sign in to continue' };
  for (const [theme, bg, fg, card] of [['light', C.ivory, C.midnight, '#FBF9F4'], ['dark', C.midnight, C.ivory, '#202337']]) {
    const cw = 360;
    const ch = 380;
    const gap = 16;
    const W = 3 * (cw + gap) + gap;
    const H = 3 * (ch + gap) + gap;
    let body = `<rect width="${W}" height="${H}" fill="${bg}"/>`;
    names.forEach((n, i) => {
      const x = gap + (i % 3) * (cw + gap);
      const y = gap + Math.floor(i / 3) * (ch + gap);
      const file = readFileSync(join(DIST, 'empty-states', `${n}${theme === 'dark' ? '-dark' : ''}.svg`), 'utf8');
      const inner = file.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
      body += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="16" fill="${card}"/>`;
      body += `<svg x="${x + 20}" y="${y + 20}" width="320" height="240" viewBox="0 0 320 240">${inner}</svg>`;
      const t = outline(copy[n], { weight: 800, size: 22, tracking: -0.015 });
      body += `<path fill="${fg}" d="${outline(copy[n], { weight: 800, size: 22, tracking: -0.015, x: x + (cw - (t.right - t.left)) / 2 - t.left, y: y + 292 }).d}"/>`;
      body += `<rect x="${x + 110}" y="${y + 314}" width="140" height="40" rx="12" fill="${C.lime}"/>`;
    });
    save(`empty-states-${theme}.png`, svgDoc(W, H, body), W);
  }
}

// 6. Lock-ups on ivory, midnight, lime and a busy photograph (all four colour versions)
{
  const photo = uri(png(photoSvg(1600, 900), 1600));
  const inline = (rel, x, y, w) => {
    const text = readFileSync(join(DIST, rel), 'utf8');
    const ratio = Number(/height="([\d.]+)"/.exec(text)[1]) / Number(/width="([\d.]+)"/.exec(text)[1]);
    return `<svg x="${x}" y="${y}" width="${w}" height="${r2(w * ratio)}" viewBox="${/viewBox="([^"]+)"/.exec(text)[1]}">${text.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')}</svg>`;
  };
  const r2 = (v) => Math.round(v * 100) / 100;
  const cols = [['light-bg', C.ivory, null], ['dark-bg', C.midnight, null], ['mono-midnight', C.lime, null], ['mono-white', null, photo]];
  const cw = 470;
  const W = cols.length * cw;
  const H = 700;
  let body = '';
  cols.forEach(([slug, fill, img], i) => {
    const x = i * cw;
    body += img ? `<svg x="${x}" y="0" width="${cw}" height="${H}"><image href="${img}" x="-200" y="-40" width="1600" height="900"/></svg>` : `<rect x="${x}" y="0" width="${cw}" height="${H}" fill="${fill}"/>`;
    body += inline(`logo/svg/irl-around-horizontal-${slug}.svg`, x + 40, 50, 390);
    body += inline(`logo/svg/irl-around-stacked-${slug}.svg`, x + 135, 170, 200);
    body += inline(`logo/svg/irl-wordmark-${slug}.svg`, x + 40, 520, 120);
    body += inline(`logo/svg/irl-symbol-${slug}.svg`, x + 210, 500, 110);
    body += inline(`logo/svg/irl-symbol-small-${slug}.svg`, x + 350, 520, 48);
    body += inline(`logo/svg/irl-symbol-small-${slug}.svg`, x + 410, 536, 16);
    body += tag(slug, x + 40, 672, i === 0 || i === 2 ? C.midnight : '#fff', 15);
  });
  save('logo-lockups.png', svgDoc(W, H, body), W);
}

// 3. Symbol at 16/32/64/512 on ivory, midnight and a busy photograph (the final mark, same test as the explorations)
{
  const photo = uri(png(photoSvg(1600, 900), 1600));
  const cols = [['ivory', C.ivory, SCHEMES.light], ['midnight', C.midnight, SCHEMES.dark], ['photo', null, SCHEMES.dark]];
  let body = '';
  cols.forEach(([n, fill, sc], i) => {
    const x = 20 + i * 550;
    body += fill ? `<rect x="${x}" y="20" width="540" height="620" fill="${fill}"/>` : `<svg x="${x}" y="20" width="540" height="620"><image href="${photo}" x="-250" y="-60" width="1600" height="900"/></svg>`;
    body += symbolAt(x + 20, 36, 500, sc);
  });
  // the small sizes row is drawn separately so it is not covered by the big symbol
  const sheet = (inner, h) => svgDoc(1680, h, `<rect width="1680" height="${h}" fill="#888"/>` + inner);
  let small = '';
  cols.forEach(([n, fill, sc], i) => {
    const x = 20 + i * 550;
    small += fill ? `<rect x="${x}" y="0" width="540" height="130" fill="${fill}"/>` : `<svg x="${x}" y="0" width="540" height="130"><image href="${photo}" x="-250" y="-300" width="1600" height="900"/></svg>`;
    let sx = x + 24;
    for (const s of [64, 32, 16]) { small += symbolAt(sx, 40, s, sc); sx += s + 40; }
    small += tag('64 / 32 / 16 px', x + 300, 80, sc.ink, 14);
  });
  save('symbol-512-on-ivory-midnight-photo.png', sheet(body, 660), 1680);
  save('symbol-small-sizes.png', sheet(small, 130), 1680);
}
