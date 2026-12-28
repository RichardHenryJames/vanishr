import type { Lang } from '@irl/shared';
import { fontFamily } from '@irl/shared';

export type Weight = 400 | 500 | 600 | 700 | 800;

/** Manrope for English, Noto Sans Devanagari for Hindi (Manrope has no Devanagari). Both are embedded in the build. */
export function fontFor(lang: Lang, weight: Weight): string {
  return lang === 'hi' ? fontFamily.mobileHindi[weight] : fontFamily.mobile[weight];
}

/** Devanagari needs about 1.5x line height so matras above and below the line do not clip. */
export function lineHeightFor(lang: Lang, size: number, line: number): number {
  return lang === 'hi' ? Math.max(line, Math.round(size * 1.5)) : line;
}
