'use client';

import type { Suggestion } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useCity } from '@/components/providers/MetaProvider';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';

const ALLOWED_PATH = /^\/(explore(\?.*)?|[a-z0-9-]+\/(events|venues)\/[a-z0-9-]+)$/i;

/** Where a suggestion leads. Only pages that exist are linked; everything else becomes a search on Explore. */
export function suggestionHref(s: Suggestion): string {
  if (s.path && ALLOWED_PATH.test(s.path)) return s.path;
  return `/explore?q=${encodeURIComponent(s.label)}`;
}

export function searchHref(query: string): string {
  return `/explore?q=${encodeURIComponent(query.trim())}`;
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

/** Global search: a combobox with suggestions as you type (debounced), arrow keys, Enter to search, Escape to close. */
export function GlobalSearch({ className }: { className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const { city } = useCity();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = useDebounced(value.trim(), 200);

  const suggestions = useQuery({
    queryKey: ['suggest', city.slug, q],
    queryFn: () => browserApi().search.suggest(q, city.slug),
    enabled: q.length >= 2,
    staleTime: 60_000,
  });
  const items = q.length >= 2 ? (suggestions.data ?? []) : [];
  const options = value.trim() ? [{ key: 'query', label: t('nav.searchFor', { query: value.trim() }), href: searchHref(value) }, ...items.map((s, i) => ({ key: `s${i}`, label: s.label, sub: s.sublabel, href: suggestionHref(s) }))] : [];

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const go = (href: string) => {
    track('search_performed', { surface: 'global_search' });
    setOpen(false);
    router.push(href);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    } else if (event.key === 'Enter' && value.trim()) {
      event.preventDefault();
      go(options[active]?.href ?? searchHref(value));
    }
  };

  const showList = open && options.length > 0;
  return (
    <div ref={box} className={cn('relative', className)}>
      <div className="relative">
        <Search size={18} aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-fg-3" />
        <input
          type="search"
          role="combobox"
          aria-label={t('nav.searchLabel')}
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-o${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          placeholder={t('nav.searchPlaceholder')}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="min-h-11 w-full rounded-full border border-transparent bg-sunken ps-10 pe-10 text-secondary font-semibold text-fg placeholder:text-fg-3 transition-colors focus-visible:border-fg focus-visible:bg-raised [&::-webkit-search-cancel-button]:hidden"
        />
        {value ? (
          <button type="button" aria-label={t('common.clear')} onClick={() => { setValue(''); setOpen(false); }} className="absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-fg-2 hover:bg-line">
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {showList ? (
        <ul id={`${id}-list`} role="listbox" aria-label={t('nav.search')} className="fade-in absolute inset-x-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-card bg-raised p-1.5 shadow-raised">
          {options.map((option, i) => (
            <li key={option.key} id={`${id}-o${i}`} role="option" aria-selected={i === active}>
              <button type="button" onMouseEnter={() => setActive(i)} onClick={() => go(option.href)} className={cn('flex min-h-11 w-full flex-col justify-center rounded-control px-3 text-start', i === active && 'bg-sunken')}>
                <span className="text-secondary font-bold">{option.label}</span>
                {'sub' in option && option.sub ? <span className="text-caption text-fg-2">{option.sub}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
