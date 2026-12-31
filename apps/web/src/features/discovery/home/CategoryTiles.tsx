'use client';

import type { CategoryChip } from '@irl/shared';
import { LayoutGrid } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { ApiIcon } from '@/components/ui/Icon';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { prefersDarkText } from '@/lib/color';

type CategoryTilesProps = { items: CategoryChip[] } & (
  | { city: string; onSelect?: never; selected?: never }
  /** Filter in place, with an "All" tile. */
  | { city?: never; onSelect: (id: string | undefined) => void; selected: string | undefined }
);

const tile = 'press group flex w-[76px] flex-col items-center gap-1.5 rounded-2xl py-1 text-center';
const box = 'flex h-16 w-16 items-center justify-center rounded-[22px] shadow-card ring-1 ring-inset ring-on-dark/15 transition-transform duration-200 group-hover:-translate-y-0.5';

function Face({ name, icon, color, on }: { name: string; icon: ReactNode; color?: string; on?: boolean }) {
  return (
    <>
      <span
        className={cn(box, on && 'outline outline-2 outline-offset-2 outline-fg', color ? (prefersDarkText(color) ? 'text-on-accent' : 'text-on-dark') : 'bg-inverse text-inverse-fg')}
        style={color ? { background: `linear-gradient(145deg, color-mix(in oklab, ${color} 72%, white), ${color} 75%)` } : undefined}
      >
        {icon}
      </span>
      <span className={cn('line-clamp-2 text-caption leading-4', on ? 'font-extrabold' : 'font-bold')}>{name}</span>
    </>
  );
}

/** Interests as a row of colourful round tiles, so choosing one is a single thumb tap. */
export function CategoryTiles({ items, city, selected, onSelect }: CategoryTilesProps) {
  const { t } = useT();
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [selected]);

  if (items.length === 0) return null;
  return (
    <nav aria-label={t('explore.categories')}>
      <ul ref={list} className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-3 py-1 md:-mx-1 md:gap-2 md:px-0 xl:justify-between">
        {onSelect ? (
          <li className="shrink-0">
            <button type="button" aria-pressed={!selected} onClick={() => onSelect(undefined)} className={tile}>
              <Face name={t('discovery.filters.allCategories')} icon={<LayoutGrid size={26} aria-hidden="true" />} on={!selected} />
            </button>
          </li>
        ) : null}
        {items.map((c) => (
          <li key={c.id} className="shrink-0">
            {onSelect ? (
              <button type="button" aria-pressed={selected === c.id} onClick={() => onSelect(selected === c.id ? undefined : c.id)} className={tile}>
                <Face name={c.name} color={c.color} icon={<ApiIcon name={c.icon} size={26} />} on={selected === c.id} />
              </button>
            ) : (
              <Link prefetch={false} href={`/${city}/events/c/${encodeURIComponent(c.id)}`} className={tile}>
                <Face name={c.name} color={c.color} icon={<ApiIcon name={c.icon} size={26} />} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
