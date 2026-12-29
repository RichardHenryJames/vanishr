'use client';

import { BarChart3, Building2, CalendarDays, Flag, FolderHeart, History, LayoutDashboard, MapPin, Rss, Store, UserCog, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';

type NavKey = 'overview' | 'users' | 'events' | 'venues' | 'organizers' | 'communities' | 'reports' | 'cities' | 'sources' | 'collections' | 'analytics' | 'audit';

const ITEMS: { key: NavKey; href: string; icon: LucideIcon; adminOnly?: boolean }[] = [
  { key: 'overview', href: '/admin', icon: LayoutDashboard },
  { key: 'reports', href: '/admin/reports', icon: Flag },
  { key: 'events', href: '/admin/events', icon: CalendarDays },
  { key: 'users', href: '/admin/users', icon: UserCog },
  { key: 'venues', href: '/admin/venues', icon: MapPin },
  { key: 'organizers', href: '/admin/organizers', icon: Store },
  { key: 'communities', href: '/admin/communities', icon: Users },
  { key: 'collections', href: '/admin/collections', icon: FolderHeart },
  { key: 'sources', href: '/admin/sources', icon: Rss },
  { key: 'cities', href: '/admin/cities', icon: Building2, adminOnly: true },
  { key: 'analytics', href: '/admin/analytics', icon: BarChart3 },
  { key: 'audit', href: '/admin/audit', icon: History },
];

export function AdminNav({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  return (
    <nav aria-label={t('admin.nav.sections')} className="-mx-4 mb-5 border-b border-line md:-mx-6 lg:-mx-8">
      <ul ref={list} className="flex gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] md:px-6 lg:px-8">
        {ITEMS.filter((i) => isAdmin || !i.adminOnly).map((item) => {
          const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <li key={item.key} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn('press flex min-h-11 items-center gap-2 rounded-full px-3.5 text-meta font-extrabold transition-colors', active ? 'bg-inverse text-inverse-fg' : 'text-fg-2 hover:bg-sunken hover:text-fg')}
              >
                <Icon size={16} aria-hidden="true" />
                {t(`admin.nav.${item.key}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
