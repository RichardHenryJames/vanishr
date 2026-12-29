'use client';

import type { CollectionDetail, CollectionItem } from '@irl/shared';
import { EventCard } from '@/components/cards/EventCard';
import { VenueCard } from '@/components/cards/PlaceCards';
import { CommunityCard } from '@/components/cards/SocialCards';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { sharedElementName } from '@/components/motion/ViewTransition';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useI18n } from '@/i18n/client';
import { BackButton } from '../shared/BackButton';
import { Breadcrumbs, type Crumb } from '../shared/Breadcrumbs';
import { ShareButton } from '../shared/ShareButton';

const itemId = (item: CollectionItem) => (item.type === 'event' ? item.event.id : item.type === 'venue' ? item.venue.id : item.community.id);

function ItemCard({ item, priority }: { item: CollectionItem; priority: boolean }) {
  if (item.type === 'event') return <EventCard event={item.event} priority={priority} />;
  if (item.type === 'venue') return <VenueCard venue={item.venue} priority={priority} />;
  return <CommunityCard community={item.community} />;
}

/** One curated list: its cover, what is in it, and the events, places and communities in the curator's order. */
export function CollectionScreen({ collection, cityName, breadcrumbs }: { collection: CollectionDetail; cityName: string; breadcrumbs: Crumb[] }) {
  const { t, tn } = useI18n();
  const count = (type: CollectionItem['type']) => collection.items.filter((i) => i.type === type).length;
  const summary = [
    count('event') ? tn('discovery.events.count', count('event')) : null,
    count('venue') ? tn('discovery.places.count', count('venue')) : null,
    count('community') ? tn('discovery.collection.communities', count('community')) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <article className="flex flex-col gap-6">
      <Breadcrumbs items={breadcrumbs} label={t('discovery.city.breadcrumbs')} />
      <header className="relative isolate -mt-3 flex min-h-64 flex-col justify-end overflow-hidden rounded-xl bg-inverse md:min-h-80">
        <Img
          image={collection.cover}
          sizes="(min-width: 1180px) 1180px, 100vw"
          ratio={0}
          priority
          viewTransitionName={sharedElementName(collection.id)}
          className="absolute inset-0 -z-10 h-full w-full"
          fallback={<PlaceArt seed={collection.id} icon="sparkles" className="absolute inset-0" />}
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-scrim via-scrim/50 to-transparent" />
        <div className="absolute inset-x-3 top-3 flex justify-between gap-3">
          <BackButton fallback={`/${collection.citySlug}`} />
          <ShareButton
            variant="glass"
            url={`/collections/${collection.id}`}
            title={collection.title}
            text={t('discovery.collection.shareText', { title: collection.title })}
            label={t('discovery.collection.share')}
          />
        </div>
        <div className="reveal flex flex-col items-start gap-2 p-5 pt-20 text-on-dark md:p-8 md:pt-24">
          <p className="rounded-full bg-accent px-3 py-1 text-label text-on-accent">{t('discovery.collection.eyebrow')}</p>
          <h1 className="text-headline md:text-display">{collection.title}</h1>
          {collection.subtitle ? <p className="max-w-2xl text-body opacity-90">{collection.subtitle}</p> : null}
          {summary ? <p className="text-meta font-extrabold opacity-90">{summary}</p> : null}
        </div>
      </header>

      {collection.items.length === 0 ? (
        <EmptyState
          art="no-events"
          title={t('discovery.collection.empty')}
          body={t('discovery.collection.emptyBody', { city: cityName })}
          action={<LinkButton href={`/${collection.citySlug}`}>{t('discovery.collection.explore', { city: cityName })}</LinkButton>}
        />
      ) : (
        <ul aria-label={t('discovery.collection.itemsLabel')} className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collection.items.map((item, i) => (
            <li key={itemId(item)}>
              <ItemCard item={item} priority={i === 0} />
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
