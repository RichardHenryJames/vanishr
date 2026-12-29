import { memo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { space, type HomeSection } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { HeroCarousel } from '@/motion/HeroCarousel';
import { Rail } from '@/motion/Rail';
import { SectionHeader } from '@/ui/SectionHeader';
import { EventCard } from '@/cards/EventCard';
import { CollectionCard, CommunityCard, GoingPlanCard, HangoutCard, PlanCard, VenueCard } from '@/cards/cards';
import { CategoryStrip } from './CategoryStrip';
import { HeroSlide } from './HeroSlide';
import { openCollection, openCommunity, openCreatePlan, openEvent, openExplore, openPlan, openVenue, seeAllAction } from './nav';

export function useRailWidths() {
  const { width } = useWindowDimensions();
  const usable = Math.min(width, 640);
  return { event: Math.min(280, Math.round(usable * 0.72)), place: Math.min(250, Math.round(usable * 0.66)), small: Math.min(220, Math.round(usable * 0.58)) };
}

/** Phone hero is 4:5 (UX-BAR 3.1), shorter on short screens so its "I'm going" button stays above the tab bar. */
export function useHeroHeight() {
  const { width, height } = useWindowDimensions();
  return Math.round(Math.max(320, Math.min((width - space[4] * 2) * 1.25, height * (height < 700 ? 0.5 : 0.62), 560)));
}

export const HomeSectionView = memo(function HomeSectionView({ section }: { section: HomeSection }) {
  const { t } = useT();
  const widths = useRailWidths();
  const heroHeight = useHeroHeight();
  const surface = section.id;
  const action = seeAllAction(section.seeAll);
  const header = <SectionHeader title={section.title} subtitle={section.subtitle} onSeeAll={action ?? undefined} />;

  switch (section.kind) {
    case 'categories':
      return (
        <View>
          {header}
          <CategoryStrip categories={section.items} onPress={(category) => openExplore({ category, segment: 'events' })} />
        </View>
      );
    case 'events':
      if (section.layout === 'hero') {
        return (
          <HeroCarousel
            items={section.items}
            keyFor={(e) => e.id}
            height={heroHeight}
            accessibilityLabel={section.title || t('home.featured')}
            slideLabel={(e, i) => t('discovery.home.slide', { title: e.title, index: i + 1, total: section.items.length })}
            renderItem={(e, _i, media) => <HeroSlide event={e} media={media} />}
          />
        );
      }
      if (section.layout === 'list') {
        return (
          <View>
            {header}
            <View style={styles.list}>
              {section.items.map((e) => (
                <EventCard key={e.id} event={e} variant="compact" surface={surface} onPress={() => openEvent(e, surface)} />
              ))}
            </View>
          </View>
        );
      }
      return (
        <View>
          {header}
          <Rail
            data={section.items}
            keyFor={(e) => e.id}
            itemWidth={widths.event}
            accessibilityLabel={section.title}
            renderItem={(e) => <EventCard event={e} surface={surface} onPress={() => openEvent(e, surface)} />}
          />
        </View>
      );
    case 'hangouts':
      return (
        <View>
          {header}
          <Rail
            data={section.items}
            keyFor={(h) => h.id}
            itemWidth={widths.place}
            accessibilityLabel={section.title}
            renderItem={(h) => <HangoutCard hangout={h} surface={surface} onPress={() => openVenue(h, surface, h.viewerDate ?? undefined)} />}
          />
        </View>
      );
    case 'venues':
      return (
        <View>
          {header}
          <Rail
            data={section.items}
            keyFor={(v) => v.id}
            itemWidth={widths.place}
            accessibilityLabel={section.title}
            renderItem={(v) => <VenueCard venue={v} surface={surface} onPress={() => openVenue(v, surface)} />}
          />
        </View>
      );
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

const styles = StyleSheet.create({ list: { paddingHorizontal: space[4], gap: space[3] } });
