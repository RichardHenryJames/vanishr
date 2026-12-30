'use client';

import { Search } from 'lucide-react';
import Link from 'next/link';
import { useSession } from '@/components/providers/SessionProvider';
import { Avatar } from '@/components/ui/Avatar';
import { LogoMark } from '@/components/ui/Logo';
import { useT } from '@/i18n/client';
import { NAV } from '@/lib/routes';
import { CitySelector } from './CitySelector';
import { GlobalSearch } from './GlobalSearch';
import { InboxButton } from './Inbox';
import { NotificationsBell } from './NotificationsBell';
import { LanguageToggle, ThemeToggle } from './Toggles';

/**
 * Sticky header. Phones: logo mark, city, search icon, bell. From 640 px: the full search field, language and theme toggles and
 * the account button (the logo moves into the rail or sidebar).
 */
export function TopBar() {
  const { t } = useT();
  const { status, user } = useSession();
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
          <LanguageToggle className="hidden sm:flex" />
          <ThemeToggle className="hidden sm:flex" />
          <InboxButton className="sm:hidden" />
          <NotificationsBell />
          {status === 'authenticated' && user ? (
            <Link href={NAV.profile} aria-label={t('nav.account')} className="press ms-1 hidden h-11 w-11 items-center justify-center rounded-full sm:flex lg:hidden">
              <Avatar user={user} size={32} />
            </Link>
          ) : (
            <Link href={NAV.signIn} className="press ms-1 hidden min-h-11 items-center rounded-control bg-inverse px-4 text-meta font-extrabold text-inverse-fg sm:flex lg:hidden">
              {t('nav.signIn')}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
