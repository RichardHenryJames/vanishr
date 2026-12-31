'use client';

import { Search } from 'lucide-react';
import Link from 'next/link';
import { useSession } from '@/components/providers/SessionProvider';
import { LogoMark } from '@/components/ui/Logo';
import { useT } from '@/i18n/client';
import { NAV } from '@/lib/routes';
import { CitySelector } from './CitySelector';
import { GlobalSearch } from './GlobalSearch';
import { InboxButton } from './Inbox';
import { ThemeToggle } from './Toggles';

/**
 * Sticky header. Phones: logo mark, city and search icon (notifications are in the bottom bar). From 640 px: the full search
 * field, the theme toggle and Sign in; account and notifications are in the rail or sidebar.
 */
export function TopBar() {
  const { t } = useT();
  const { status } = useSession();
  return (
    <header className="glass sticky top-0 z-30 border-b border-line/60 [--glass-tint:var(--irl-background)]">
      <div className="mx-auto flex h-16 max-w-[calc(var(--irl-content-max)+4rem)] items-center gap-2 px-4 md:px-6 lg:px-8">
        <Link href={NAV.home} aria-label={t('nav.logoLabel')} className="press flex h-11 w-11 shrink-0 items-center justify-center sm:hidden">
          <LogoMark size={32} />
        </Link>
        <CitySelector />
        <GlobalSearch className="ms-2 hidden max-w-xl flex-1 sm:block" />
        <div className="ms-auto flex items-center gap-0.5">
          <Link href="/search" aria-label={t('nav.search')} className="press flex h-11 w-11 items-center justify-center rounded-full text-fg hover:bg-sunken sm:hidden">
            <Search size={22} aria-hidden="true" />
          </Link>
          <ThemeToggle className="hidden sm:flex" />
          <InboxButton className="sm:hidden" />
          {status === 'anonymous' ? (
            <Link href={NAV.signIn} className="press ms-2 hidden min-h-10 items-center rounded-control bg-inverse px-4 text-meta font-extrabold text-inverse-fg transition-opacity hover:opacity-85 sm:flex">
              {t('nav.signIn')}
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
