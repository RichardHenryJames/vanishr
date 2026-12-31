'use client';

import { Map as MapIcon, MessageCircle, Plus, Settings, ShieldCheck, Store, Users, Vote, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/components/providers/SessionProvider';
import { Avatar } from '@/components/ui/Avatar';
import { LogoLockup, LogoMark } from '@/components/ui/Logo';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { isActiveRoute, NAV } from '@/lib/routes';
import { useCreateMenu } from './CreateMenu';
import { UnreadBadge, useUnreadMessages } from './Inbox';
import { NAV_ITEMS } from './nav-items';
import { useUnreadNotifications } from './useUnreadNotifications';

interface Destination {
  href: string;
  icon: LucideIcon;
  label: string;
  badge?: number;
  badgeLabel?: string;
  fill?: boolean;
}

/** Hidden while the rail is narrow; fades in as it opens. */
const reveal = 'whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover/rail:opacity-100 group-hover/rail:delay-100 group-has-[:focus-visible]/rail:opacity-100';

/**
 * A slim icon rail from 640 px that slides open over the page on hover or keyboard focus, so content keeps its width. Icons stay
 * put while it grows and the labels fade in beside them. The page is offset by the rail width in AppShell. Create opens the same
 * quick-action sheet as on phones; signing in lives in the header.
 */
export function SideNav() {
  const { t, tn } = useT();
  const pathname = usePathname();
  const { status, user } = useSession();
  const create = useCreateMenu();
  const unread = useUnreadMessages();
  const alerts = useUnreadNotifications();

  const primary: Destination[] = NAV_ITEMS.filter((i) => i.id === 'home' || i.id === 'explore' || i.id === 'activity').map((i) => ({
    href: i.href,
    icon: i.icon,
    label: t(i.label),
    fill: i.id !== 'explore',
    ...(i.id === 'activity' && alerts ? { badge: alerts, badgeLabel: tn('nav.notificationsUnread', alerts) } : {}),
  }));
  primary.splice(2, 0, { href: '/map', icon: MapIcon, label: t('discovery.footer.map') });
  const secondary: Destination[] = [
    { href: NAV.plans, icon: Vote, label: t('social.nav.plans') },
    { href: NAV.communities, icon: Users, label: t('social.nav.communities') },
    ...(status === 'authenticated' ? [{ href: NAV.inbox, icon: MessageCircle, label: t('social.nav.inbox'), badge: unread, badgeLabel: unread ? tn('social.nav.inboxUnread', unread) : undefined }] : []),
    ...(user && user.organizerIds.length > 0 ? [{ href: NAV.organizer, icon: Store, label: t('social.nav.organizer') }] : []),
    ...(user && user.role !== 'user' ? [{ href: NAV.admin, icon: ShieldCheck, label: t('social.nav.admin') }] : []),
  ];

  const link = (active: boolean) =>
    cn('press relative flex h-11 items-center gap-3 rounded-control ps-3.5 pe-3 text-meta font-bold transition-colors', active ? 'bg-accent-soft text-fg' : 'text-fg-2 hover:bg-sunken hover:text-fg');

  const item = ({ href, icon: Icon, label, badge, badgeLabel, fill }: Destination) => {
    const active = isActiveRoute(pathname, href);
    return (
      <Link key={href} href={href} aria-current={active ? 'page' : undefined} aria-label={badgeLabel ?? label} className={link(active)}>
        <Icon size={20} strokeWidth={active ? 2.5 : 2} fill={fill && active ? 'currentColor' : 'none'} aria-hidden="true" className="shrink-0" />
        <span className={reveal}>{label}</span>
        {badge ? <UnreadBadge count={badge} className="absolute start-7 top-0.5" /> : null}
      </Link>
    );
  };

  return (
    <aside className="group/rail fixed inset-y-0 start-0 z-40 hidden w-[72px] flex-col overflow-hidden border-e border-line bg-surface px-3 py-3 transition-[width,box-shadow] duration-200 ease-standard hover:w-[var(--irl-sidebar)] hover:shadow-raised hover:delay-100 has-[:focus-visible]:w-[var(--irl-sidebar)] has-[:focus-visible]:shadow-raised sm:flex">
      <Link href={NAV.home} aria-label={t('nav.logoLabel')} className="relative mb-3 flex h-11 shrink-0 items-center rounded-control ps-2">
        <LogoMark size={32} />
        {/* The lock-up draws the same symbol at the same size, so only the wordmark appears. */}
        <span aria-hidden="true" className={cn('absolute start-2 top-1.5', reveal)}>
          <LogoLockup height={32} />
        </span>
      </Link>
      <nav aria-label={t('nav.main')} className="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden px-1 [scrollbar-width:none] [&>*]:shrink-0">
        {primary.map(item)}
        <button
          type="button"
          onClick={create.toggle}
          onPointerEnter={create.preload}
          onFocus={create.preload}
          aria-haspopup="dialog"
          aria-expanded={create.open}
          aria-label={t('nav.openCreate')}
          className="press my-2 flex h-11 items-center gap-3 rounded-control bg-accent ps-3.5 pe-3 text-meta font-extrabold text-on-accent shadow-card hover:bg-accent-press"
        >
          <Plus size={20} strokeWidth={2.6} aria-hidden="true" className={cn('shrink-0 transition-transform duration-[360ms] [transition-timing-function:var(--ease-bouncy)]', create.open && 'rotate-[135deg]')} />
          <span className={reveal}>{t('nav.create')}</span>
        </button>
        {secondary.map(item)}
      </nav>
      <div className="flex shrink-0 flex-col gap-0.5 border-t border-line pt-2">
        {item({ href: NAV.settings, icon: Settings, label: t('nav.settings') })}
        {status === 'authenticated' && user ? (
          <Link href={NAV.profile} aria-label={user.displayName} aria-current={isActiveRoute(pathname, NAV.profile) ? 'page' : undefined} className="press flex min-h-11 items-center gap-3 rounded-control ps-2 pe-2 hover:bg-sunken">
            <Avatar user={user} size={32} />
            <span className={cn('min-w-0', reveal)}>
              <span className="block truncate text-meta font-extrabold leading-tight">{user.displayName}</span>
              <span className="block truncate text-caption text-fg-3">@{user.username}</span>
            </span>
          </Link>
        ) : null}
      </div>
    </aside>
  );
}
