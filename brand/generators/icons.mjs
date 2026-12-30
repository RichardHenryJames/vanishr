import { emit } from '../lib/emit.mjs';
import { png, pngOpaque } from '../lib/render.mjs';
import { encodeIco } from '../lib/png.mjs';
import { C, ICON_COLOURS, SYMBOL_RADIUS, svgDoc, symbolCentred, r } from '../lib/brand.mjs';

const ONDARK = { ink: C.rose, spark: '#FFFFFF' };
const MONO_WHITE = { ink: '#FFFFFF', spark: 'none' };
const MONO_INK = { ink: C.midnight, spark: 'none' };

/** Midnight field with a very soft lift towards the upper left (darkSurface to midnight). Opaque. */
export const midnightField = (id, w, h, rx = 0) =>
  `<defs><radialGradient id="${id}" cx="0.28" cy="0.18" r="1"><stop offset="0" stop-color="${C.darkSurface}"/><stop offset="0.75" stop-color="${C.midnight}"/></radialGradient></defs>` +
  `<rect width="${w}" height="${h}"${rx ? ` rx="${r(rx)}"` : ''} fill="url(#${id})"/>`;

/** The app icon field: coral at the top left to rose at the bottom right. Opaque. */
export const iconField = (id, w, h, rx = 0) =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.coral}"/><stop offset="1" stop-color="${C.rose}"/></linearGradient></defs>` +
  `<rect width="${w}" height="${h}"${rx ? ` rx="${r(rx)}"` : ''} fill="url(#${id})"/>`;

/** Symbol height that keeps the whole symbol inside a circle of the given radius. */
export const ringForRadius = (radius) => (radius / SYMBOL_RADIUS) * 99;

export function appIconSvg(size, ringRatio = 0.74) {
  return svgDoc(size, size, iconField('f', size, size) + symbolCentred(size / 2, size / 2, size * ringRatio, ICON_COLOURS), { title: 'IRL Around' });
}

export function tileSvg(size, ringRatio = 0.76, radiusRatio = 0.22, colours = ICON_COLOURS) {
  return svgDoc(size, size, iconField('f', size, size, size * radiusRatio) + symbolCentred(size / 2, size / 2, size * ringRatio, colours), { title: 'IRL Around' });
}

// Adaptive icon: 108 dp canvas, system mask shows between 66 dp (circle) and 72 dp (square) in the middle. A 28 dp radius
// keeps the pin inside the 66 dp circle at the same visual size as the store icon.
const ADAPTIVE = 108;
const ADAPTIVE_RING = ringForRadius(28);
export const adaptiveForegroundSvg = () => svgDoc(ADAPTIVE, ADAPTIVE, symbolCentred(54, 54, ADAPTIVE_RING, ICON_COLOURS), { title: 'IRL Around adaptive icon foreground' });
export const adaptiveMonochromeSvg = () => svgDoc(ADAPTIVE, ADAPTIVE, symbolCentred(54, 54, ADAPTIVE_RING, MONO_INK), { title: 'IRL Around adaptive icon monochrome layer' });
export const adaptiveBackgroundSvg = () => svgDoc(ADAPTIVE, ADAPTIVE, iconField('f', ADAPTIVE, ADAPTIVE), { title: 'IRL Around adaptive icon background' });

export function buildIcons() {
  // iOS and Play
  emit('app/ios-app-icon-1024.png', pngOpaque(appIconSvg(1024), 1024), 'iOS App Store / Expo `icon`: opaque RGB (no alpha), full bleed, no pre-rounded corners (iOS rounds it).');
  emit('app/play-store-icon-512.png', pngOpaque(appIconSvg(512), 512), 'Google Play listing icon 512 x 512, opaque, full bleed (Play applies the corner mask).');
  emit('app/app-icon.svg', appIconSvg(1024), 'Vector master of the app icon (full bleed coral to rose), for re-exports at other sizes.');

  // Android adaptive icon (432 = 108 dp at xxxhdpi)
  emit('android/adaptive-foreground-432.png', png(adaptiveForegroundSvg(), 432), 'Android adaptive icon foreground, 432 x 432 on the 108 dp grid, symbol inside the 66 dp safe circle, transparent.');
  emit('android/adaptive-background-432.png', pngOpaque(adaptiveBackgroundSvg(), 432), 'Android adaptive icon background layer 432 x 432, opaque coral to rose field.');
  emit('android/adaptive-monochrome-432.png', png(adaptiveMonochromeSvg(), 432), 'Android 13+ themed icon layer 432 x 432: single colour on transparent (the system tints it from the alpha channel).');
  emit('android/adaptive-foreground.svg', adaptiveForegroundSvg(), 'Vector source of the adaptive foreground (108 x 108 dp viewBox).');
  emit('android/adaptive-monochrome.svg', adaptiveMonochromeSvg(), 'Vector source of the monochrome layer (108 x 108 dp viewBox).');
  emit('android/adaptive-background.svg', adaptiveBackgroundSvg(), 'Vector source of the adaptive background (108 x 108 dp viewBox).');
  emit('android/notification-icon-96.png', png(svgDoc(96, 96, symbolCentred(48, 48, 84, { ...MONO_WHITE, small: true }), { title: 'IRL Around' }), 96), 'Android small notification icon 96 x 96: white on transparent (alpha only, the system colours it). Uses the small optical cut.');

  // Expo asset set: same layers at 1024 so nothing is up-scaled
  emit('expo/icon.png', pngOpaque(appIconSvg(1024), 1024), 'Expo `icon` (1024, opaque). Identical to app/ios-app-icon-1024.png.');
  emit('expo/adaptive-icon-foreground.png', png(svgDoc(1024, 1024, symbolCentred(512, 512, ADAPTIVE_RING * (1024 / ADAPTIVE), ICON_COLOURS), { title: 'IRL Around' }), 1024), 'Expo `android.adaptiveIcon.foregroundImage` (1024 x 1024, same 108 dp grid, transparent).');
  emit('expo/adaptive-icon-background.png', pngOpaque(svgDoc(1024, 1024, iconField('f', 1024, 1024)), 1024), 'Expo `android.adaptiveIcon.backgroundImage` (1024 x 1024). Or use backgroundColor #FF8A4C.');
  emit('expo/adaptive-icon-monochrome.png', png(svgDoc(1024, 1024, symbolCentred(512, 512, ADAPTIVE_RING * (1024 / ADAPTIVE), MONO_INK), { title: 'IRL Around' }), 1024), 'Expo `android.adaptiveIcon.monochromeImage` (1024 x 1024, single colour on transparent).');
  emit('expo/notification-icon.png', png(svgDoc(96, 96, symbolCentred(48, 48, 84, { ...MONO_WHITE, small: true }), { title: 'IRL Around' }), 96), 'Expo `expo-notifications` plugin `icon`: 96 x 96 white on transparent (small optical cut).');

  // Web
  const tile = (s) => tileSvg(s);
  const small = (s) => tileSvg(s, 0.8, 0.22, { ...ICON_COLOURS, small: true }); // optical cut for 16 to 48 px
  emit('web/favicon.svg', small(64), 'Favicon (SVG): rounded coral to rose tile with the small optical cut of the symbol; reads on light and dark browser chrome.');
  const f16 = png(small(16), 16);
  const f32 = png(small(32), 32);
  const f48 = png(small(48), 48);
  emit('web/favicon-16.png', f16, 'Favicon 16 x 16.');
  emit('web/favicon-32.png', f32, 'Favicon 32 x 32.');
  emit('web/favicon-48.png', f48, 'Favicon 48 x 48.');
  emit('web/favicon.ico', encodeIco([{ size: 16, png: f16 }, { size: 32, png: f32 }, { size: 48, png: f48 }]), 'favicon.ico with 16, 32 and 48 px images (PNG-compressed).');
  emit('web/apple-touch-icon-180.png', pngOpaque(appIconSvg(180), 180), 'apple-touch-icon 180 x 180, opaque full bleed (iOS rounds it).');
  emit('web/icon-192.png', png(tile(192), 192), 'PWA / Android Chrome icon 192 x 192 (purpose "any", rounded tile).');
  emit('web/icon-512.png', png(tile(512), 512), 'PWA icon 512 x 512 (purpose "any", rounded tile).');
  const maskable = svgDoc(512, 512, iconField('f', 512, 512) + symbolCentred(256, 256, ringForRadius(0.36 * 512), ICON_COLOURS), { title: 'IRL Around' });
  emit('web/icon-maskable-512.png', pngOpaque(maskable, 512), 'PWA maskable icon 512 x 512 (purpose "maskable"): full bleed, symbol inside the 80 percent safe circle.');
}

export { MONO_INK, MONO_WHITE, ONDARK };
