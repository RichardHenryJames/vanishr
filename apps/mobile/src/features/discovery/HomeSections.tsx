import { memo } from 'react';
import { useWindowDimensions, View } from 'react-native';
import type { HomeBlock } from '@irl/shared';
import { Rail } from '@/motion/Rail';
import { SectionHeader } from '@/ui/SectionHeader';
import { CollectionCard, CommunityCard, GoingPlanCard, PlanCard } from '@/cards/cards';
import { openCollection, openCommunity, openCreatePlan, openPlan, openVenue, seeAllAction } from './nav';

export function useRailWidths() {
  const { width } = useWindowDimensions();
  const usable = Math.min(width, 640);
  return { event: Math.min(280, Math.round(usable * 0.72)), place: Math.min(250, Math.round(usable * 0.66)), small: Math.min(220, Math.round(usable * 0.58)) };
}

/** Server sections that keep their own cards on Home: your plans, squad plans, communities and collections. */
export const HomeSectionView = memo(function HomeSectionView({ section }: { section: Extract<HomeBlock, { type: 'section' }>['section'] }) {
  const widths = useRailWidths();
  const surface = section.id;
  const action = seeAllAction(section.seeAll);
  const header = <SectionHeader title={section.title} subtitle={section.subtitle} onSeeAll={action ?? undefined} />;

  switch (section.kind) {
    case 'going':
      return (
        <View>
          {header}
          <Rail
            data={section.items}
            keyFor={(g) => `${g.venue.id}-${g.entry.date}`}
            itemWidth={widths.event}
            accessibilityLabel={section.title}
            renderItem={(g) => (
              <GoingPlanCard
                plan={g}
                surface={`${surface}-${g.entry.date}`}
                onPress={() => openVenue(g.venue, `${surface}-${g.entry.date}`, g.entry.date)}
                onMakePlan={() => openCreatePlan({ venueId: g.venue.id, date: g.entry.date })}
              />
            )}
          />
        </View>
      );
    case 'communities':
      return (
        <View>
          {header}
          <Rail
            data={section.items}
            keyFor={(c) => c.id}
            itemWidth={widths.small}
            accessibilityLabel={section.title}
            renderItem={(c) => <CommunityCard community={c} onPress={() => openCommunity(c.citySlug, c.slug)} />}
          />
        </View>
      );
    case 'plans':
      return (
        <View>
          {header}
          <Rail
            data={section.items}
            keyFor={(p) => p.id}
            itemWidth={widths.place}
            accessibilityLabel={section.title}
            renderItem={(p) => <PlanCard plan={p} onPress={() => openPlan(p.id)} />}
          />
        </View>
      );
    case 'collections':
      return (
        <View>
          {header}
          <Rail
            data={section.items}
            keyFor={(c) => c.id}
            itemWidth={widths.event}
            accessibilityLabel={section.title}
            renderItem={(c) => <CollectionCard collection={c} surface={surface} onPress={() => openCollection(c, surface)} />}
          />
        </View>
      );
    default:
      return null;
  }
});
