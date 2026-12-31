'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { isActiveRoute } from '@/lib/routes';
import { haptic } from '@/components/motion/haptics';
import { useCreateMenu } from './CreateMenu';
import { UnreadBadge } from './Inbox';
import { NAV_ITEMS } from './nav-items';
import { useUnreadNotifications } from './useUnreadNotifications';

/**
 * Mobile bottom navigation with exactly five destinations. The active pill slides between tabs, the icon fills in, and Create is a
 * lime circle that rotates into a cross while its quick-action sheet is open.
 */
export function BottomNav() {
  const { t, tn } = useT();
  const pathname = usePathname();
  const create = useCreateMenu();
  const alerts = useUnreadNotifications();
  const activeIndex = NAV_ITEMS.findIndex((item) => item.id !== 'create' && isActiveRoute(pathname, item.href));

  return (
    <nav aria-label={t('nav.main')} className="glass fixed inset-x-0 bottom-0 z-40 border-t border-line/60 [--glass-tint:var(--irl-background)] sm:hidden safe-bottom">
      <ul className="relative mx-auto grid h-[var(--irl-bottom-nav)] max-w-md grid-cols-5">
        <span
          aria-hidden="true"
          className={cn('pointer-events-none absolute top-2 h-8 w-[20%] transition-[transform,opacity] duration-[360ms] [transition-timing-function:var(--ease-snappy)]', activeIndex < 0 && 'opacity-0')}
          style={{ transform: `translateX(${Math.max(0, activeIndex) * 100}%)` }}
        >
          <span className="mx-auto block h-8 w-14 rounded-full bg-accent-soft" />
        </span>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const label = t(item.label);
          if (item.id === 'create') {
            return (
              <li key={item.id} className="flex items-center justify-center">
                <button
                  type="button"
                  aria-label={create.open ? t('nav.closeCreate') : t('nav.openCreate')}
                  aria-expanded={create.open}
                  aria-haspopup="dialog"
                  onPointerEnter={create.preload}
                  onTouchStart={create.preload}
                  onFocus={create.preload}
                  onClick={() => {
                    haptic('medium');
                    create.toggle();
                  }}
                  className="press relative flex h-12 w-12 items-center justify-center rounded-full bg-accent text-on-accent shadow-raised"
                  style={{ ['--press' as string]: 0.92 }}
                >
                  <span className="absolute inset-0 rounded-full bg-accent opacity-0 [animation:pulse-ring_2.4s_ease-out_3s_1]" aria-hidden="true" />
                  <Plus size={26} strokeWidth={2.6} aria-hidden="true" className={cn('transition-transform duration-[360ms] [transition-timing-function:var(--ease-bouncy)]', create.open && 'rotate-[135deg]')} />
                </button>
              </li>
            );
          }
          const active = pathname !== undefined && isActiveRoute(pathname, item.href);
          const badge = item.id === 'activity' ? alerts : 0;
          return (
            <li key={item.id}>
              <Link href={item.href} aria-current={active ? 'page' : undefined} aria-label={badge ? tn('nav.notificationsUnread', badge) : undefined} className="press relative flex h-full flex-col items-center justify-center gap-0.5 text-fg" style={{ ['--press' as string]: 0.92 }}>
                <Icon size={24} strokeWidth={active ? 2.5 : 2} fill={active && item.id !== 'explore' ? 'currentColor' : 'none'} aria-hidden="true" className="transition-all duration-200" />
                <span className={cn('text-[11px] leading-none', active ? 'font-extrabold' : 'font-semibold text-fg-2')}>{label}</span>
                {badge ? <UnreadBadge count={badge} className="absolute start-1/2 top-1 ms-1" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
