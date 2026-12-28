import 'server-only';
import type { Lang } from '@irl/shared';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { COOKIE } from '@/lib/cookies';
import { resolveLocale } from './config';
import { en } from './messages/en';
import { hi } from './messages/hi';
import { createTranslator } from './translate';

const dictionaries = { en, hi } as const;

/** Language for this request: the `irl_lang` cookie, else Accept-Language, else English. */
export const getLocale = cache(async (): Promise<Lang> => {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  return resolveLocale(jar.get(COOKIE.lang)?.value, h.get('accept-language'));
});

export async function getI18n() {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  return { locale, dictionary, ...createTranslator(dictionary, locale, en) };
}

export function dictionaryFor(locale: Lang) {
  return dictionaries[locale];
}
