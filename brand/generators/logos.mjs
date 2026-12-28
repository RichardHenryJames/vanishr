import { emit } from '../lib/emit.mjs';
import { png } from '../lib/render.mjs';
import { SCHEMES, svgDoc, symbolAt, horizontalLockup, stackedLockup, compactWordmark, symbolInnerMarkup } from '../lib/brand.mjs';

const SCHEME_LABEL = {
  light: ['light-bg', 'on ivory, white and other light backgrounds (midnight ring, lime spark)'],
  dark: ['dark-bg', 'on midnight and other dark backgrounds (ivory ring, lime spark)'],
  'mono-midnight': ['mono-midnight', 'one colour (midnight), for print, stamps, emboss and single colour placements'],
  'mono-white': ['mono-white', 'one colour (white), for photography, video and single colour placements'],
};

export function buildLogos() {
  for (const [scheme, colours] of Object.entries(SCHEMES)) {
    const [slug, where] = SCHEME_LABEL[scheme];

    const h = horizontalLockup(200, colours);
    const hSvg = svgDoc(h.width, h.height, h.body, { title: 'IRL Around' });
    emit(`logo/svg/irl-around-horizontal-${slug}.svg`, hSvg, `Primary horizontal logo, ${where}. Tight artwork bounds, add clear space in layout.`);
    emit(`logo/png/irl-around-horizontal-${slug}.png`, png(hSvg, 1600), `Primary horizontal logo, transparent PNG, ${where}.`);

    const s = stackedLockup(200, colours);
    const sSvg = svgDoc(s.width, s.height, s.body, { title: 'IRL Around' });
    emit(`logo/svg/irl-around-stacked-${slug}.svg`, sSvg, `Stacked logo (symbol above name), ${where}.`);
    emit(`logo/png/irl-around-stacked-${slug}.png`, png(sSvg, 1200), `Stacked logo, transparent PNG, ${where}.`);

    const c = compactWordmark(200, colours);
    const cSvg = svgDoc(c.width, c.height, c.body, { title: 'IRL' });
    emit(`logo/svg/irl-wordmark-${slug}.svg`, cSvg, `Compact "IRL" wordmark for tight horizontal spaces (headers under 120 px wide), ${where}.`);
    emit(`logo/png/irl-wordmark-${slug}.png`, png(cSvg, 800), `Compact "IRL" wordmark, transparent PNG, ${where}.`);

    const symbol = svgDoc(480, 480, symbolAt(0, 0, 480, colours), { title: 'IRL Around symbol' });
    emit(`logo/svg/irl-symbol-${slug}.svg`, symbol, `Symbol alone (the Orbit), ${where}. Square, tight artwork bounds.`);
    emit(`logo/png/irl-symbol-${slug}.png`, png(symbol, 1024), `Symbol alone, transparent PNG 1024, ${where}.`);

    const tightSmall = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="10 10 100 100" role="img" aria-label="IRL Around symbol">${symbolInnerMarkup({ ...colours, small: true })}</svg>\n`;
    emit(`logo/svg/irl-symbol-small-${slug}.svg`, tightSmall, `Symbol, small optical cut (heavier ring, bigger spark) for sizes of 16 to 48 px, ${where}.`);
    emit(`logo/png/irl-symbol-small-${slug}.png`, png(tightSmall, 256), `Symbol, small optical cut, transparent PNG 256, ${where}.`);
  }

  // Animation layers: three separate 120 x 120 SVGs so the splash and loaders can draw the ring, pop the centre and fly the spark.
  for (const scheme of ['light', 'dark']) {
    const [slug, where] = SCHEME_LABEL[scheme];
    const parts = [...symbolInnerMarkup(SCHEMES[scheme]).matchAll(/<(?:path|circle)[^>]*\/>/g)].map((m) => m[0]);
    ['ring', 'you', 'spark'].forEach((name, i) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120" role="img" aria-label="IRL Around symbol: ${name}">${parts[i]}</svg>\n`;
      emit(`logo/layers/irl-symbol-${name}-${slug}.svg`, svg, `Symbol layer "${name}" on the shared 120 grid, for animation (splash, loaders), ${where}.`);
    });
  }
}
