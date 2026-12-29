'use client';

import { Languages, Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { usePreferences } from '@/components/providers/PreferencesProvider';
import { useI18n } from '@/i18n/client';
import { LOCALE_NAMES } from '@/i18n/config';
import { cn } from '@/lib/cn';
import type { ThemePreference } from '@/lib/cookies';

const DARK = '(prefers-color-scheme: dark)';
function subscribeScheme(onChange: () => void) {
  const mq = window.matchMedia(DARK);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/** Icon button that flips between light and dark (the effective theme), cross-fading through a view transition. */
export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useI18n();
  const { theme, setTheme } = usePreferences();
  const systemDark = useSyncExternalStore(subscribeScheme, () => window.matchMedia(DARK).matches, () => false);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  const next: ThemePreference = dark ? 'light' : 'dark';
  return (
    <button type="button" aria-label={t('nav.theme')} title={t('nav.theme')} onClick={() => setTheme(next)} className={cn('press flex h-11 w-11 items-center justify-center rounded-full text-fg hover:bg-sunken', className)}>
      {dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
    </button>
  );
}

/** Switches between English and Hindi. Each language is named in itself. */
export function LanguageToggle({ className }: { className?: string }) {
  const { locale, t } = useI18n();
  const { setLanguage } = usePreferences();
  const other = locale === 'en' ? 'hi' : 'en';
  return (
    <button
      type="button"
      lang={other}
      aria-label={`${t('settings.language')}: ${LOCALE_NAMES[other]}`}
      title={LOCALE_NAMES[other]}
      onClick={() => setLanguage(other)}
      className={cn('press flex h-11 min-w-11 items-center justify-center gap-1 rounded-full px-2 text-meta font-extrabold text-fg hover:bg-sunken', className)}
    >
      <Languages size={18} aria-hidden="true" />
      <span aria-hidden="true">{LOCALE_NAMES[other]}</span>
    </button>
  );
}
