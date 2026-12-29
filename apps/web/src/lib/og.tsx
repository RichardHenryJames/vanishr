import 'server-only';
import { dark } from '@irl/shared/tokens';
import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cache } from 'react';
import { serverEnv } from '@/lib/env';

export const OG_SIZE = { width: 1200, height: 630 };
const MAX_IMAGE_BYTES = 4_000_000;

const fontFile = (name: string) => readFile(path.join(process.cwd(), 'src', 'fonts', 'og', name));

const assets = cache(async () => {
  const [regular, bold, devanagari, logo] = await Promise.all([
    fontFile('manrope-600.woff'),
    fontFile('manrope-800.woff'),
    fontFile('noto-devanagari-700.woff'),
    readFile(path.join(process.cwd(), 'public', 'brand', 'logo', 'irl-around-horizontal-dark-bg.svg')),
  ]);
  return {
    fonts: [
      { name: 'Manrope', data: regular, weight: 600 as const, style: 'normal' as const },
      { name: 'Manrope', data: bold, weight: 800 as const, style: 'normal' as const },
      { name: 'Noto Sans Devanagari', data: devanagari, weight: 700 as const, style: 'normal' as const },
    ],
    logo: `data:image/svg+xml;base64,${logo.toString('base64')}`,
  };
});

/**
 * A cover photo as a data URI, or null. The renderer reads only JPEG and PNG, and a slow or broken image must never break
 * the card, so every failure falls back to the artwork. Plain http is accepted only from our own API (local development).
 */
export async function inlineImage(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const { apiUrl, apiInternalUrl } = serverEnv();
    const own = [apiUrl, apiInternalUrl].some((base) => url.startsWith(`${base}/`));
    if (!own && new URL(url).protocol !== 'https:') return null;
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const type = response.headers.get('content-type')?.split(';')[0]?.trim();
    if (!response.ok || (type !== 'image/jpeg' && type !== 'image/png')) return null;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > MAX_IMAGE_BYTES) return null;
    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  } catch {
    return null;
  }
}

export interface OgCard {
  kicker: string;
  title: string;
  lines: string[];
  badge?: string | null;
  image?: string | null;
  /** Category colour used by the artwork when there is no photo. */
  color?: string | null;
  attribution?: string | null;
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export async function renderOg({ kicker, title, lines, badge, image, color, attribution }: OgCard): Promise<ImageResponse> {
  const { fonts, logo } = await assets();
  const tint = color && /^#[0-9a-f]{6}$/i.test(color) ? color : dark.violet;
  const heading = clip(title, 90);

  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: '100%', height: '100%', position: 'relative', background: dark.background, color: dark.text, fontFamily: 'Manrope, Noto Sans Devanagari' }}>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
          <img src={image} width={OG_SIZE.width} height={OG_SIZE.height} style={{ position: 'absolute', top: 0, left: 0, objectFit: 'cover' }} />
        ) : (
          <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}>
            <div style={{ position: 'absolute', top: -220, right: -140, width: 680, height: 680, borderRadius: 340, background: tint, opacity: 0.55 }} />
            <div style={{ position: 'absolute', top: 70, right: 110, width: 190, height: 190, borderRadius: 95, border: `30px solid ${dark.accent}` }} />
            <div style={{ position: 'absolute', bottom: -190, right: 250, width: 360, height: 360, borderRadius: 180, background: tint, opacity: 0.25 }} />
          </div>
        )}
        {image ? (
          <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', backgroundImage: 'linear-gradient(180deg, rgba(23,26,44,0.55) 0%, rgba(23,26,44,0.35) 30%, rgba(23,26,44,0.95) 100%)' }} />
        ) : null}
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: 64, position: 'relative' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
            <img src={logo} width={237} height={56} />
            {badge ? <div style={{ display: 'flex', padding: '10px 22px', borderRadius: 999, background: dark.text, color: dark.background, fontSize: 24, fontWeight: 800 }}>{badge}</div> : null}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 940 }}>
            <div style={{ display: 'flex', alignSelf: 'flex-start', padding: '8px 20px', borderRadius: 999, background: dark.accent, color: dark.textOnAccent, fontSize: 26, fontWeight: 800 }}>{clip(kicker, 40)}</div>
            <div style={{ display: 'flex', marginTop: 20, fontSize: heading.length > 40 ? 60 : 76, fontWeight: 800, lineHeight: 1.15 }}>{heading}</div>
            {lines.map((line) => (
              <div key={line} style={{ display: 'flex', marginTop: 12, fontSize: 30, fontWeight: 600, opacity: 0.88 }}>
                {clip(line, 70)}
              </div>
            ))}
            {attribution ? <div style={{ display: 'flex', marginTop: 16, fontSize: 18, fontWeight: 600, opacity: 0.6 }}>{clip(attribution, 90)}</div> : null}
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts,
      // The default is immutable for a year; titles, dates and cancellations change.
      headers: { 'Cache-Control': 'public, max-age=3600' },
    },
  );
}
