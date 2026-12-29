'use client';

import type { City, HomeFeed } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Loader2, LocateFixed, Map as MapIcon, Sparkles, Trees, X } from 'lucide-react';
import Link from 'next/link';
import { useMeta, useLocalName } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { useNearMe } from '@/lib/hooks/useNearMe';
import { cityLabel, MAIN_PLACE_TYPES, typePlural } from '../content/names';
import { LEGAL_LINKS, SiteFooter } from '../shared/SiteFooter';
import { SectionView } from './Sections';

interface HomeScreenProps {
  initial: HomeFeed;
  /** `city` is the `/[city]` landing page: a visible heading with its own introduction. */
  variant: 'home' | 'city';
  intro?: string;
}

function CityHeader({ city, intro }: { city: City; intro?: string }) {
  const { t, locale } = useI18n();
  return (
    <header className="relative isolate overflow-hidden rounded-xl bg-inverse p-6 text-inverse-fg md:p-10">
      <div aria-hidden="true" className="pointer-events-none absolute -end-16 -top-24 -z-10 h-72 w-72 rounded-full bg-violet/40 blur-3xl" style={{ animation: 'drift 16s ease-in-out infinite' }} />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 start-10 -z-10 h-56 w-56 rounded-full bg-accent/30 blur-3xl" style={{ animation: 'drift 20s ease-in-out infinite reverse' }} />
      <p className="inline-block rounded-full bg-accent px-3 py-1 text-label text-on-accent">{t('discovery.city.eyebrow')}</p>
      <h1 className="mt-3 text-headline md:text-display">{t('discovery.city.heading', { city: cityLabel(city, locale) })}</h1>
      {intro ? <p className="mt-3 max-w-2xl text-body opacity-85">{intro}</p> : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <LinkButton href={`/${city.slug}/events`} leading={<CalendarDays size={18} aria-hidden="true" />}>
          {t('discovery.city.eventsCta')}
        </LinkButton>
        <LinkButton href={`/${city.slug}/places`} variant="secondary" leading={<Trees size={18} aria-hidden="true" />}>
          {t('discovery.city.placesCta')}
        </LinkButton>
        <Link href="/map" className="press inline-flex min-h-11 items-center gap-2 rounded-control px-4 text-button font-bold hover:bg-inverse-fg/10">
          <MapIcon size={18} aria-hidden="true" />
          {t('discovery.city.mapCta')}
        </Link>
      </div>
    </header>
  );
}

/** Desktop only: quick ways into the day, the map, places and interests. */
function RightRail({ city }: { city: City }) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  const localName = useLocalName();
  const panel = 'rounded-card bg-raised p-4 shadow-card';
  const quick = 'press flex min-h-11 items-center justify-between gap-2 rounded-control px-2 text-secondary font-extrabold hover:bg-sunken';
  const events = `/${city.slug}/events`;
  return (
    <aside className="hidden xl:block" aria-label={t('discovery.home.rightRail')}>
      <div className="sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col gap-4 overflow-y-auto pb-4 [scrollbar-width:thin]">
        <section className={panel}>
          <h2 className="mb-1 text-subsection">{t('discovery.home.today')}</h2>
          <ul>
            {(
              [
                [`${events}?when=today`, t('discovery.filters.today')],
                [`${events}?when=tomorrow`, t('discovery.filters.tomorrow')],
                [`${events}?when=weekend`, t('discovery.filters.weekend')],
                [`${events}?price=free`, t('discovery.filters.free')],
              ] as const
            ).map(([href, label]) => (
              <li key={href}>
                <Link href={href} className={quick}>
                  {label}
                  <ArrowRight size={16} aria-hidden="true" className="text-fg-3 rtl:rotate-180" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <Link href="/map" className="press group relative isolate overflow-hidden rounded-card bg-violet-soft p-4 shadow-card">
          <span aria-hidden="true" className="absolute inset-0 -z-10 opacity-40 [background-image:linear-gradient(var(--color-line-strong)_1px,transparent_1px),linear-gradient(90deg,var(--color-line-strong)_1px,transparent_1px)] [background-size:28px_28px]" />
          <span aria-hidden="true" className="float-slow mb-6 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-on-accent shadow-raised">
            <MapIcon size={22} />
          </span>
          <span className="block text-subsection">{t('discovery.home.browseMap')}</span>
          <span className="block text-secondary text-fg-2">{t('discovery.home.browseMapHint')}</span>
        </Link>

        {meta.venueTypes.length > 0 ? (
          <section className={panel}>
            <h2 className="mb-2 text-subsection">{t('discovery.home.popularPlaces')}</h2>
            <ul className="flex flex-wrap gap-2">
              {MAIN_PLACE_TYPES.slice(0, 8)
                .map((id) => meta.venueTypes.find((v) => v.id === id))
                .filter((v) => v !== undefined)
                .map((v) => (
                  <li key={v.id}>
                    <Link href={`/${city.slug}/places?type=${v.id}`} className="press inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sunken px-3 text-caption font-extrabold hover:bg-line">
                      <ApiIcon name={v.icon} size={13} />
                      {typePlural(v.id, locale, v.names[locale])}
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ) : null}

        {meta.categories.length > 0 ? (
          <section className={panel}>
            <h2 className="mb-1 text-subsection">{t('discovery.home.categories')}</h2>
            <ul>
              {meta.categories.slice(0, 7).map((c) => (
                <li key={c.id}>
                  <Link href={`/${city.slug}/events/c/${c.id}`} className={cn(quick, 'justify-start')}>
                    <ApiIcon name={c.icon} size={16} />
                    {localName(c.names)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <ul className="flex flex-wrap gap-x-3 px-1">
          {LEGAL_LINKS.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="inline-flex min-h-8 items-center text-caption font-semibold text-fg-3 hover:text-fg hover:underline">
                {t(item.key)}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

/**
 * The home feed. Server data renders first (fast, cacheable, indexable); tapping "Near me" asks the browser for a position once,
 * keeps it in memory and swaps in the same feed ranked by distance.
 */
export function HomeScreen({ initial, variant, intro }: HomeScreenProps) {
  const { t, locale } = useI18n();
  const { status: auth, user } = useSession();
  const near = useNearMe();
  const city = initial.city;
  const nearby = useQuery({
    queryKey: ['home', city.slug, near.coords?.lat, near.coords?.lng],
    queryFn: () => browserApi().home(city.slug, near.coords ?? undefined),
    enabled: near.status === 'on' && near.coords !== null,
    staleTime: 60_000,
  });
  const feed = near.status === 'on' && nearby.data?.city.slug === city.slug ? nearby.data : initial;
  const sections = feed.sections.filter((s) => s.items.length > 0);
  const heroFirst = sections[0]?.kind === 'events' && sections[0].layout === 'hero';
  const loadingNear = near.status === 'locating' || (near.status === 'on' && nearby.isFetching);

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2" aria-live="polite">
      {near.status === 'on' ? (
        <button type="button" onClick={near.clear} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 text-meta font-extrabold text-on-accent">
          {loadingNear ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <LocateFixed size={16} aria-hidden="true" />}
          {t('home.nearMeOn')}
          <X size={16} aria-hidden="true" />
          <span className="sr-only">{t('home.nearMeOff')}</span>
        </button>
      ) : (
        <button type="button" onClick={near.request} disabled={near.status === 'locating'} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-raised px-4 text-meta font-extrabold shadow-card hover:bg-sunken disabled:opacity-60">
          {loadingNear ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <LocateFixed size={16} aria-hidden="true" />}
          {t('home.nearMe')}
        </button>
      )}
      {variant === 'home' ? (
        <Link href={`/${city.slug}`} className="press inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-meta font-extrabold text-fg hover:bg-sunken">
          {t('discovery.home.cityGuide', { city: cityLabel(city, locale) })}
          <ArrowRight size={14} aria-hidden="true" className="rtl:rotate-180" />
        </Link>
      ) : null}
      {user && auth === 'authenticated' ? <span className="text-secondary font-bold text-fg-2">{t('home.welcomeBack', { name: user.displayName.split(' ')[0] ?? user.displayName })}</span> : null}
      {near.status === 'denied' || near.status === 'unavailable' || (near.status === 'on' && nearby.isError) ? <span className="text-caption text-fg-2">{t('home.nearMeDenied')}</span> : null}
    </div>
  );

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_var(--irl-right-rail)] xl:gap-8">
      <div className="flex min-w-0 flex-col gap-8 md:gap-10">
        {variant === 'city' ? <CityHeader city={city} intro={intro} /> : <h1 className="sr-only">{t('home.heroTitle', { city: cityLabel(city, locale) })}</h1>}
        {toolbar}

        {feed.curatedOnly ? (
          <div className="reveal -mt-4 flex items-start gap-3 rounded-card bg-accent-soft p-4">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
              <Sparkles size={18} />
            </span>
            <div>
              <p className="text-body font-extrabold">{t('home.sectionCurated')}</p>
              <p className="text-secondary text-fg-2">{t('home.curatedNote')}</p>
            </div>
          </div>
        ) : null}

        <div className={cn('flex flex-col gap-8 md:gap-10 transition-opacity duration-300', loadingNear && near.status === 'on' && 'opacity-60')} aria-busy={loadingNear}>
          {sections.length === 0 ? (
            <EmptyState
              art="no-events"
              title={t('home.emptyTitle', { city: cityLabel(city, locale) })}
              body={t('home.emptyBody')}
              action={<LinkButton href={`/${city.slug}/places`}>{t('discovery.city.placesCta')}</LinkButton>}
            />
          ) : (
            sections.map((section, i) => (
              <div key={section.id} className={cn(i === 0 && heroFirst && variant === 'home' && !feed.curatedOnly && '-mt-4 md:mt-0')}>
                <SectionView section={section} first={i === 0} city={city.slug} />
              </div>
            ))
          )}
        </div>

        {auth === 'anonymous' ? (
          <section className="relative isolate overflow-hidden rounded-xl bg-inverse p-6 text-inverse-fg md:p-8">
            <div aria-hidden="true" className="pointer-events-none absolute -end-10 -top-16 -z-10 h-48 w-48 rounded-full bg-violet/40 blur-3xl" />
            <h2 className="text-headline">{t('home.signedOutTitle')}</h2>
            <p className="mt-2 max-w-xl text-body opacity-80">{t('home.signedOutBody')}</p>
            <LinkButton href="/sign-in" size="lg" className="mt-4">
              {t('home.signUp')}
            </LinkButton>
          </section>
        ) : null}

        <SiteFooter />
      </div>
      <RightRail city={city} />
    </div>
  );
}
