// Rasterise SVG strings with resvg. System fonts are disabled on purpose: any <text> would fail the "no font dependency" rule visibly.
import { createRequire } from 'node:module';
import { encodePng, toRgb } from './png.mjs';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');

/** @returns {{ width: number, height: number, channels: 4, data: Buffer }} straight-alpha RGBA */
export function rasterize(svg, width) {
  const resvg = new Resvg(svg, {
    fitTo: width ? { mode: 'width', value: width } : { mode: 'original' },
    font: { loadSystemFonts: false },
    shapeRendering: 2,
    textRendering: 2,
    imageRendering: 0,
  });
  const img = resvg.render();
  const data = Buffer.from(img.pixels);
  // resvg hands back premultiplied RGBA; PNG wants straight alpha, otherwise every anti-aliased edge gets a dark fringe.
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a > 0 && a < 255) {
      data[i] = Math.min(255, Math.round((data[i] * 255) / a));
      data[i + 1] = Math.min(255, Math.round((data[i + 1] * 255) / a));
      data[i + 2] = Math.min(255, Math.round((data[i + 2] * 255) / a));
    }
  }
  return { width: img.width, height: img.height, channels: 4, data };
}

export const png = (svg, width) => encodePng(rasterize(svg, width));

/** PNG without any alpha channel (colour type 2): required for App Store icons. */
export const pngOpaque = (svg, width) => {
  const px = rasterize(svg, width);
  for (let i = 3; i < px.data.length; i += 4) {
    if (px.data[i] !== 255) throw new Error('opaque render has transparent pixels');
  }
  return encodePng(toRgb(px));
};
