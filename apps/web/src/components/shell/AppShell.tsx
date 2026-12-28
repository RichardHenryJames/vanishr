'use client';

import type { ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { BottomNav } from './BottomNav';
import { CreateMenuProvider } from './CreateMenu';
import { OfflineBanner } from './OfflineBanner';
import { SideNav } from './SideNav';
import { TopBar } from './TopBar';

/**
 * The signed-in-or-not app frame. Phone: header plus five-destination bottom bar. Tablet: icon rail. Desktop: left sidebar. Content
 * is centred at the shared content width and leaves room for the bottom bar. Wrap pages in `<Page>` for the standard gutters.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useT();
  return (
    <CreateMenuProvider>
      <a href="#main" className="sr-only z-[70] rounded-control bg-inverse px-4 py-3 font-bold text-inverse-fg focus:not-sr-only focus:fixed focus:start-3 focus:top-3">
        {t('nav.skip')}
      </a>
      <SideNav />
      <div className="min-h-dvh sm:ps-[72px] lg:ps-[var(--irl-sidebar)]">
        <OfflineBanner />
        <TopBar />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[calc(var(--irl-content-max)+4rem)] px-4 pb-[calc(var(--irl-bottom-nav)+2rem)] pt-4 outline-none sm:pb-16 md:px-6 lg:px-8">
          {children}
        </main>
      </div>
      <BottomNav />
    </CreateMenuProvider>
  );
}
