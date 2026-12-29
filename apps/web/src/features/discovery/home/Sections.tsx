'use client';

import type { CategoryChip, CollectionRef, HomeSection } from '@irl/shared';
import Link from 'next/link';
import { EventCard, EventHeroContent, EventHeroMedia } from '@/components/cards/EventCard';
import { GoingPlanCard, HangoutCard, VenueCard } from '@/components/cards/PlaceCards';
import { CommunityCard, PlanCard } from '@/components/cards/SocialCards';
import { HeroCarousel } from '@/components/motion/HeroCarousel';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Rail } from '@/components/motion/Rail';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { prefersDarkText } from '@/lib/color';
import { seeAllHref } from './links';

const EVENT_WIDTH = 'w-[78%] max-w-[320px] sm:w-[300px]';
const PLACE_WIDTH = 'w-[72%] max-w-[300px] sm:w-[280px]';

function CategoryChips({ items, city }: { items: CategoryChip[]; city: string }) {
  const { t } = useI18n();
  return (
    <Rail label={t('explore.categories')} gap={8} stagger={false}>
      {items.map((c) => (
        <Link key={c.id} href={`/${city}/events/c/${encodeURIComponent(c.id)}`} className="press inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-raised py-1.5 pe-4 ps-1.5 text-meta font-extrabold shadow-card hover:bg-sunken">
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
    <TransitionLink href={`/collections/${collection.id}`} sharedId={collection.id} className="press relative block overflow-hidden rounded-card shadow-card">
      <Img image={collection.cover} sizes="300px" ratio={4 / 3} vtCover fallback={<PlaceArt seed={collection.id} icon="sparkles" className="absolute inset-0" />}>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-scrim to-transparent p-4 pt-12 text-on-dark">
          <h3 className="line-clamp-2 text-event-title">{collection.title}</h3>
          {collection.subtitle ? <p className="line-clamp-1 text-secondary opacity-85">{collection.subtitle}</p> : null}
        </div>
      </Img>
    </TransitionLink>
  );
}

/** One server-defined home section: hero, rails and lists of events, places, going plans, communities, plans and collections. */
export function SectionView({ section, first, city }: { section: HomeSection; first: boolean; city: string }) {
  const { t } = useI18n();
  const header = <SectionHeader title={section.title} subtitle={section.subtitle} seeAllHref={seeAllHref(section.seeAll)} seeAllLabel={t('common.seeAll')} />;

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
            <ul className="stagger grid grid-cols-1 gap-3 md:grid-cols-2">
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
          <CategoryChips items={section.items} city={city} />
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
