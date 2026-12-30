import { emit } from '../lib/emit.mjs';
import { png, pngOpaque } from '../lib/render.mjs';
import { C, ICON_COLOURS, TAGLINE, SCHEMES, svgDoc, symbolCentred, horizontalLockup, stackedLockup } from '../lib/brand.mjs';
import { headline, orbitEchoes, textLines } from '../lib/art.mjs';
import { iconField, midnightField, ringForRadius } from './icons.mjs';

const LINES = ['Find your people.', 'Discover your city.', 'Make real plans.'];

export const PALETTE = {
  light: { scheme: 'light', bg: `<rect width="@W@" height="@H@" fill="${C.ivory}"/>`, ink: C.midnight, symbol: SCHEMES.light, lockup: SCHEMES.light, echo: C.midnight, sub: '#6A6C79', text: { ink: C.midnight, marker: C.lime, onMarker: C.midnight, onDark: C.lime } },
  dark: { scheme: 'dark', bg: null, ink: C.ivory, symbol: SCHEMES.dark, lockup: SCHEMES.dark, echo: C.ivory, sub: '#A9ABBA', text: { ink: C.ivory, marker: C.lime, onMarker: C.midnight, onDark: C.lime } },
};

const field = (p, w, h) => (p.bg ? p.bg.replace('@W@', w).replace('@H@', h) : midnightField('bg', w, h));

function lockupAt(p, x, y, H) {
  const l = horizontalLockup(H, p.lockup);
  return { body: `<g transform="translate(${x} ${y})">${l.body}</g>`, width: l.width };
}

/** The editorial hero: lockup top left, tagline bottom left, the symbol large and cropped by the right edge with faint orbit echoes. */
function hero({ w, h, scheme, ring, ringX, ringY, lockupH, lockupX, lockupY, size, textX, textBottom, title = 'IRL Around: ' + TAGLINE }) {
  const p = PALETTE[scheme];
  let body = field(p, w, h);
  body += orbitEchoes(ringX, ringY, ring, p.echo);
  body += symbolCentred(ringX, ringY, ring, p.symbol);
  body += lockupAt(p, lockupX, lockupY, lockupH).body;
  body += headline(LINES, { x: textX, y: textBottom, size, scheme, colours: p.text });
  return svgDoc(w, h, body, { title });
}

function band({ w, h, scheme, ring, ringX, ringY, lockupH, lockupX, lockupY, tagline, tagSize, tagY, tagX }) {
  const p = PALETTE[scheme];
  let body = field(p, w, h);
  body += orbitEchoes(ringX, ringY, ring, p.echo);
  body += symbolCentred(ringX, ringY, ring, p.symbol);
  body += lockupAt(p, lockupX, lockupY, lockupH).body;
  body += textLines(tagline, { x: tagX, y: tagY, size: tagSize, weight: 700, lineHeight: 1.3, tracking: -0.015, fill: p.ink }).body;
  return svgDoc(w, h, body, { title: 'IRL Around: ' + TAGLINE });
}

function avatar(size, ringRadius) {
  return svgDoc(size, size, iconField('f', size, size) + symbolCentred(size / 2, size / 2, ringForRadius(ringRadius * size), ICON_COLOURS), { title: 'IRL Around' });
}

function story(scheme) {
  const p = PALETTE[scheme];
  const w = 1080;
  const h = 1920;
  const H = 400;
  const top = 560; // symbol top; the whole block sits inside the 250 px top and 340 px bottom story UI zones
  const st = stackedLockup(H, p.lockup);
  let body = field(p, w, h);
  body += orbitEchoes(w / 2, top + H / 2, H, p.echo, { opacity: 0.1, strokeWidth: 3, scales: [1.7, 2.4, 3.2, 4.1, 5.1] });
  body += `<g transform="translate(${(w - st.width) / 2} ${top})">${st.body}</g>`;
  body += textLines(LINES, { x: w / 2, y: top + st.height + 120, size: 44, weight: 700, lineHeight: 1.35, tracking: -0.015, fill: p.sub, anchor: 'middle' }).body;
  return svgDoc(w, h, body, { title: 'IRL Around story template' });
}

export function buildSocial() {
  for (const scheme of ['light', 'dark']) {
    const slug = scheme === 'light' ? 'ivory' : 'midnight';
    emit(`social/og-default-${slug}-1200x630.png`, pngOpaque(hero({ w: 1200, h: 630, scheme, ring: 520, ringX: 905, ringY: 335, lockupH: 46, lockupX: 72, lockupY: 64, size: 62, textX: 72, textBottom: 548 }), 1200), `Open Graph / link preview default 1200 x 630 (${slug} background, tagline). Use as og:image and twitter:image when a page has no event cover.`);
    emit(`social/instagram-story-template-${slug}-1080x1920.png`, pngOpaque(story(scheme), 1080), `Instagram story template 1080 x 1920 (${slug}): lock-up and tagline only inside the safe area, add your own sticker or text on top. No event content.`);
  }
  emit('social/og-default-ivory.svg', hero({ w: 1200, h: 630, scheme: 'light', ring: 520, ringX: 905, ringY: 335, lockupH: 46, lockupX: 72, lockupY: 64, size: 62, textX: 72, textBottom: 548 }), 'Vector master of the ivory Open Graph image.');

  emit('social/play-feature-graphic-1024x500.png', pngOpaque(hero({ w: 1024, h: 500, scheme: 'dark', ring: 440, ringX: 775, ringY: 262, lockupH: 40, lockupX: 56, lockupY: 52, size: 50, textX: 56, textBottom: 432 }), 1024), 'Google Play feature graphic 1024 x 500 (midnight, ring and tagline; nothing important near the edges).');
  emit('social/x-header-1500x500.png', pngOpaque(band({ w: 1500, h: 500, scheme: 'dark', ring: 440, ringX: 1235, ringY: 252, lockupH: 60, lockupX: 540, lockupY: 112, tagline: ['Find your people.', 'Discover your city.', 'Make real plans.'], tagSize: 38, tagX: 540, tagY: 250 }), 1500), 'X (Twitter) header 1500 x 500. Content sits right of centre so the profile photo does not cover it.');
  emit('social/linkedin-banner-1584x396.png', pngOpaque(band({ w: 1584, h: 396, scheme: 'light', ring: 340, ringX: 1360, ringY: 198, lockupH: 52, lockupX: 440, lockupY: 100, tagline: ['Find your people. Discover your city.', 'Make real plans.'], tagSize: 30, tagX: 440, tagY: 232 }), 1584), 'LinkedIn company banner 1584 x 396 (ivory). Content sits right of the logo overlap area.');

  emit('social/avatar-400.png', pngOpaque(avatar(400, 0.375), 400), 'Profile picture 400 x 400 for circular crops (X, Facebook, YouTube, Google, GitHub): symbol inside the central circle.');
  emit('social/instagram-avatar-320.png', pngOpaque(avatar(320, 0.375), 320), 'Instagram profile picture 320 x 320 (circular crop), symbol inside the central circle.');
  emit('social/linkedin-avatar-400.png', pngOpaque(svgDoc(400, 400, iconField('f', 400, 400) + symbolCentred(200, 200, 400 * 0.7, ICON_COLOURS), { title: 'IRL Around' }), 400), 'LinkedIn company logo 400 x 400 (square / lightly rounded crop): symbol fills 70 percent.');
}
