'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpLeft, CalendarDays, History, MapPin, Search, Shapes, Users, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import type { Suggestion } from '@irl/shared';
import { useCity } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { dropRecent, pushRecent, readRecent, subscribeRecent, writeRecent } from './recent';
import { searchHref, suggestionHref } from './suggest';

const EMPTY: string[] = [];

/** Recent searches from the account when signed in, from this device otherwise. */
export function useRecentSearches() {
  const { status } = useSession();
  const client = useQueryClient();
  const signedIn = status === 'authenticated';
  const local = useSyncExternalStore(subscribeRecent, readRecent, () => EMPTY);
  const remote = useQuery({ queryKey: ['search-history'], queryFn: () => browserApi().me.searchHistory(), enabled: signedIn, staleTime: 30_000 });
  const list = signedIn ? (remote.data ?? []).slice(0, 8) : local;

  return {
    list,
    add: (query: string) => {
      if (!signedIn) writeRecent(pushRecent(readRecent(), query));
      else client.setQueryData<string[]>(['search-history'], (old) => pushRecent(old ?? [], query));
    },
    remove: (query: string) => {
      if (!signedIn) return writeRecent(dropRecent(readRecent(), query));
      client.setQueryData<string[]>(['search-history'], (old) => dropRecent(old ?? [], query));
      void browserApi().me.removeSearchHistory(query).catch(() => client.invalidateQueries({ queryKey: ['search-history'] }));
    },
    clear: () => {
      if (!signedIn) return writeRecent([]);
      client.setQueryData<string[]>(['search-history'], []);
      void browserApi().me.clearSearchHistory().catch(() => client.invalidateQueries({ queryKey: ['search-history'] }));
    },
  };
}

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

const ICONS: Record<Suggestion['type'], typeof Search> = { event: CalendarDays, venue: MapPin, community: Users, category: Shapes, location: MapPin, query: History };

interface Option {
  key: string;
  label: string;
  sub: string | null;
  href: string;
  icon: typeof Search;
  recent?: string;
}

/**
 * The large search box of explore and search: recent searches when empty, live suggestions while typing, arrow keys, Enter and
 * Escape. A combobox for screen readers.
 */
export function SearchBox({ initial = '', autoFocus, className }: { initial?: string; autoFocus?: boolean; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const { city } = useCity();
  const id = useId();
  const recent = useRecentSearches();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = useDebounced(value.trim(), 180);

  const suggestions = useQuery({
    queryKey: ['suggest', city.slug, q],
    queryFn: () => browserApi().search.suggest(q, city.slug),
    enabled: open && q.length >= 2,
    staleTime: 60_000,
  });

  const typed = value.trim();
  const options: Option[] = typed
    ? [
        { key: 'query', label: t('nav.searchFor', { query: typed }), sub: null, href: searchHref(typed), icon: Search },
        ...(q.length >= 2 ? (suggestions.data ?? []) : []).map((s, i) => ({ key: `s${i}`, label: s.label, sub: s.sublabel, href: suggestionHref(s), icon: ICONS[s.type] })),
      ]
    : recent.list.map((r, i) => ({ key: `r${i}`, label: r, sub: null, href: searchHref(r), icon: History, recent: r }));

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const go = (href: string, query?: string) => {
    if (query) recent.add(query);
    track('search_performed', { surface: 'search_box' });
    setOpen(false);
    setActive(-1);
    router.push(href);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const option = options[active];
    if (option) return go(option.href, option.recent ?? (option.key === 'query' ? typed : undefined));
    if (typed) go(searchHref(typed), typed);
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
    }
  };

  const show = open && options.length > 0;
  return (
    <div ref={box} className={cn('relative', className)}>
      <form role="search" onSubmit={submit} className="relative">
        <Search size={20} aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-fg-3" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-label={t('discovery.search.label')}
          aria-expanded={show}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && show ? `${id}-o${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={80}
          placeholder={t('discovery.search.placeholder')}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="min-h-14 w-full rounded-full border border-transparent bg-raised ps-12 pe-14 text-body font-bold text-fg shadow-card placeholder:font-semibold placeholder:text-fg-3 transition-shadow focus-visible:border-fg focus-visible:shadow-raised [&::-webkit-search-cancel-button]:hidden"
        />
        {value ? (
          <button
            type="button"
            aria-label={t('discovery.search.clear')}
            onClick={() => {
              setValue('');
              setActive(-1);
              input.current?.focus();
            }}
            className="absolute end-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-fg-2 hover:bg-sunken"
          >
            <X size={18} aria-hidden="true" />
          </button>
        ) : null}
      </form>
      {show ? (
        <div className="fade-in absolute inset-x-0 top-full z-40 mt-2 max-h-[60dvh] overflow-y-auto rounded-card bg-raised p-1.5 shadow-raised">
          {!typed ? (
            <div className="flex items-center justify-between px-3 pt-1">
              <p className="text-label text-fg-3">{t('discovery.search.recent')}</p>
              <button type="button" onClick={recent.clear} className="min-h-9 rounded-control px-2 text-caption font-extrabold text-fg-2 hover:bg-sunken">
                {t('discovery.search.clearRecent')}
              </button>
            </div>
          ) : null}
          <ul id={`${id}-list`} role="listbox" aria-label={typed ? t('discovery.search.suggestions') : t('discovery.search.recent')}>
            {options.map((option, i) => {
              const Icon = option.icon;
              return (
                <li key={option.key} id={`${id}-o${i}`} role="option" aria-selected={i === active} className={cn('flex items-center rounded-control', i === active && 'bg-sunken')}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(option.href, option.recent ?? (option.key === 'query' ? typed : undefined))}
                    className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-3 text-start"
                  >
                    <Icon size={18} aria-hidden="true" className="shrink-0 text-fg-3" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-secondary font-bold">{option.label}</span>
                      {option.sub ? <span className="block truncate text-caption text-fg-2">{option.sub}</span> : null}
                    </span>
                    {!option.recent ? <ArrowUpLeft size={16} aria-hidden="true" className="shrink-0 rotate-90 text-fg-3" /> : null}
                  </button>
                  {option.recent ? (
                    <button
                      type="button"
                      aria-label={t('discovery.search.removeRecent', { query: option.recent })}
                      onClick={() => recent.remove(option.recent!)}
                      className="me-1 flex h-9 w-9 items-center justify-center rounded-full text-fg-3 hover:bg-line hover:text-fg"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
