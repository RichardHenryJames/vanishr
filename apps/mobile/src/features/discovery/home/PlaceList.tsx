import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { hasRealPhoto, radius, space, type ListTab, type PlaceItem } from '@irl/shared';
import { distanceText } from '@/cards/EventCard';
import { useT } from '@/i18n/useT';
import { BurstButton } from '@/motion/BurstButton';
import { PressableScale } from '@/motion/PressableScale';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Img } from '@/ui/Img';
import { closeAllOverlays } from '@/ui/overlay';
import { SectionHeader } from '@/ui/SectionHeader';
import { Text } from '@/ui/Text';
import { mix } from '@/util/color';
import { openVenue, seeAllAction } from '../nav';
import { useCoverTag } from '../transition';
import { usePlaceGoing, useVenueTypeInfo } from './placeHooks';

/** A small photo when there is a real one, otherwise a soft tile in the colour of the kind of place. */
function PlaceRow({ place, surface }: { place: PlaceItem; surface: string }) {
  const { colors } = useTheme();
  const { t, tp } = useT();
  const info = useVenueTypeInfo(place.venueType);
  const { count, going, toggle } = usePlaceGoing(place);
  const tag = useCoverTag('venue', place.id, surface);
  const line = [info.name, place.locality, distanceText(place.distanceKm)].filter(Boolean).join(' · ');
  return (
    <View style={styles.row}>
      <PressableScale
        kind="card"
        onPress={() => {
          closeAllOverlays();
          openVenue(place, surface);
        }}
        accessibilityLabel={[place.name, line, count > 0 ? tp('going.count', count) : null].filter(Boolean).join(', ')}
        style={styles.press}>
        <Animated.View {...tag} style={[styles.thumb, { backgroundColor: mix(info.color, colors.surfaceRaised, 0.2) }]}>
          {place.cover && hasRealPhoto(place.cover) ? (
            <Img image={place.cover} size="sm" style={StyleSheet.absoluteFill} />
          ) : (
            <Icon name={info.icon} size={26} color={mix(info.color, colors.text, 0.65)} />
          )}
        </Animated.View>
        <View style={styles.text}>
          <Text variant="bodyStrong" weight={800} numberOfLines={1}>
            {place.name}
          </Text>
          <Text variant="meta" tone="secondary" numberOfLines={1}>
            {line}
          </Text>
          {count > 0 ? (
            <Text variant="caption" weight={800} tone="violet" numberOfLines={1}>
              {tp('going.count', count)}
            </Text>
          ) : null}
        </View>
      </PressableScale>
      <BurstButton
        active={going}
        onPress={toggle}
        icon="walk-outline"
        activeIcon="checkmark-circle"
        label={`${t('discovery.home.going')}: ${place.name}`}
        activeLabel={`${t('discovery.home.goingDone')}: ${place.name}`}
        style={[styles.go, { backgroundColor: colors.surfaceSunken }]}
      />
    </View>
  );
}

export function PlaceRows({ places, surface }: { places: PlaceItem[]; surface: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceRaised }]}>
      {places.map((place, i) => (
        <View key={place.id}>
          {i > 0 ? <View style={[styles.line, { backgroundColor: colors.border }]} /> : null}
          <PlaceRow place={place} surface={surface} />
        </View>
      ))}
    </View>
  );
}

/** Kinds of places without photos of their own, one short list at a time, so the page stays short. */
export function TabbedPlaces({ tabs, active, onSelect }: { tabs: ListTab[]; active: number; onSelect: (index: number) => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const index = Math.min(active, tabs.length - 1);
  const tab = tabs[index];
  if (!tab) return null;
  return (
    <View>
      <SectionHeader title={tabs.length > 1 ? t('discovery.home.placesToTry') : tab.title} onSeeAll={seeAllAction(tab.seeAll) ?? undefined} />
      {tabs.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} style={styles.tabStrip} accessibilityRole="tablist">
          {tabs.map((x, i) => {
            const selected = i === index;
            return (
              <PressableScale
                key={x.id}
                testID={`home-tab-${x.id}`}
                haptic="selection"
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={x.title}
                onPress={() => onSelect(i)}
                style={[styles.tab, { backgroundColor: selected ? colors.inverse : colors.surfaceRaised }]}>
                <Text variant="meta" weight={800} style={{ color: selected ? colors.inverseText : colors.textSecondary }}>
                  {x.title}
                </Text>
              </PressableScale>
            );
          })}
        </ScrollView>
      ) : null}
      <Animated.View key={tab.id} entering={FadeIn.duration(220)} style={styles.pad}>
        <PlaceRows places={tab.places} surface={`home:${tab.id}`} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 20, overflow: 'hidden' },
  line: { height: StyleSheet.hairlineWidth, marginLeft: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[3] },
  press: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  thumb: { width: 56, height: 56, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 1 },
  go: { width: 44, height: 44, borderRadius: 22 },
  tabStrip: { marginBottom: space[3] },
  tabs: { paddingHorizontal: space[4], gap: space[2] },
  tab: { minHeight: 44, justifyContent: 'center', borderRadius: radius.pill, paddingHorizontal: space[4] },
  pad: { paddingHorizontal: space[4] },
});
