import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { aspect, radius, space, type CommunitySummary, type HangoutCard as Hangout, type PlanSummary, type UserSummary, type VenueSummary } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useVenueTypeName } from '@/api/meta';
import { PressableScale } from '@/motion/PressableScale';
import { sharedCover } from '@/motion/shared';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Badge } from '@/ui/Badge';
import { Avatar, AvatarStack } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';
import { eventWhen } from '@/util/dates';
import { distanceText } from './EventCard';

function VenueCover({ venue, style }: { venue: VenueSummary; style?: StyleProp<ViewStyle> }) {
  return venue.cover ? <Img image={venue.cover} style={style} /> : <PlaceArt seed={venue.id} venueType={venue.venueType} categoryId={venue.categoryIds[0]} style={style} />;
}

/** OpenStreetMap places must carry their credit wherever they appear. */
export function Attribution({ text }: { text: string | null }) {
  return text ? (
    <Text variant="caption" tone="tertiary" numberOfLines={1} maxFontSizeMultiplier={1.4}>
      {text}
    </Text>
  ) : null;
}

export const HangoutCard = memo(function HangoutCard({ hangout, onPress, style, testID }: { hangout: Hangout; onPress: () => void; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { t, tp } = useT();
  const typeName = useVenueTypeName()(hangout.venueType);
  const distance = distanceText(hangout.distanceKm);
  const count = hangout.going.count;
  const line = [typeName, hangout.locality, distance].filter(Boolean).join(' · ');
  return (
    <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={`${hangout.name}, ${line}, ${tp('going.count', count)}`} style={style}>
      <Animated.View {...sharedCover('venue', hangout.id)} style={styles.venueCover}>
        <VenueCover venue={hangout} style={StyleSheet.absoluteFill} />
        <View style={styles.badges}>
          {distance ? <Badge tone="onImage" icon="navigate" label={distance} /> : null}
          {hangout.confidence === 'demo' ? <Badge tone="onImage" label={t('common.sample')} /> : null}
        </View>
      </Animated.View>
      <View style={styles.body}>
        <Text variant="eventTitle" numberOfLines={1}>
          {hangout.name}
        </Text>
        <Text variant="secondary" tone="secondary" numberOfLines={1}>
          {line}
        </Text>
        <View style={styles.goingRow}>
          {hangout.going.friends.count > 0 ? <AvatarStack users={hangout.going.friends.sample} total={hangout.going.friends.count} size={22} max={3} ringFirst /> : null}
          <Text variant="meta" tone={count > 0 ? 'violet' : 'tertiary'} numberOfLines={1}>
            {count > 0 ? tp('going.count', count) : t('going.nobody')}
          </Text>
        </View>
        <Attribution text={hangout.attribution} />
      </View>
    </PressableScale>
  );
});

export const VenueCard = memo(function VenueCard({ venue, onPress, style, testID }: { venue: VenueSummary; onPress: () => void; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { t } = useT();
  const typeName = useVenueTypeName()(venue.venueType);
  const line = [typeName, venue.locality, distanceText(venue.distanceKm)].filter(Boolean).join(' · ');
  return (
    <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={`${venue.name}, ${line}`} style={style}>
      <Animated.View {...sharedCover('venue', venue.id)} style={styles.venueCover}>
        <VenueCover venue={venue} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View style={styles.body}>
        <Text variant="eventTitle" numberOfLines={1}>
          {venue.name}
        </Text>
        <Text variant="secondary" tone="secondary" numberOfLines={1}>
          {line}
        </Text>
        {venue.goingThisWeek > 0 ? (
          <Text variant="meta" tone="violet">
            {t('cards.goingThisWeek', { count: venue.goingThisWeek })}
          </Text>
        ) : null}
        <Attribution text={venue.attribution} />
      </View>
    </PressableScale>
  );
});

export const CommunityCard = memo(function CommunityCard({ community, onPress, style, testID }: { community: CommunitySummary; onPress: () => void; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const { t, tp } = useT();
  return (
    <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={`${community.name}, ${tp('cards.members', community.memberCount)}`} style={[styles.boxed, { backgroundColor: colors.surfaceRaised }, style]}>
      <Animated.View {...sharedCover('community', community.id)} style={styles.communityCover}>
        {community.cover ? <Img image={community.cover} style={StyleSheet.absoluteFill} /> : <PlaceArt seed={community.id} categoryId={community.category?.id} style={StyleSheet.absoluteFill} />}
      </Animated.View>
      <View style={styles.boxBody}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {community.name}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {[community.category?.name, tp('cards.members', community.memberCount)].filter(Boolean).join(' · ')}
        </Text>
        <View style={styles.goingRow}>
          <AvatarStack users={community.memberSample} size={20} max={3} />
          {community.confidence === 'demo' ? <Badge label={t('common.sample')} /> : null}
        </View>
      </View>
    </PressableScale>
  );
});

export const PlanCard = memo(function PlanCard({ plan, onPress, style, testID }: { plan: PlanSummary; onPress: () => void; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const when = plan.startsAt ? eventWhen(plan.startsAt, 'Asia/Kolkata', lang) : (plan.timeLabel ?? '');
  const statusTone = plan.status === 'finalized' ? 'accent' : plan.status === 'cancelled' ? 'danger' : 'violet';
  return (
    <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={`${plan.title}, ${when}, ${t(`plans.status_${plan.status}`)}`} style={[styles.boxed, styles.plan, { backgroundColor: colors.surfaceRaised }, style]}>
      <View style={styles.planTop}>
        <Badge tone={statusTone} label={t(`plans.status_${plan.status}`)} />
        <Text variant="caption" tone="secondary">
          {tp('cards.members', plan.memberCount)}
        </Text>
      </View>
      <Text variant="eventTitle" numberOfLines={2}>
        {plan.title}
      </Text>
      {when ? (
        <Text variant="meta" tone="secondary" numberOfLines={1}>
          {when}
        </Text>
      ) : null}
      <View style={styles.goingRow}>
        <Avatar user={plan.host} size={24} />
        <Text variant="caption" tone="secondary" numberOfLines={1} style={styles.flex}>
          {t('plans.hostedBy', { name: plan.host.displayName })}
        </Text>
        <Icon name="chevron-forward" size={16} color={colors.textTertiary} />
      </View>
    </PressableScale>
  );
});

export function UserRow({ user, subtitle, onPress, trailing, ring }: { user: UserSummary; subtitle?: string; onPress?: () => void; trailing?: React.ReactNode; ring?: boolean }) {
  return (
    <View style={styles.userRow}>
      <PressableScale onPress={onPress} disabled={!onPress} accessibilityLabel={`${user.displayName}, @${user.username}`} style={styles.userPress}>
        <Avatar user={user} size={44} ring={ring} />
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {user.displayName}
          </Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {subtitle ?? `@${user.username}`}
          </Text>
        </View>
      </PressableScale>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  venueCover: { aspectRatio: aspect.venue, borderRadius: radius.card, overflow: 'hidden' },
  communityCover: { aspectRatio: 16 / 9, overflow: 'hidden' },
  badges: { position: 'absolute', left: space[2], bottom: space[2], flexDirection: 'row', gap: space[1] },
  body: { paddingTop: space[2], gap: 2 },
  goingRow: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[1], minHeight: 24 },
  boxed: { borderRadius: radius.card, overflow: 'hidden', elevation: 2, shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  boxBody: { padding: space[3], gap: 2 },
  plan: { padding: space[4], gap: space[2] },
  planTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  userPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 56 },
  flex: { flex: 1 },
});
