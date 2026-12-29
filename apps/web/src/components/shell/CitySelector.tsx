'use client';

import { ApiError, type City } from '@irl/shared';
import { Check, ChevronDown, MapPin } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState, type FormEvent } from 'react';
import { cityDisplayName, useCity, useMeta } from '@/components/providers/MetaProvider';
import { Button } from '@/components/ui/Button';
import { Field, isValidEmail, TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';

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

function CityList({ onClose }: { onClose: () => void }) {
  const { t, locale } = useI18n();
  const { city, cities, setCity } = useCity();
  const { degraded } = useMeta();
  const [waitlist, setWaitlist] = useState<string | null>(null);
  const live = cities.filter((c) => c.status === 'live');
  const soon = cities.filter((c) => c.status === 'coming_soon');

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
          className={cn('press flex min-h-14 w-full items-center gap-3 rounded-control px-3 text-start transition-colors hover:bg-sunken', active && 'bg-accent-soft')}
        >
          <MapPin size={20} aria-hidden="true" className={enabled ? 'text-fg' : 'text-fg-3'} />
          <span className="flex-1">
            <span className="block text-body font-bold leading-tight">{name}</span>
            {locale === 'en' && c.nameLocal && c.nameLocal !== name ? <span className="block text-caption text-fg-3">{c.nameLocal}</span> : null}
          </span>
          {active ? <Check size={20} aria-hidden="true" /> : null}
          {!enabled ? <span className="text-caption font-bold text-fg-3">{t('city.comingSoon')}</span> : null}
        </button>
        {!enabled && waitlist === c.slug ? <Waitlist city={c} onDone={() => setWaitlist(null)} /> : null}
      </li>
    );
  };

  return (
    <div className="pb-2">
      {degraded ? <p className="mb-3 rounded-control bg-sunken px-3 py-2 text-caption text-fg-2">{t('city.unavailable', { city: cityDisplayName(city, locale) })}</p> : null}
      <p className="px-3 pb-1 text-label text-fg-3">{t('city.live')}</p>
      <ul className="stagger">{live.map((c) => row(c, true))}</ul>
      {soon.length > 0 ? (
        <>
          <p className="px-3 pb-1 pt-4 text-label text-fg-3">{t('city.comingSoon')}</p>
          <ul>{soon.map((c) => row(c, false))}</ul>
        </>
      ) : null}
    </div>
  );
}

/** Header button showing the current city; opens a sheet that lists the eight launch metros first, then coming-soon cities with a waitlist. */
export function CitySelector({ className }: { className?: string }) {
  const { t, locale } = useI18n();
  const { city } = useCity();
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t('city.label')}: ${cityDisplayName(city, locale)}. ${t('city.choose')}`}
        onClick={() => {
          setEverOpened(true);
          setOpen(true);
        }}
        onPointerEnter={() => void import('@/components/motion/Sheet')}
        className={cn('press inline-flex min-h-11 max-w-[11rem] items-center gap-1.5 rounded-full bg-raised px-3 text-meta font-extrabold shadow-card hover:bg-sunken', className)}
      >
        <MapPin size={16} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{cityDisplayName(city, locale)}</span>
        <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-fg-3" />
      </button>
      {everOpened ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={t('city.choose')} snapPoints={[0.62, 0.92]} initialSnap={0}>
          <CityList onClose={() => setOpen(false)} />
        </Sheet>
      ) : null}
    </>
  );
}
