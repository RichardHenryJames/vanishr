import type { Lang } from '@irl/shared';
import * as Localization from 'expo-localization';
import * as Crypto from 'expo-crypto';
import { createStore } from './createStore';
import { kv } from '@/storage/kv';

export type ThemePref = 'system' | 'light' | 'dark';

export interface PrefsState {
  loaded: boolean;
  theme: ThemePref;
  lang: Lang;
  citySlug: string | null;
  haptics: boolean;
  analyticsConsent: boolean;
  anonId: string;
  ageConfirmed: boolean;
  onboardingDone: boolean;
  interestIds: string[];
  /** When the last force-update, coach mark or similar notices were shown; kept tiny on purpose. */
  seen: Record<string, number>;
}

type Persisted = Omit<PrefsState, 'loaded'>;

export function deviceLanguage(): Lang {
  try {
    const code = Localization.getLocales()[0]?.languageCode;
    return code === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

const initial: PrefsState = {
  loaded: false,
  theme: 'system',
  lang: 'en',
  citySlug: null,
  haptics: true,
  analyticsConsent: true,
  anonId: '',
  ageConfirmed: false,
  onboardingDone: false,
  interestIds: [],
  seen: {},
};

export const prefsStore = createStore<PrefsState>(initial);

let saving: ReturnType<typeof setTimeout> | null = null;
function persist() {
  if (saving) clearTimeout(saving);
  saving = setTimeout(() => {
    const { loaded: _loaded, ...rest } = prefsStore.get();
    void kv.set('prefs', rest satisfies Persisted);
  }, 150);
}

export const prefs = {
  get: prefsStore.get,
  use: prefsStore.use,
  async load() {
    const stored = await kv.get<Partial<Persisted>>('prefs', {});
    const next: PrefsState = {
      ...initial,
      ...stored,
      lang: stored.lang ?? deviceLanguage(),
      anonId: stored.anonId || Crypto.randomUUID(),
      loaded: true,
    };
    prefsStore.set(next);
    if (!stored.anonId) persist();
  },
  update(patch: Partial<Persisted>) {
    prefsStore.set(patch);
    persist();
  },
  resetAnonId() {
    prefsStore.set({ anonId: Crypto.randomUUID() });
    persist();
  },
  markSeen(key: string) {
    prefsStore.set((s) => ({ seen: { ...s.seen, [key]: Date.now() } }));
    persist();
  },
};

export const useLang = (): Lang => prefsStore.use((s) => s.lang);
