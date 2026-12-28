import { useCallback } from 'react';
import { prefs, useLang } from '@/state/prefs';
import { translate, translatePlural, type Params, type TKey, type TPluralKey } from './index';

/** Translate outside React (toasts, notifications): reads the language that is current right now. */
export const tNow = (key: TKey, params?: Params) => translate(prefs.get().lang, key, params);

export function useT() {
  const lang = useLang();
  const t = useCallback((key: TKey, params?: Params) => translate(lang, key, params), [lang]);
  const tp = useCallback((base: TPluralKey, count: number, params?: Params) => translatePlural(lang, base, count, params), [lang]);
  return { t, tp, lang };
}
