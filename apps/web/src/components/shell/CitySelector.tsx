'use client';

import { ApiError, type City } from '@irl/shared';
import { Check, ChevronDown, Loader2, LocateFixed, MapPin, Search } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { cityDisplayName, useCity, useMeta } from '@/components/providers/MetaProvider';
import { Button } from '@/components/ui/Button';
import { Field, isValidEmail, TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { nearestCity } from '@/lib/nearest-city';

const Sheet = dynamic(() => import('@/components/motion/Sheet').then((m) => m.Sheet), { ssr: false });

/** Waitlist form for a coming-soon city. */
export function Waitlist({ city, onDone }: { city: City; onDone: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = cityDisplayName(city, locale);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isValidEmail(email)) return setError(t('auth.invalidEmail'));
    setError(null);
    setBusy(true);
    try {
      await browserApi().meta.joinWaitlist(city.slug, email.trim());
      toast({ tone: 'success', title: t('city.waitlistDone', { city: name }) });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429 ? t('auth.rateLimited') : t('city.waitlistError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-3 rounded-card bg-sunken p-4" noValidate>
      <p className="text-secondary text-fg-2">{t('city.comingSoonHint', { city: name })}</p>
      <Field label={t('city.emailLabel')} error={error}>
        <TextInput type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" loading={busy} loadingLabel={t('common.loading')}>
        {t('city.notifyMe')}
      </Button>
    </form>
  );
}

function CityList({ onClose, focusSearch }: { onClose: () => void; focusSearch?: boolean }) {
  const { t, locale } = useI18n();
  const { city, cities, setCity } = useCity();
  const { degraded } = useMeta();
  const [waitlist, setWaitlist] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const needle = query.trim().toLocaleLowerCase();
  const matches = (c: City) => !needle || [c.name, c.nameLocal, cityDisplayName(c, locale)].some((n) => n?.toLocaleLowerCase().includes(needle));
  const live = cities.filter((c) => c.status === 'live' && matches(c));
  const soon = cities.filter((c) => c.status === 'coming_soon' && matches(c));
  // Countries appear as headings only once there is more than one.
  const countries = [...new Set(cities.filter((c) => c.status === 'live').map((c) => c.countryCode))];
  const region = countries.length > 1 ? new Intl.DisplayNames([locale], { type: 'region' }) : null;
  const groups = region
    ? countries.map((code) => ({ key: code, label: region.of(code) ?? code, items: live.filter((c) => c.countryCode === code) })).filter((g) => g.items.length > 0)
    : [{ key: 'live', label: t('city.live'), items: live }];

  const locate = () => {
    if (!navigator.geolocation) return setNote(t('city.locationDenied'));
    setFinding(true);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setFinding(false);
        const found = nearestCity(cities, { lat: position.coords.latitude, lng: position.coords.longitude });
        if (found) {
          setCity(found.slug);
          onClose();
        } else setNote(t('city.noneNearby'));
      },
      () => {
        setFinding(false);
        setNote(t('city.locationDenied'));
      },
      { maximumAge: 600_000, timeout: 10_000 },
    );
  };

  const row = (c: City, enabled: boolean) => {
    const active = c.slug === city.slug && enabled;
    const name = cityDisplayName(c, locale);
    return (
      <li key={c.id}>
        <button
          type="button"
          aria-current={active ? 'true' : undefined}
          onClick={() => {
            if (enabled) {
              setCity(c.slug);
              onClose();
            } else setWaitlist((w) => (w === c.slug ? null : c.slug));
          }}
          className={cn('press flex min-h-12 w-full items-center gap-3 rounded-control px-3 text-start transition-colors hover:bg-sunken', active && 'bg-accent-soft')}
        >
          <MapPin size={18} aria-hidden="true" className={enabled ? 'text-fg' : 'text-fg-3'} />
          <span className="flex-1">
            <span className="block text-meta font-bold leading-tight">{name}</span>
            {locale === 'en' && c.nameLocal && c.nameLocal !== name ? <span className="block text-caption text-fg-3">{c.nameLocal}</span> : null}
          </span>
          {active ? <Check size={18} aria-hidden="true" /> : null}
          {!enabled ? <span className="text-caption font-bold text-fg-3">{t('city.comingSoon')}</span> : null}
        </button>
        {!enabled && waitlist === c.slug ? <Waitlist city={c} onDone={() => setWaitlist(null)} /> : null}
      </li>
    );
  };

  return (
    <div className="pb-2">
      {degraded ? <p className="mb-3 rounded-control bg-sunken px-3 py-2 text-caption text-fg-2">{t('city.unavailable', { city: cityDisplayName(city, locale) })}</p> : null}
      <div className="relative mb-1">
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-3" />
        <TextInput type="search" autoFocus={focusSearch} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('city.search')} aria-label={t('city.search')} className="!ps-9" />
      </div>
      <button type="button" onClick={locate} disabled={finding} className="press flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-meta font-extrabold hover:bg-sunken disabled:opacity-60">
        {finding ? <Loader2 size={18} aria-hidden="true" className="animate-spin" /> : <LocateFixed size={18} aria-hidden="true" />}
        {finding ? t('city.locating') : t('city.useLocation')}
      </button>
      {note ? (
        <p role="status" className="px-3 pb-1 text-caption text-fg-2">
          {note}
        </p>
      ) : null}
      {groups.map((group) => (
        <div key={group.key}>
          <p className="px-3 pb-1 pt-2 text-label text-fg-3">{group.label}</p>
          <ul>{group.items.map((c) => row(c, true))}</ul>
        </div>
      ))}
      {soon.length > 0 ? (
        <>
          <p className="px-3 pb-1 pt-4 text-label text-fg-3">{t('city.comingSoon')}</p>
          <ul>{soon.map((c) => row(c, false))}</ul>
        </>
      ) : null}
      {needle && live.length + soon.length === 0 ? <p className="px-3 py-3 text-secondary text-fg-2">{t('city.noMatch', { q: query.trim() })}</p> : null}
    </div>
  );
}

const WIDE = '(min-width: 640px)';
function subscribeWide(onChange: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/** Header button showing the current city: a dropdown under the button from 640 px, a bottom sheet on phones. */
export function CitySelector({ className }: { className?: string }) {
  const { t, locale } = useI18n();
  const { city } = useCity();
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);

  useEffect(() => {
    if (!open || !wide) return;
    const outside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, wide, close]);

  return (
    <>
      <div ref={wrapper} className="relative">
        <button
          ref={button}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${t('city.label')}: ${cityDisplayName(city, locale)}. ${t('city.choose')}`}
          onClick={() => {
            setEverOpened(true);
            setOpen((v) => !v);
          }}
          onPointerEnter={() => void import('@/components/motion/Sheet')}
          className={cn('press inline-flex min-h-11 max-w-[11rem] items-center gap-1.5 rounded-full bg-raised px-3 text-meta font-extrabold shadow-card hover:bg-sunken', className)}
        >
          <MapPin size={16} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{cityDisplayName(city, locale)}</span>
          <ChevronDown size={16} aria-hidden="true" className={cn('shrink-0 text-fg-3 transition-transform', open && 'rotate-180')} />
        </button>
        {wide && open ? (
          <div role="dialog" aria-label={t('city.choose')} className="absolute start-0 top-[calc(100%+0.5rem)] z-50 max-h-[min(34rem,calc(100dvh-6rem))] w-[22rem] overflow-y-auto overscroll-contain rounded-card border border-line bg-raised p-2 shadow-raised">
            <CityList onClose={close} focusSearch />
          </div>
        ) : null}
      </div>
      {!wide && everOpened ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={t('city.choose')} snapPoints={[0.62, 0.92]} initialSnap={0}>
          <CityList onClose={() => setOpen(false)} />
        </Sheet>
      ) : null}
    </>
  );
}
