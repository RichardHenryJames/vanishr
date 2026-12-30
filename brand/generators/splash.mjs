import { emit } from '../lib/emit.mjs';
import { png, pngOpaque } from '../lib/render.mjs';
import { C, SCHEMES, svgDoc, symbolCentred } from '../lib/brand.mjs';
import { ringForRadius } from './icons.mjs';

// Expo splash: a transparent square image drawn centred on a flat colour. The symbol stays inside the central 2/3 circle (Android 12 splash mask).
const SIZE = 1024;
const RING = ringForRadius(SIZE * 0.28);
const IVORY_SPLASH = SCHEMES.light; // midnight pin
const MIDNIGHT_SPLASH = SCHEMES.dark; // lime pin

const splashIcon = (colours) => svgDoc(SIZE, SIZE, symbolCentred(SIZE / 2, SIZE / 2, RING, colours), { title: 'IRL Around' });

function preview(bg, colours) {
  const w = 1284;
  const h = 2778;
  const icon = 560; // imageWidth 560 px at 3x is about 187 dp
  const k = icon / SIZE;
  const body = `<rect width="${w}" height="${h}" fill="${bg}"/><g transform="translate(${(w - icon) / 2} ${(h - icon) / 2}) scale(${k})">${symbolCentred(SIZE / 2, SIZE / 2, RING, colours)}</g>`;
  return svgDoc(w, h, body, { title: 'IRL Around splash preview' });
}

export function buildSplash() {
  emit('splash/splash-icon-on-midnight.png', png(splashIcon(MIDNIGHT_SPLASH), SIZE), 'Expo splash `image` for the midnight splash (backgroundColor #171A2C): transparent 1024 x 1024, lime pin.');
  emit('splash/splash-icon-on-ivory.png', png(splashIcon(IVORY_SPLASH), SIZE), 'Expo splash `image` for the ivory (light) splash (backgroundColor #F4F1EA): transparent 1024 x 1024, midnight pin.');
  emit('splash/splash-preview-midnight-1284x2778.png', pngOpaque(preview(C.midnight, MIDNIGHT_SPLASH), 1284), 'Full-screen preview of the midnight splash (iPhone 14 Pro Max size) for design review; not an app asset.');
  emit('splash/splash-preview-ivory-1284x2778.png', pngOpaque(preview(C.ivory, IVORY_SPLASH), 1284), 'Full-screen preview of the ivory splash for design review; not an app asset.');
}
