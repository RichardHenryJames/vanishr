'use client';

import type { CategoryChip } from '@irl/shared';
import Link from 'next/link';
import { ApiIcon } from '@/components/ui/Icon';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { prefersDarkText } from '@/lib/color';

/** Interests as a row of colourful round tiles, so choosing one is a single thumb tap. */
export function CategoryTiles({ items, city }: { items: CategoryChip[]; city: string }) {
  const { t } = useT();
  if (items.length === 0) return null;
  return (
    <nav aria-label={t('explore.categories')}>
      <ul className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-3 md:-mx-1 md:gap-2 md:px-0 xl:justify-between">
        {items.map((c) => (
          <li key={c.id} className="shrink-0">
            <Link prefetch={false} href={`/${city}/events/c/${encodeURIComponent(c.id)}`} className="press group flex w-[76px] flex-col items-center gap-1.5 rounded-2xl py-1 text-center">
              <span
                className={cn('flex h-16 w-16 items-center justify-center rounded-[22px] shadow-card ring-1 ring-inset ring-on-dark/15 transition-transform duration-200 group-hover:-translate-y-0.5', prefersDarkText(c.color) ? 'text-on-accent' : 'text-on-dark')}
                style={{ background: `linear-gradient(145deg, color-mix(in oklab, ${c.color} 72%, white), ${c.color} 75%)` }}
              >
                <ApiIcon name={c.icon} size={26} />
              </span>
              <span className="line-clamp-2 text-caption font-bold leading-4">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
