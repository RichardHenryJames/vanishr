'use client';

import type { CollectionRef, HomeBlock } from '@irl/shared';
import { GoingPlanCard } from '@/components/cards/PlaceCards';
import { CommunityCard, PlanCard } from '@/components/cards/SocialCards';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Rail } from '@/components/motion/Rail';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { seeAllHref } from './links';

const WIDTH = 'w-[72%] max-w-[300px] sm:w-[280px]';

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

/** Server sections that keep their own card: going plans, plans, communities and collections. */
export function SectionView({ section, timezone }: { section: Extract<HomeBlock, { type: 'section' }>['section']; timezone: string }) {
  const { t } = useI18n();
  return (
    <section>
      <SectionHeader title={section.title} subtitle={section.subtitle} seeAllHref={seeAllHref(section.seeAll)} seeAllLabel={t('common.seeAll')} />
      <Rail label={section.title} itemClassName={WIDTH}>
        {section.kind === 'going'
          ? section.items.map((g) => <GoingPlanCard key={`${g.venue.id}-${g.entry.date}`} plan={g} />)
          : section.kind === 'plans'
            ? section.items.map((p) => <PlanCard key={p.id} plan={p} timezone={timezone} />)
            : section.kind === 'communities'
              ? section.items.map((c) => <CommunityCard key={c.id} community={c} />)
              : section.items.map((c) => <CollectionCard key={c.id} collection={c} />)}
      </Rail>
    </section>
  );
}
