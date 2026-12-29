'use client';

import { MessageCircle, Plus, Settings, ShieldCheck, Store, Users, Vote } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/components/providers/SessionProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Logo, LogoMark } from '@/components/ui/Logo';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { isActiveRoute, NAV } from '@/lib/routes';
import { useCreateMenu } from './CreateMenu';
import { UnreadBadge, useUnreadMessages } from './Inbox';
import { NAV_ITEMS } from './nav-items';

/**
 * Tablet rail (icons only, 640 to 1023 px) and desktop sidebar (icons and labels, 1024 px and up) in one component. The page
 * content is offset by the same widths in AppShell. Create is a lime button that opens the same quick-action sheet as on mobile.
 */
export function SideNav() {
  const { t, tn } = useT();
  const pathname = usePathname();
  const { status, user } = useSession();
  const create = useCreateMenu();
  const unread = useUnreadMessages();
  const secondary = [
    { href: NAV.plans, icon: Vote, label: t('social.nav.plans'), badge: 0 },
    { href: NAV.communities, icon: Users, label: t('social.nav.communities'), badge: 0 },
    ...(status === 'authenticated' ? [{ href: NAV.inbox, icon: MessageCircle, label: t('social.nav.inbox'), badge: unread }] : []),
    ...(user && user.organizerIds.length > 0 ? [{ href: NAV.organizer, icon: Store, label: t('social.nav.organizer'), badge: 0 }] : []),
    ...(user && user.role !== 'user' ? [{ href: NAV.admin, icon: ShieldCheck, label: t('social.nav.admin'), badge: 0 }] : []),
  ];
  const link = (active: boolean) =>
    cn('press flex min-h-12 items-center justify-center gap-3 rounded-control px-3 text-body font-bold transition-colors lg:justify-start', active ? 'bg-accent-soft text-fg' : 'text-fg-2 hover:bg-sunken hover:text-fg');

  return (
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-[72px] flex-col border-e border-line bg-surface px-3 py-4 sm:flex lg:w-[var(--irl-sidebar)] lg:px-4">
      <Link href={NAV.home} aria-label={t('nav.logoLabel')} className="mb-6 flex min-h-11 items-center justify-center px-1 lg:justify-start">
        <LogoMark size={36} className="lg:hidden" />
        <Logo size={36} className="hidden lg:inline-flex" />
      </Link>
      <nav aria-label={t('nav.main')} className="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1 [scrollbar-width:none] [&>*]:shrink-0">
        {NAV_ITEMS.filter((i) => i.id !== 'create').map((item) => {
          const Icon = item.icon;
          const active = isActiveRoute(pathname, item.href);
          return (
            <Link key={item.id} href={item.href} aria-current={active ? 'page' : undefined} aria-label={t(item.label)} title={t(item.label)} className={link(active)}>
              <Icon size={24} strokeWidth={active ? 2.5 : 2} fill={active && item.id !== 'explore' ? 'currentColor' : 'none'} aria-hidden="true" />
              <span className="hidden lg:inline">{t(item.label)}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={create.toggle}
          onPointerEnter={create.preload}
          onFocus={create.preload}
          aria-haspopup="dialog"
          aria-expanded={create.open}
          aria-label={t('nav.openCreate')}
          title={t('nav.create')}
          className="press mt-3 flex min-h-12 items-center justify-center gap-2 rounded-control bg-accent px-3 text-button font-bold text-on-accent shadow-card hover:bg-accent-press"
        >
          <Plus size={22} strokeWidth={2.6} aria-hidden="true" className={cn('transition-transform duration-[360ms] [transition-timing-function:var(--ease-bouncy)]', create.open && 'rotate-[135deg]')} />
          <span className="hidden lg:inline">{t('nav.create')}</span>
        </button>
        <div className="mt-3 flex flex-col gap-1 border-t border-line pt-3">
          {secondary.map(({ href, icon: Icon, label, badge }) => {
            const active = isActiveRoute(pathname, href);
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined} aria-label={badge ? tn('social.nav.inboxUnread', badge) : label} title={label} className={cn(link(active), 'relative min-h-11')}>
                <Icon size={22} strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
                <span className="hidden lg:inline">{label}</span>
                {badge ? <UnreadBadge count={badge} className="absolute end-1 top-1 lg:static lg:ms-auto" /> : null}
              </Link>
            );
          })}
        </div>
      </nav>
      <div className="flex flex-col gap-1 border-t border-line pt-3">
        <Link href={NAV.settings} aria-label={t('nav.settings')} title={t('nav.settings')} aria-current={isActiveRoute(pathname, NAV.settings) ? 'page' : undefined} className={link(isActiveRoute(pathname, NAV.settings))}>
          <Settings size={22} aria-hidden="true" />
          <span className="hidden lg:inline">{t('nav.settings')}</span>
        </Link>
        {status === 'authenticated' && user ? (
          <Link href={NAV.profile} aria-label={user.displayName} className="press flex min-h-12 items-center justify-center gap-3 rounded-control px-2 hover:bg-sunken lg:justify-start">
            <Avatar user={user} size={32} />
            <span className="hidden min-w-0 lg:block">
              <span className="block truncate text-meta font-extrabold leading-tight">{user.displayName}</span>
              <span className="block truncate text-caption text-fg-3">@{user.username}</span>
            </span>
          </Link>
        ) : (
          <Link href={NAV.signIn} className={cn(link(false), 'justify-center lg:justify-center bg-inverse text-inverse-fg hover:bg-inverse hover:text-inverse-fg hover:opacity-90')}>
            <span>{t('nav.signIn')}</span>
          </Link>
        )}
      </div>
    </aside>
  );
}
