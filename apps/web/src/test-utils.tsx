import type { Lang } from '@irl/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { AuthGateProvider } from '@/components/auth/AuthGate';
import { MotionProvider } from '@/components/motion/MotionProvider';
import { SessionProvider } from '@/components/providers/SessionProvider';
import { ToastProvider } from '@/components/ui/Toast';
import { I18nProvider } from '@/i18n/client';
import { en } from '@/i18n/messages/en';
import { hi } from '@/i18n/messages/hi';

/** Renders with the providers components rely on. Tests using it must mock `next/navigation`. */
export function renderApp(ui: ReactElement, { locale = 'en' }: { locale?: Lang } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nProvider locale={locale} dictionary={locale === 'hi' ? hi : en}>
      <QueryClientProvider client={client}>
        <SessionProvider initialUser={null} hint={false}>
          <MotionProvider>
            <ToastProvider>
              <AuthGateProvider>{children}</AuthGateProvider>
            </ToastProvider>
          </MotionProvider>
        </SessionProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
  return render(ui, { wrapper });
}

/** jsdom has no `matchMedia`; this one answers `true` for `prefers-reduced-motion` when asked to. */
export function mockMotionPreference(reduced: boolean) {
  window.matchMedia = (query: string) =>
    ({
      matches: reduced && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
