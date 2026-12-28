import localFont from 'next/font/local';

/** Manrope variable (Latin). Latin Extended is a separate @font-face with a unicode-range in globals.css, so it downloads only when needed. */
export const manrope = localFont({
  src: [{ path: '../fonts/manrope-latin-wght.woff2', weight: '200 800', style: 'normal' }],
  variable: '--font-manrope',
  display: 'swap',
  fallback: ['system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
  adjustFontFallback: 'Arial',
});

/** Hindi companion: Manrope has no Devanagari. Not preloaded, so English pages never download it. */
export const devanagari = localFont({
  src: [{ path: '../fonts/noto-sans-devanagari-wght.woff2', weight: '100 900', style: 'normal' }],
  variable: '--font-devanagari',
  display: 'swap',
  preload: false,
  fallback: ['Nirmala UI', 'Mangal', 'sans-serif'],
});
