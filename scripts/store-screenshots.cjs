// Composes Play Store screenshots (1080x1920, English and Hindi) from raw emulator captures: a headline over the real screen.
//
//   node scripts/store-screenshots.cjs <captures-dir> [--hindi-font <NotoSansDevanagari.woff2>]
//
// Captures are named <lang><n>-*.png (e.g. en1-home.png, hi4-plan.png), taken at 1080x2160; the status and gesture bars are
// cropped off. Output: store/play/phone/<lang>/. See docs/irl/store/screenshots.md for the shot list.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.join(__dirname, '..');
const { chromium } = require(path.join(repo, 'apps/web/node_modules/@playwright/test'));

const HEADLINES = {
  1: { en: 'Your city, this weekend', hi: 'आपका शहर, इस वीकेंड' },
  2: { en: "See who's going", hi: 'देखें कौन जा रहा है' },
  3: { en: 'Everything around you', hi: 'आसपास सब कुछ' },
  4: { en: 'Vote. Lock it in.', hi: 'वोट करें, पक्का करें' },
  5: { en: 'Find what you fancy', hi: 'जो मन करे, ढूँढें' },
  6: { en: 'Find your people', hi: 'अपने जैसे लोग ढूँढें' },
  7: { en: 'You decide who sees you', hi: 'कौन देखे, आप तय करें' },
};
const NAMES = { 1: 'home', 2: 'going', 3: 'map', 4: 'plan', 5: 'explore', 6: 'community', 7: 'privacy' };

const args = process.argv.slice(2);
const source = args[0];
if (!source) {
  console.error('Usage: node scripts/store-screenshots.cjs <captures-dir> [--hindi-font <file>]');
  process.exit(1);
}
const hindiFontAt = args.indexOf('--hindi-font');
const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const manrope = dataUrl(path.join(repo, 'brand/fonts/Manrope-Variable.ttf'), 'font/ttf');
const hindi = hindiFontAt > 0 ? dataUrl(args[hindiFontAt + 1], 'font/woff2') : null;

const page = (shot, headline, lang) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
@font-face { font-family: Manrope; src: url(${manrope}); font-weight: 200 800; }
${hindi ? `@font-face { font-family: Devanagari; src: url(${hindi}); font-weight: 800; }` : ''}
html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: #171A2C; }
h1 { margin: 0; height: 320px; display: flex; align-items: center; justify-content: center; text-align: center; padding: 0 56px;
     color: #F4F1EA; font: 800 76px/1.2 Manrope, Devanagari, 'Nirmala UI', sans-serif; letter-spacing: -0.5px; }
h1 span { border-bottom: 10px solid #B8F36B; padding-bottom: 10px; }
/* The capture is 1080x2160; 132px of status bar and 48px of gesture bar are cut, then it is scaled to 860px wide. */
.screen { width: 860px; margin: 0 auto; height: 1577px; overflow: hidden; border-radius: 44px; box-shadow: 0 0 0 12px #2A2E45; }
.screen img { display: block; width: 860px; margin-top: -105px; }
</style></head><body><h1><span>${headline}</span></h1><div class="screen"><img src="${shot}" alt=""></div></body></html>`;

(async () => {
  const shots = fs.readdirSync(source).map((f) => ({ file: f, match: /^(en|hi)([1-7])-.*\.png$/.exec(f) })).filter((s) => s.match);
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    for (const { file, match } of shots) {
      const [, lang, n] = match;
      await tab.setContent(page(dataUrl(path.join(source, file), 'image/png'), HEADLINES[n][lang], lang), { waitUntil: 'load' });
      await tab.evaluate(() => document.fonts.ready);
      const out = path.join(repo, 'store/play/phone', lang, `${n}-${NAMES[n]}.jpg`);
      await tab.screenshot({ path: out, type: 'jpeg', quality: 92 });
      console.log(path.relative(repo, out));
    }
  } finally {
    await browser.close();
  }
})();
