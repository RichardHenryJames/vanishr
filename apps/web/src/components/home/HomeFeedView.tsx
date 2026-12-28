'use client';

import type { CategoryChip, CollectionRef, HomeFeed, HomeSection } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { LocateFixed, X } from 'lucide-react';
import Link from 'next/link';
import { EventCard, EventHeroContent, EventHeroMedia } from '@/components/cards/EventCard';
import { GoingPlanCard, HangoutCard, VenueCard } from '@/components/cards/PlaceCards';
import { CommunityCard, PlanCard } from '@/components/cards/SocialCards';
import { HeroCarousel } from '@/components/motion/HeroCarousel';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Rail } from '@/components/motion/Rail';
import { useCity } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Badge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { prefersDarkText } from '@/lib/color';
import { useNearMe } from '@/lib/hooks/useNearMe';

const EVENT_WIDTH = 'w-[78%] max-w-[320px] sm:w-[300px]';
const PLACE_WIDTH = 'w-[72%] max-w-[300px] sm:w-[280px]';

/** "See all" links go only to pages that exist; the API may name paths the web app does not have yet. */
export function seeAllHref(path: string | null): string | null {
  return path && /^\/explore(\?.*)?$/.test(path) ? path : null;
}

function CategoryChips({ items }: { items: CategoryChip[] }) {
  const { t } = useI18n();
  return (
    <Rail label={t('explore.categories')} gap={8} stagger={false}>
      {items.map((c) => (
        <Link key={c.id} href={`/explore?category=${encodeURIComponent(c.id)}`} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-raised py-1.5 pe-4 ps-1.5 text-meta font-extrabold shadow-card hover:bg-sunken">
          <span className={cn('flex h-8 w-8 items-center justify-center rounded-full', prefersDarkText(c.color) ? 'text-on-accent' : 'text-on-dark')} style={{ backgroundColor: c.color }}>
            <ApiIcon name={c.icon} size={16} />
          </span>
          {c.name}
        </Link>
      ))}
    </Rail>
  );
}

function CollectionCard({ collection }: { collection: CollectionRef }) {
  return (
    <article className="relative overflow-hidden rounded-card shadow-card">
      <Img image={collection.cover} sizes="300px" ratio={4 / 3} fallback={<PlaceArt seed={collection.id} icon="sparkles" className="absolute inset-0" />}>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-scrim to-transparent p-4 pt-12 text-on-dark">
          <h3 className="line-clamp-2 text-event-title">{collection.title}</h3>
          {collection.subtitle ? <p className="line-clamp-1 text-secondary opacity-85">{collection.subtitle}</p> : null}
        </div>
      </Img>
    </article>
  );
}

function SectionView({ section, first }: { section: HomeSection; first: boolean }) {
  const { t } = useI18n();
  const href = seeAllHref(section.seeAll);
  const header = <SectionHeader title={section.title} subtitle={section.subtitle} seeAllHref={href} seeAllLabel={t('common.seeAll')} />;

  switch (section.kind) {
    case 'events':
      if (section.layout === 'hero') {
        return (
          <section aria-label={section.title} className="-mx-4 md:mx-0">
            <HeroCarousel
              items={section.items}
              label={section.title || t('a11y.carousel')}
              getKey={(e) => e.id}
              renderMedia={(e, i) => <EventHeroMedia event={e} priority={first && i === 0} />}
              renderContent={(e) => <EventHeroContent event={e} />}
            />
          </section>
        );
      }
      if (section.layout === 'list') {
        return (
          <section>
            {header}
            <ul className="stagger grid gap-3 md:grid-cols-2">
              {section.items.map((e) => (
                <li key={e.id}>
                  <EventCard event={e} variant="compact" />
                </li>
              ))}
            </ul>
          </section>
        );
      }
      return (
        <section>
          {header}
          <Rail label={section.title} itemClassName={EVENT_WIDTH}>
            {section.items.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </Rail>
        </section>
      );
    case 'hangouts':
      return (
        <section>
          {header}
          <Rail label={section.title} itemClassName={PLACE_WIDTH}>
            {section.items.map((h) => (
              <HangoutCard key={h.id} hangout={h} />
            ))}
          </Rail>
        </section>
      );
    case 'going':
      return (
        <section>
          {header}
          <Rail label={section.title} itemClassName={EVENT_WIDTH}>
            {section.items.map((g) => (
              <GoingPlanCard key={`${g.venue.id}-${g.entry.date}`} plan={g} />
            ))}
          </Rail>
        </section>
      );
    case 'venues':
      return (
        <section>
          {header}
          <Rail label={section.title} itemClassName={PLACE_WIDTH}>
            {section.items.map((v) => (
              <VenueCard key={v.id} venue={v} />
            ))}
          </Rail>
        </section>
      );
    case 'communities':
      return (
        <section>
          {header}
          <Rail label={section.title} itemClassName={PLACE_WIDTH}>
            {section.items.map((c) => (
              <CommunityCard key={c.id} community={c} />
            ))}
          </Rail>
        </section>
      );
    case 'plans':
      return (
        <section>
          {header}
          <Rail label={section.title} itemClassName={PLACE_WIDTH}>
            {section.items.map((p) => (
              <PlanCard key={p.id} plan={p} />
            ))}
          </Rail>
        </section>
      );
    case 'categories':
      return (
        <section>
          {header}
          <CategoryChips items={section.items} />
        </section>
      );
    case 'collections':
      return (
        <section>
          {header}
          <Rail label={section.title} itemClassName={PLACE_WIDTH}>
            {section.items.map((c) => (
              <CollectionCard key={c.id} collection={c} />
            ))}
          </Rail>
        </section>
      );
  }
}

/**
 * The home feed. Server data renders first (fast, cacheable, indexable); tapping "Near me" asks the browser for a position once,
 * keeps it in memory and swaps in the same feed ranked by distance.
 */
export function HomeFeedView({ initial }: { initial: HomeFeed }) {
  const { t } = useI18n();
  const { city } = useCity();
  const { status: auth, user } = useSession();
  const near = useNearMe();
  const nearby = useQuery({
    queryKey: ['home', city.slug, near.coords?.lat, near.coords?.lng],
    queryFn: () => browserApi().home(city.slug, near.coords ?? undefined),
    enabled: near.status === 'on' && near.coords !== null,
    staleTime: 60_000,
  });
  const feed = near.status === 'on' && nearby.data ? nearby.data : initial;
  const sections = feed.sections.filter((s) => s.items.length > 0);
  const heroFirst = sections[0]?.kind === 'events' && sections[0].layout === 'hero';

  return (
    <div className="flex flex-col gap-8 md:gap-10">
      <h1 className="sr-only">{t('home.heroTitle', { city: city.name })}</h1>

      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        {near.status === 'on' ? (
          <button type="button" onClick={near.clear} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 text-meta font-extrabold text-on-accent">
            <LocateFixed size={16} aria-hidden="true" />
            {t('home.nearMeOn')}
            <X size={16} aria-label={t('home.nearMeOff')} />
          </button>
        ) : (
          <button type="button" onClick={near.request} disabled={near.status === 'locating'} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-raised px-4 text-meta font-extrabold shadow-card hover:bg-sunken disabled:opacity-60">
            <LocateFixed size={16} aria-hidden="true" />
            {t('home.nearMe')}
          </button>
        )}
        {user && auth === 'authenticated' ? <span className="text-secondary font-bold text-fg-2">{t('home.welcomeBack', { name: user.displayName.split(' ')[0] ?? user.displayName })}</span> : null}
        {near.status === 'denied' || near.status === 'unavailable' ? <span className="text-caption text-fg-2">{t('home.nearMeDenied')}</span> : null}
        {feed.curatedOnly ? <Badge tone="accent">{t('home.sectionCurated')}</Badge> : null}
      </div>
      {feed.curatedOnly ? <p className="-mt-4 text-secondary text-fg-2">{t('home.curatedNote')}</p> : null}

      {sections.length === 0 ? (
        <EmptyState art="no-events" title={t('home.emptyTitle', { city: city.name })} body={t('home.emptyBody')} action={<LinkButton href="/explore">{t('nav.explore')}</LinkButton>} />
      ) : (
        sections.map((section, i) => (
          <div key={section.id} className={cn(i === 0 && heroFirst && '-mt-4 md:mt-0')}>
            <SectionView section={section} first={i === 0} />
          </div>
        ))
      )}

      {auth === 'anonymous' ? (
        <section className="rounded-xl bg-inverse p-6 text-inverse-fg md:p-8">
          <h2 className="text-headline">{t('home.signedOutTitle')}</h2>
          <p className="mt-2 max-w-xl text-body opacity-80">{t('home.signedOutBody')}</p>
          <LinkButton href="/sign-in" size="lg" className="mt-4">
            {t('home.signUp')}
          </LinkButton>
        </section>
      ) : null}
    </div>
  );
}
