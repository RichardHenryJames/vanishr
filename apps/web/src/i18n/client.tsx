'use client';

import type { Lang } from '@irl/shared';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Dictionary } from './messages';
import { createTranslator, type Translate, type TranslatePlural } from './translate';

interface I18nValue {
  locale: Lang;
  t: Translate;
  tn: TranslatePlural;
}

const I18nContext = createContext<I18nValue | null>(null);

/** Receives the dictionary for the active language only, so the other language never ships to the browser. */
export function I18nProvider({ locale, dictionary, children }: { locale: Lang; dictionary: Dictionary; children: ReactNode }) {
  const value = useMemo<I18nValue>(() => ({ locale, ...createTranslator(dictionary, locale) }), [locale, dictionary]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}

export function useT() {
  const { t, tn } = useI18n();
  return { t, tn };
}

export function useLocale(): Lang {
  return useI18n().locale;
}
