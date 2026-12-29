import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space, type GoingPlan } from '@irl/shared';
import { useVenueTypeName } from '@/api/meta';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { VISIBILITY_ICONS } from '@/going/VisibilitySheet';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { AvatarStack } from '@/ui/Avatar';
import { dateParts } from '@/util/dates';
import { go, paths } from '../kit/nav';

/** A place I said I'm going to: the date, who else I follow is going, and what I can do with it. */
export const GoingRow = memo(function GoingRow({ plan, onMenu }: { plan: GoingPlan; onMenu?: (plan: GoingPlan) => void }) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const typeName = useVenueTypeName();
  const { venue, entry, overlap } = plan;
  const parts = dateParts(entry.date, lang);
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
      <PressableScale kind="card" onPress={() => go(paths.venue(venue.citySlug, venue.slug))} accessibilityLabel={`${venue.name}, ${parts.long}`} style={styles.press}>
        <View style={[styles.date, { backgroundColor: colors.accentSoft }]}>
          <Text variant="caption" weight={800} maxFontSizeMultiplier={1.2}>
            {parts.weekday}
          </Text>
          <Text variant="section" maxFontSizeMultiplier={1.2}>
            {parts.day}
          </Text>
          <Text variant="caption" maxFontSizeMultiplier={1.2}>
            {parts.month}
          </Text>
        </View>
        <View style={styles.thumb}>
          {venue.cover ? <Img image={venue.cover} size="sm" style={StyleSheet.absoluteFill} showCredit={false} /> : <PlaceArt seed={venue.id} venueType={venue.venueType} style={StyleSheet.absoluteFill} />}
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {venue.name}
          </Text>
          <View style={styles.meta}>
            <Icon name={VISIBILITY_ICONS[entry.visibility]} size={12} color={colors.textTertiary} />
            <Text variant="caption" tone="secondary" numberOfLines={1} style={styles.flex}>
              {[typeName(venue.venueType), entry.window ? t(`social.going.${entry.window === 'late_night' ? 'lateNight' : entry.window}`) : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {overlap.count > 0 ? (
            <View style={styles.meta}>
              <AvatarStack users={overlap.sample} total={overlap.count} size={18} max={3} ringFirst />
              <Text variant="caption" tone="violet">
                {tp('social.profile.overlap', overlap.count)}
              </Text>
            </View>
          ) : null}
          {venue.attribution ? (
            <Text variant="caption" tone="tertiary" numberOfLines={1}>
              {venue.attribution}
            </Text>
          ) : null}
        </View>
      </PressableScale>
      {onMenu ? <IconButton icon="ellipsis-vertical" size={18} label={`${t('social.common.more')}: ${venue.name}`} onPress={() => onMenu(plan)} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.card, paddingRight: space[1] },
  press: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[2] },
  date: { width: 46, borderRadius: radius.md, alignItems: 'center', paddingVertical: space[1] },
  thumb: { width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden' },
  flex: { flex: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
