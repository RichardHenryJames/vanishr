import type { Lang } from '@irl/shared';

export const LOCALES = ['en', 'hi'] as const satisfies readonly Lang[];
export const DEFAULT_LOCALE: Lang = 'en';

/** Each language written in itself, used by the language switcher. */
export const LOCALE_NAMES: Record<Lang, string> = { en: 'English', hi: 'हिन्दी' };

export function isLocale(value: unknown): value is Lang {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Cookie first, then the browser's Accept-Language (so crawlers and first visits get the right language), then English. */
export function resolveLocale(cookieValue: string | null | undefined, acceptLanguage: string | null | undefined): Lang {
  if (isLocale(cookieValue)) return cookieValue;
  if (acceptLanguage) {
    const ranked = acceptLanguage
      .split(',')
      .map((part) => {
        const [tag = '', ...params] = part.trim().split(';');
        const q = params.find((p) => p.trim().startsWith('q='));
        return { base: tag.trim().toLowerCase().split('-')[0] ?? '', q: q ? Number.parseFloat(q.split('=')[1] ?? '1') : 1 };
      })
      .filter((entry) => entry.base && Number.isFinite(entry.q) && entry.q > 0)
      .sort((a, b) => b.q - a.q);
    for (const entry of ranked) if (isLocale(entry.base)) return entry.base;
  }
  return DEFAULT_LOCALE;
}

export const BCP47: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN' };
