'use client';

import type { Lang } from '@irl/shared';
import { ArrowUpDown, CalendarRange, Check, ChevronDown, IndianRupee, LocateFixed, Ruler, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState, type FormEvent, type ReactNode } from 'react';
import { haptic } from '@/components/motion/haptics';
import { Rail } from '@/components/motion/Rail';
import { useCityOptions, useLocalName } from '@/components/providers/MetaProvider';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Form';
import { ApiIcon } from '@/components/ui/Icon';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { dayParts } from '@/lib/dates';
import { useNearMe } from '@/lib/hooks/useNearMe';
import {
  activeFilterCount, datePickerBounds, DISTANCE_FILTERS, formatAmount, needsLocation, patchFilters, PRICE_FILTERS, WHEN_FILTERS, type DiscoveryFilters, type EventSort, type PriceFilter,
} from '../filters';

const Sheet = dynamic(() => import('@/components/motion/Sheet').then((m) => m.Sheet), { ssr: false });

type Panel = 'price' | 'distance' | 'sort' | 'dates';

export interface FilterBarProps {
  filters: DiscoveryFilters;
  onChange: (next: DiscoveryFilters) => void;
  citySlug: string;
  timezone: string;
  currency: string;
  /** Which controls to show. The day chips show unless `when` is false. */
  show?: { when?: boolean; category?: boolean; price?: boolean; distance?: boolean; sort?: boolean };
  className?: string;
}

function Pill({ active, onClick, icon, children, popup, pressed }: { active: boolean; onClick: () => void; icon?: ReactNode; children: ReactNode; popup?: boolean; pressed?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic('light');
        onClick();
      }}
      aria-haspopup={popup ? 'dialog' : undefined}
      aria-pressed={pressed}
      className={cn('press inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 text-meta font-extrabold transition-colors duration-200', active ? 'bg-accent text-on-accent' : 'bg-raised text-fg shadow-card hover:bg-sunken')}
      style={{ ['--press' as string]: 0.94 }}
    >
      {icon}
      {children}
      {popup ? <ChevronDown size={14} aria-hidden="true" /> : null}
    </button>
  );
}

/** Day, date range, category, price, distance and sort, as chips and sheets. The parent keeps the values in the URL. */
export function FilterBar({ filters, onChange, citySlug, timezone, currency, show = { category: true, price: true, distance: true, sort: true }, className }: FilterBarProps) {
  const { t, tn, locale } = useI18n();
  const { categories } = useCityOptions(citySlug, [filters.category]);
  const localName = useLocalName();
  const near = useNearMe();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [opened, setOpened] = useState(false);
  const open = (next: Panel) => {
    setOpened(true);
    setPanel(next);
  };
  const set = (patch: Partial<DiscoveryFilters>) => onChange(patchFilters(filters, patch));
  const locate = () => {
    if (!near.coords) near.request();
  };

  const sortLabels: Record<EventSort, string> = {
    relevance: t('discovery.filters.sortRelevance'),
    date: t('discovery.filters.sortDate'),
    popular: t('discovery.filters.sortPopular'),
    distance: t('discovery.filters.sortDistance'),
  };
  const range = filters.from || filters.to;
  const count = activeFilterCount(filters);

  return (
    <div className={cn('flex flex-col gap-2', className)} role="group" aria-label={t('discovery.filters.label')}>
      {(show.when ?? true) ? (
        <Rail label={t('discovery.filters.when')} gap={8} stagger={false}>
          <Pill active={!filters.when && !range} pressed={!filters.when && !range} onClick={() => onChange({ ...filters, when: undefined, from: undefined, to: undefined })}>
            {t('discovery.filters.anyDay')}
          </Pill>
          {WHEN_FILTERS.map((when) => (
            <Pill key={when} active={filters.when === when} pressed={filters.when === when} onClick={() => (filters.when === when ? set({ when: undefined }) : set({ when }))}>
              {t(`discovery.filters.${when}`)}
            </Pill>
          ))}
          <Pill active={Boolean(range)} popup onClick={() => open('dates')} icon={<CalendarRange size={16} aria-hidden="true" />}>
            {range ? rangeLabel(filters, locale) : t('discovery.filters.pickDates')}
          </Pill>
        </Rail>
      ) : null}

      {show.category && categories.length > 0 ? (
        <Rail label={t('discovery.filters.category')} gap={8} stagger={false}>
          <Pill active={!filters.category} pressed={!filters.category} onClick={() => set({ category: undefined })}>
            {t('discovery.filters.allCategories')}
          </Pill>
          {categories.map((c) => (
            <Pill
              key={c.id}
              active={filters.category === c.id}
              pressed={filters.category === c.id}
              onClick={() => set({ category: filters.category === c.id ? undefined : c.id })}
              icon={<ApiIcon name={c.icon} size={16} />}
            >
              {localName(c.names)}
            </Pill>
          ))}
        </Rail>
      ) : null}

      {show.price || show.distance || show.sort ? (
        <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          {show.price ? (
            <Pill active={Boolean(filters.price)} popup onClick={() => open('price')} icon={<IndianRupee size={15} aria-hidden="true" />}>
              {filters.price ? priceLabel(filters.price, currency, locale, t) : t('discovery.filters.price')}
            </Pill>
          ) : null}
          {show.distance ? (
            <Pill active={Boolean(filters.km)} popup onClick={() => open('distance')} icon={<Ruler size={15} aria-hidden="true" />}>
              {filters.km ? t('discovery.filters.within', { km: filters.km }) : t('discovery.filters.distance')}
            </Pill>
          ) : null}
          {show.sort ? (
            <Pill active={Boolean(filters.sort)} popup onClick={() => open('sort')} icon={<ArrowUpDown size={15} aria-hidden="true" />}>
              {filters.sort ? sortLabels[filters.sort] : t('discovery.filters.sort')}
            </Pill>
          ) : null}
          {count > 0 ? (
            <button
              type="button"
              onClick={() => onChange(filters.q ? { q: filters.q } : {})}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-meta font-extrabold text-fg-2 hover:bg-sunken hover:text-fg"
            >
              <X size={14} aria-hidden="true" />
              {t('discovery.filters.clearAll')}
              <span className="sr-only">({tn('discovery.filters.active', count)})</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {needsLocation(filters) && !near.coords ? (
        <p className="flex flex-wrap items-center gap-3 rounded-card bg-sunken p-3 text-secondary font-bold" aria-live="polite">
          {near.status === 'locating' ? t('discovery.filters.locating') : near.status === 'idle' ? t('discovery.filters.distanceHint') : t('discovery.filters.locationDenied')}
          {near.status === 'idle' ? (
            <Button size="sm" variant="secondary" onClick={near.request} leading={<LocateFixed size={14} aria-hidden="true" />}>
              {t('discovery.filters.useLocation')}
            </Button>
          ) : null}
        </p>
      ) : null}

      {opened ? (
        <>
          <Sheet open={panel === 'price'} onClose={() => setPanel(null)} title={t('discovery.filters.price')}>
            <PriceOptions
              value={filters.price}
              currency={currency}
              onChoose={(price) => {
                set({ price });
                setPanel(null);
              }}
            />
          </Sheet>
          <Sheet open={panel === 'distance'} onClose={() => setPanel(null)} title={t('discovery.filters.distance')} description={t('discovery.filters.distanceHint')}>
            <Options
              value={filters.km}
              options={[{ id: undefined, label: t('discovery.filters.anyDistance') }, ...DISTANCE_FILTERS.map((km) => ({ id: km, label: t('discovery.filters.within', { km }) }))]}
              onChoose={(km) => {
                if (km) locate();
                set({ km });
                setPanel(null);
              }}
            />
          </Sheet>
          <Sheet open={panel === 'sort'} onClose={() => setPanel(null)} title={t('discovery.filters.sort')}>
            <Options
              value={filters.sort}
              options={(['relevance', 'date', 'popular', 'distance'] as const).map((s) => ({ id: s === 'relevance' ? undefined : s, label: sortLabels[s] }))}
              onChoose={(sort) => {
                if (sort === 'distance') locate();
                set({ sort });
                setPanel(null);
              }}
            />
          </Sheet>
          <Sheet open={panel === 'dates'} onClose={() => setPanel(null)} title={t('discovery.filters.dateRange')}>
            <DateRangeForm
              key={`${filters.from ?? ''}-${filters.to ?? ''}-${panel}`}
              from={filters.from}
              to={filters.to}
              timezone={timezone}
              onApply={(from, to) => {
                onChange(patchFilters(filters, { from, to, when: undefined }));
                setPanel(null);
              }}
            />
          </Sheet>
        </>
      ) : null}
    </div>
  );
}

/** "Free" or "Under ₹500". */
export function priceLabel(value: PriceFilter, currency: string, locale: Lang, t: ReturnType<typeof useI18n>['t']): string {
  return value === 'free' ? t('discovery.filters.free') : t('discovery.filters.under', { amount: formatAmount(Number(value), currency, locale) });
}

/** "3 Jan – 5 Jan"; an open end shows as an ellipsis. */
export function rangeLabel({ from, to }: Pick<DiscoveryFilters, 'from' | 'to'>, locale: Lang): string {
  const short = (key: string | undefined) => {
    if (!key) return '…';
    const p = dayParts(key, locale);
    return `${p.day} ${p.month}`;
  };
  return `${short(from)} – ${short(to)}`;
}

export function PriceOptions({ value, currency, onChoose }: { value: PriceFilter | undefined; currency: string; onChoose: (value: PriceFilter | undefined) => void }) {
  const { t, locale } = useI18n();
  return (
    <Options
      value={value}
      options={[{ id: undefined, label: t('discovery.filters.anyPrice') }, ...PRICE_FILTERS.map((p) => ({ id: p, label: priceLabel(p, currency, locale, t) }))]}
      onChoose={onChoose}
    />
  );
}

function Options<T extends string>({ value, options, onChoose }: { value: T | undefined; options: { id: T | undefined; label: string }[]; onChoose: (id: T | undefined) => void }) {
  return (
    <ul className="stagger flex flex-col gap-1 pb-2">
      {options.map((option) => {
        const active = option.id === value;
        return (
          <li key={option.id ?? 'any'}>
            <button
              type="button"
              aria-current={active ? 'true' : undefined}
              onClick={() => {
                haptic('light');
                onChoose(option.id);
              }}
              className={cn('press flex min-h-14 w-full items-center justify-between gap-3 rounded-control px-4 text-start text-body font-bold', active ? 'bg-accent-soft' : 'hover:bg-sunken')}
            >
              {option.label}
              {active ? <Check size={20} aria-hidden="true" /> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function DateRangeForm({ from, to, timezone, onApply }: { from?: string; to?: string; timezone: string; onApply: (from?: string, to?: string) => void }) {
  const { t } = useI18n();
  const bounds = datePickerBounds(timezone);
  const [start, setStart] = useState(from ?? '');
  const [end, setEnd] = useState(to ?? '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    let a = start || undefined;
    let b = end || undefined;
    if (a && b && b < a) [a, b] = [b, a];
    onApply(a, b);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 pb-2">
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('discovery.filters.from')}>
          <TextInput type="date" value={start} min={bounds.min} max={bounds.max} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label={t('discovery.filters.to')}>
          <TextInput type="date" value={end} min={start || bounds.min} max={bounds.max} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="lg"
          onClick={() => {
            setStart('');
            setEnd('');
            onApply(undefined, undefined);
          }}
        >
          {t('discovery.filters.reset')}
        </Button>
        <Button type="submit" size="lg" full disabled={!start && !end}>
          {t('discovery.filters.apply')}
        </Button>
      </div>
    </form>
  );
}
