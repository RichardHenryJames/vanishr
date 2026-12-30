// Composes the Play Store screenshots (1080x1920) and feature graphic (1024x500) from raw app captures and the art in
// store/play/art (AI-generated people; every app screen is a real capture).
//
//   node scripts/store-screenshots.cjs <captures-dir>
//
// Captures, taken at 1080x2160 with a clean status bar: hero.png, discover.png, going.png, night.png, plans.png.
// Output: store/play/phone/en/ and store/play/feature-graphic.jpg. Shot list in docs/irl/store/screenshots.md.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.join(__dirname, '..');
const { chromium } = require(path.join(repo, 'apps/web/node_modules/@playwright/test'));

const captures = process.argv[2];
if (!captures) {
  console.error('Usage: node scripts/store-screenshots.cjs <captures-dir>');
  process.exit(1);
}

const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const shot = (name) => dataUrl(path.join(captures, `${name}.png`), 'image/png');
const art = (name) => dataUrl(path.join(repo, 'store/play/art', `${name}.jpg`), 'image/jpeg');
const font = dataUrl(path.join(repo, 'brand/fonts/Manrope-Variable.ttf'), 'font/ttf');

const base = `@font-face{font-family:M;src:url(${font});font-weight:200 800}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1080px;height:1920px;overflow:hidden;position:relative;font-family:M,sans-serif;color:#fff}
h1{font-weight:800;font-size:86px;line-height:1.24;letter-spacing:-1.5px;text-align:center}
h1 mark{background:#B8F36B;color:#171A2C;border-radius:22px;padding:0 20px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
p{font-weight:600;font-size:36px;line-height:1.35;text-align:center;opacity:.95;margin-top:16px}
.head{position:absolute;left:60px;right:60px;top:70px;z-index:3}
.phone{position:absolute;width:780px;height:1560px;border-radius:96px;background:#0E1020;padding:18px;box-shadow:0 60px 120px rgba(8,8,30,.45),inset 0 0 0 3px #3a3d55;z-index:2}
.screen{width:100%;height:100%;border-radius:80px;overflow:hidden;position:relative;background:#F4F1EA}
.screen img{display:block;width:744px}
.cam{position:absolute;top:34px;left:50%;width:30px;height:30px;margin-left:-15px;border-radius:50%;background:#0E1020;z-index:4}`;

// A dotted route runs behind the phones across the set, so the images read as one trip when swiped. Pins sit in the margins.
const stops = [[-100, 1100], [1080 + 1010, 900], [2160 + 70, 1250], [3240 + 1012, 760], [4320 + 68, 1150], [5500, 900]];
const curve = stops.slice(1).reduce((d, [x, y], i) => {
  const [px, py] = stops[i];
  const mid = (px + x) / 2;
  return `${d} C ${mid} ${py}, ${mid} ${y}, ${x} ${y}`;
}, `M ${stops[0].join(' ')}`);
const pin = ([x, y]) => `<g transform="translate(${x} ${y})"><path d="M0 0c-20-30-36-48-36-70a36 36 0 1 1 72 0c0 22-16 40-36 70z" fill="#B8F36B"/><circle cy="-70" r="13" fill="#171A2C"/></g>`;
const route = (i) => `<svg width="1080" height="1920" viewBox="${i * 1080} 0 1080 1920" style="position:absolute;inset:0;z-index:1">
<path d="${curve}" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="7" stroke-dasharray="4 30" stroke-linecap="round"/>
${stops.slice(1, -1).map(pin).join('')}</svg>`;

const phone = (image, style, width = 744) =>
  `<div class="phone" style="${style}"><div class="cam"></div><div class="screen"><img style="width:${width}px" src="${image}" alt=""></div></div>`;
const framed = (i, gradient, glow, title, sub, image, style) => `<body style="background:${gradient}">
<div style="position:absolute;width:900px;height:900px;border-radius:50%;left:${i % 2 ? -380 : 560}px;top:980px;background:${glow};filter:blur(90px)"></div>
${route(i)}<div class="head"><h1>${title}</h1><p>${sub}</p></div>${phone(image, style)}</body>`;

const screenshots = () => ({
  '1-hero': `<body style="background:#171A2C"><img src="${art('hero-friends')}" style="position:absolute;width:1280px;left:-100px;top:0" alt="">
<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(23,26,44,.78) 0%,rgba(23,26,44,.30) 30%,rgba(23,26,44,0) 45%,rgba(23,26,44,.35) 100%)"></div>
<div class="head"><h1>Things to do<br><mark>near you</mark></h1><p>Places, events and people<br>to go with</p></div>
${phone(shot('hero'), 'left:230px;top:1390px;width:620px;height:1240px;border-radius:78px;padding:14px', 592)}</body>`,
  '2-discover': framed(1, 'linear-gradient(160deg,#4B2FD1 0%,#8C75FF 100%)', '#C7B8FF', 'Find places<br>to <mark>hang out</mark>', 'Parks, forts, museums and more', shot('discover'), 'left:150px;top:440px'),
  '3-going': framed(2, 'linear-gradient(160deg,#D9366B 0%,#FF8A4C 100%)', '#FFD36B', 'Weekend plans,<br><mark>sorted</mark>', 'Pick a spot and tap I&#8217;m going', shot('going'), 'left:150px;top:470px;transform:rotate(-4deg)'),
  '4-night': framed(3, 'linear-gradient(160deg,#0E1446 0%,#3B2E8F 100%)', '#6D5BFF', 'Go out<br><mark>together</mark>', 'Share it so friends can join you', shot('night'), 'left:150px;top:470px;transform:rotate(4deg)'),
  '5-plans': framed(4, 'linear-gradient(160deg,#07786C 0%,#2BB673 100%)', '#B8F36B', 'Plan with<br><mark>your squad</mark>', 'Vote on where to go, join communities', shot('plans'), 'left:150px;top:440px'),
});

const featureGraphic = () => `<body style="width:1024px;height:500px;background:#171A2C"><img src="${art('banner-friends')}" style="position:absolute;width:1024px;top:-120px" alt="">
<div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(23,26,44,.82) 0%,rgba(23,26,44,.55) 38%,rgba(23,26,44,0) 62%)"></div>
<div style="position:absolute;left:64px;top:118px;width:520px"><p style="text-align:left;font-size:26px;font-weight:800;letter-spacing:1px;margin:0 0 14px;color:#B8F36B">IRL Around</p>
<h1 style="text-align:left;font-size:44px;line-height:1.36;letter-spacing:-0.5px">Things to do near you.<br><mark style="border-radius:14px;padding:0 12px">People to go with.</mark></h1></div></body>`;

(async () => {
  const out = path.join(repo, 'store/play/phone/en');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    const render = async (body, file) => {
      await tab.setContent(`<!doctype html><meta charset="utf-8"><style>${base}</style>${body}`, { waitUntil: 'load' });
      await tab.evaluate(() => document.fonts.ready);
      await tab.screenshot({ path: file, type: 'jpeg', quality: 93 });
      console.log(path.relative(repo, file));
    };
    for (const [name, body] of Object.entries(screenshots())) await render(body, path.join(out, `${name}.jpg`));
    await tab.setViewportSize({ width: 1024, height: 500 });
    await render(featureGraphic(), path.join(repo, 'store/play/feature-graphic.jpg'));
  } finally {
    await browser.close();
  }
})();
