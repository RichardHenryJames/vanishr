'use client';

import type { Lang, Me, MetaResponse } from '@irl/shared';
import type { ReactNode } from 'react';
import { AuthGateProvider } from '@/components/auth/AuthGate';
import { MotionProvider } from '@/components/motion/MotionProvider';
import { NavigationSignal } from '@/components/motion/ViewTransition';
import { ToastProvider } from '@/components/ui/Toast';
import { I18nProvider } from '@/i18n/client';
import type { Dictionary } from '@/i18n/messages';
import { ConfigProvider, type RuntimeConfig } from '@/lib/config';
import type { ThemePreference } from '@/lib/cookies';
import { ConsentBanner } from './ConsentBanner';
import { MetaProvider } from './MetaProvider';
import { PreferencesProvider } from './PreferencesProvider';
import { QueryProvider } from './QueryProvider';
import { ServiceWorker } from './ServiceWorker';
import { SessionProvider } from './SessionProvider';

interface ProvidersProps {
  config: RuntimeConfig;
  locale: Lang;
  dictionary: Dictionary;
  meta: MetaResponse;
  metaDegraded: boolean;
  citySlug: string;
  user: Me | null;
  sessionHint: boolean;
  theme: ThemePreference;
  children: ReactNode;
}

/** Everything the client side of the app needs, in dependency order. The root layout is the only caller. */
export function Providers({ config, locale, dictionary, meta, metaDegraded, citySlug, user, sessionHint, theme, children }: ProvidersProps) {
  return (
    <ConfigProvider config={config}>
      <I18nProvider locale={locale} dictionary={dictionary}>
        <QueryProvider>
          <MetaProvider meta={meta} degraded={metaDegraded} citySlug={citySlug}>
            <SessionProvider initialUser={user} hint={sessionHint}>
              <PreferencesProvider initialTheme={theme}>
                <MotionProvider>
                  <ToastProvider>
                    <AuthGateProvider>
                      {children}
                      <ConsentBanner />
                      <NavigationSignal />
                      <ServiceWorker />
                    </AuthGateProvider>
                  </ToastProvider>
                </MotionProvider>
              </PreferencesProvider>
            </SessionProvider>
          </MetaProvider>
        </QueryProvider>
      </I18nProvider>
    </ConfigProvider>
  );
}
