'use client';

import { composeHome, momentOf, type City, type HomeBlock, type HomeFeed } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { Loader2, LocateFixed, Map as MapIcon, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { Rail } from '@/components/motion/Rail';
import { useCityOptions } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { dayParts, todayKey } from '@/lib/dates';
import { useNearMe } from '@/lib/hooks/useNearMe';
import { cityLabel, MAIN_PLACE_TYPES, typePlural } from '../content/names';
import { SiteFooter } from '../shared/SiteFooter';
import { CategoryTiles } from './CategoryTiles';
import { EventTicket } from './EventTicket';
import { seeAllHref } from './links';
import { PlaceRows, TabbedPlaces } from './PlaceList';
import { SectionView } from './Sections';
import { EventPhotoCard, PlacePhotoCard, Spotlight } from './Spotlight';
import { SurpriseMe } from './SurpriseMe';

interface HomeScreenProps {
  initial: HomeFeed;
  /** `city` is the `/[city]` landing page, which adds its own introduction under the title. */
  variant: 'home' | 'city';
  intro?: string;
  /** This visit's feed rotation, kept for the near-me request. */
  rotation?: number;
}

const chip = 'press inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-raised px-3.5 text-meta font-extrabold shadow-card hover:bg-sunken';
const PHOTO_ITEM = 'aspect-[3/4] w-[62%] max-w-[240px] sm:w-[230px]';
// Phones are told a smaller width so these cards use the 480px copy (sharp at this size) instead of the 960px one.
const RAIL_SIZES = '(max-width: 640px) 160px, 240px';

/** One composed block: a rail of photo cards, tabbed or plain place lists, or a server section with its own card. */
function BlockView({ block, timezone }: { block: HomeBlock; timezone: string }) {
  const { t } = useI18n();
  switch (block.type) {
    case 'ideas':
    case 'photos':
      return (
        <section>
          <SectionHeader title={block.title} seeAllHref={seeAllHref(block.seeAll)} seeAllLabel={t('common.seeAll')} />
          <Rail label={block.title} itemClassName={PHOTO_ITEM}>
            {block.type === 'ideas'
              ? block.events.map((e) => <EventPhotoCard key={e.id} event={e} sizes={RAIL_SIZES} />)
              : block.places.map((p) => <PlacePhotoCard key={p.id} place={p} sizes={RAIL_SIZES} />)}
          </Rail>
        </section>
      );
    case 'tabs':
      return <TabbedPlaces tabs={block.tabs} />;
    case 'rows':
      return (
        <section>
          <SectionHeader title={block.title} seeAllHref={seeAllHref(block.seeAll)} seeAllLabel={t('common.seeAll')} />
          <PlaceRows places={block.places} label={block.title} />
        </section>
      );
    case 'section':
      return <SectionView section={block.section} timezone={timezone} />;
  }
}

/** Desktop only: the map and the kinds of places. Time filters sit under the title and categories are in the feed. */
function RightRail({ city }: { city: City }) {
  const { t, locale } = useI18n();
  const { venueTypes } = useCityOptions(city.slug);
  return (
    <aside className="hidden xl:block" aria-label={t('discovery.home.rightRail')}>
      <div className="sticky top-20 flex flex-col gap-4">
        <Link href="/map" className="press group relative isolate overflow-hidden rounded-card bg-violet-soft p-4 shadow-card">
          <span aria-hidden="true" className="absolute inset-0 -z-10 opacity-40 [background-image:linear-gradient(var(--color-line-strong)_1px,transparent_1px),linear-gradient(90deg,var(--color-line-strong)_1px,transparent_1px)] [background-size:28px_28px]" />
          <span aria-hidden="true" className="float-slow mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-on-accent shadow-raised">
            <MapIcon size={20} />
          </span>
          <span className="block text-subsection">{t('discovery.home.browseMap')}</span>
          <span className="block text-secondary text-fg-2">{t('discovery.home.browseMapHint')}</span>
        </Link>

        {venueTypes.length > 0 ? (
          <section className="rounded-card bg-raised p-4 shadow-card">
            <h2 className="mb-2 text-subsection">{t('discovery.home.popularPlaces')}</h2>
            <ul className="flex flex-wrap gap-2">
              {MAIN_PLACE_TYPES.map((id) => venueTypes.find((v) => v.id === id))
                .filter((v) => v !== undefined)
                .slice(0, 8)
                .map((v) => (
                  <li key={v.id}>
                    <Link prefetch={false} href={`/${city.slug}/places?type=${v.id}`} className="press inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sunken px-3 text-caption font-extrabold hover:bg-line">
                      <ApiIcon name={v.icon} size={13} />
                      {typePlural(v.id, locale, v.names[locale])}
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ) : null}
      </div>
    </aside>
  );
}

/**
 * The home feed. Server data renders first (fast, cacheable, indexable); tapping "Near me" asks the browser for a position once,
 * keeps it in memory and swaps in the same feed ranked by distance. The sections are laid out by `composeHome`: photos lead,
 * each thing appears once, and places without a photo of their own are short lists.
 */
export function HomeScreen({ initial, variant, intro, rotation }: HomeScreenProps) {
  const { t, locale } = useI18n();
  const { status: auth, user } = useSession();
  const near = useNearMe();
  const city = initial.city;
  const cityName = cityLabel(city, locale);
  const nearby = useQuery({
    queryKey: ['home', city.slug, near.coords?.lat, near.coords?.lng, rotation],
    queryFn: () => browserApi().home(city.slug, near.coords ?? undefined, rotation),
    enabled: near.status === 'on' && near.coords !== null,
    staleTime: 60_000,
  });
  const feed = near.status === 'on' && nearby.data?.city.slug === city.slug ? nearby.data : initial;
  const home = useMemo(() => composeHome(feed.sections), [feed]);
  const offeredHere = new Set(useCityOptions(city.slug).categories.map((c) => c.id));
  const tiles = home.categories.filter((c) => offeredHere.has(c.id));
  const empty = home.spotlight.length === 0 && home.soon.length === 0 && home.blocks.length === 0;
  const loadingNear = near.status === 'locating' || (near.status === 'on' && nearby.isFetching);
  const events = `/${city.slug}/events`;

  // The feed's own timestamp, so server and browser agree on the date and the time of day.
  const now = new Date(initial.generatedAt);
  const today = dayParts(todayKey(city.timezone, now), locale);
  const dateLine = `${today.weekdayLong}, ${today.day} ${today.month}`;
  const eyebrow = user && auth === 'authenticated'
    ? t('home.welcomeBack', { name: user.displayName.split(' ')[0] ?? user.displayName })
    : variant === 'city'
      ? `${t('discovery.city.eyebrow')} · ${dateLine}`
      : dateLine;
  const heading = variant === 'city' ? t('discovery.city.heading', { city: cityName }) : t(`discovery.home.heading.${momentOf(city.timezone, now)}`, { city: cityName });

  const header = (
    <header className="flex flex-col gap-3">
      <div>
        <p className="text-label text-fg-3">{eyebrow}</p>
        <h1 className="mt-0.5 text-[28px] font-extrabold leading-8 tracking-tight md:text-headline">{heading}</h1>
      </div>
      <Rail label={t('discovery.home.today')} gap={8} stagger={false}>
        {near.status === 'on' ? (
          <button type="button" onClick={near.clear} className={cn(chip, 'bg-accent text-on-accent hover:bg-accent-press')}>
            {loadingNear ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <LocateFixed size={16} aria-hidden="true" />}
            {t('home.nearMeOn')}
            <X size={16} aria-hidden="true" />
            <span className="sr-only">{t('home.nearMeOff')}</span>
          </button>
        ) : (
          <button type="button" onClick={near.request} disabled={near.status === 'locating'} className={cn(chip, 'disabled:opacity-60')}>
            {loadingNear ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <LocateFixed size={16} aria-hidden="true" />}
            {t('home.nearMe')}
          </button>
        )}
        <SurpriseMe feed={feed} className={chip} />
        <Link prefetch={false} href={`${events}?when=today`} className={chip}>
          {t('discovery.filters.today')}
        </Link>
        <Link prefetch={false} href={`${events}?when=tomorrow`} className={chip}>
          {t('discovery.filters.tomorrow')}
        </Link>
        <Link prefetch={false} href={`${events}?when=weekend`} className={chip}>
          {t('discovery.filters.weekend')}
        </Link>
        <Link prefetch={false} href={`${events}?price=free`} className={chip}>
          {t('discovery.filters.free')}
        </Link>
        <Link prefetch={false} href="/map" className={cn(chip, 'xl:hidden')}>
          <MapIcon size={16} aria-hidden="true" />
          {t('discovery.city.mapCta')}
        </Link>
      </Rail>
      {near.status === 'denied' || near.status === 'unavailable' || (near.status === 'on' && nearby.isError) ? <p className="text-caption text-fg-2">{t('home.nearMeDenied')}</p> : null}
    </header>
  );

  return (
    <div className="flex min-w-0 flex-col gap-5 md:gap-6">
      {header}

      <div className={cn('transition-opacity duration-300', loadingNear && near.status === 'on' && 'opacity-60')} aria-busy={loadingNear} aria-live="polite">
        {empty ? (
          <EmptyState
            art="no-events"
            title={t('home.emptyTitle', { city: cityName })}
            body={t('home.emptyBody')}
            action={<LinkButton href={`/${city.slug}/places`}>{t('discovery.city.placesCta')}</LinkButton>}
          />
        ) : (
          <Spotlight spots={home.spotlight} label={t('discovery.home.spotlight')} />
        )}
      </div>

      <CategoryTiles items={tiles} city={city.slug} />

      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_var(--irl-right-rail)] xl:gap-8">
        <div className="flex min-w-0 flex-col gap-8 md:gap-10">
          {home.soon.length > 0 || !empty ? (
            <section>
              <SectionHeader
                title={home.soon.length > 0 ? t('discovery.home.comingUp') : t('discovery.home.startSomething')}
                seeAllHref={home.soon.length > 0 ? events : null}
                seeAllLabel={t('common.seeAll')}
              />
              <ul className="stagger grid grid-cols-1 gap-3 md:grid-cols-2">
                {home.soon.map((e) => (
                  <li key={e.id}>
                    <EventTicket event={e} />
                  </li>
                ))}
                {home.soon.length < 4 && (home.soon.length === 0 || home.soon.length % 2 === 1) ? (
                  <li>
                    <Link prefetch={false} href="/create?type=plan" className="press flex h-full items-center gap-3 rounded-[20px] border-2 border-dashed border-line-strong p-3 hover:bg-raised">
                      <span aria-hidden="true" className="flex h-[72px] w-[60px] shrink-0 items-center justify-center rounded-2xl bg-accent text-on-accent">
                        <Plus size={28} strokeWidth={2.4} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[16px] font-extrabold leading-6">{t('discovery.home.startPlan')}</span>
                        <span className="block text-meta text-fg-2">{t('discovery.home.startPlanHint')}</span>
                      </span>
                    </Link>
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}

          {home.blocks.map((block) => (
            <BlockView key={block.id} block={block} timezone={city.timezone} />
          ))}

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

          {variant === 'city' && intro ? (
            <section>
              <h2 className="text-subsection">{t('discovery.home.about', { city: cityName })}</h2>
              <p className="mt-1 max-w-2xl text-secondary text-fg-2">{intro}</p>
            </section>
          ) : null}

          <SiteFooter />
        </div>
        <RightRail city={city} />
      </div>
    </div>
  );
}
