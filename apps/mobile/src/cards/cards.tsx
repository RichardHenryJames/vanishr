import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { aspect, radius, space, type CollectionRef, type CommunitySummary, type GoingPlan, type HangoutCard as Hangout, type Lang, type PlanSummary, type UserSummary, type VenueSummary } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useVenueTypeName } from '@/api/meta';
import { PressableScale } from '@/motion/PressableScale';
import { sharedCover } from '@/motion/shared';
import { useCoverTag } from '@/features/discovery/transition';
import { DEFAULT_TIMEZONE } from '@/features/discovery/city';
import { addDays, todayKey } from '@/features/discovery/time';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Badge } from '@/ui/Badge';
import { Avatar, AvatarStack } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';
import { dateParts, eventWhen } from '@/util/dates';
import { distanceText } from './EventCard';
import { VISIBILITY_ICONS } from '@/going/VisibilitySheet';

export function VenueCover({ venue, style, showCredit, size }: { venue: VenueSummary; style?: StyleProp<ViewStyle>; showCredit?: boolean; size?: 'sm' }) {
  return venue.cover ? <Img image={venue.cover} size={size} style={style} showCredit={showCredit} /> : <PlaceArt seed={venue.id} venueType={venue.venueType} categoryId={venue.categoryIds[0]} style={style} />;
}

/** OpenStreetMap places must carry their credit wherever they appear. */
export function Attribution({ text }: { text: string | null }) {
  return text ? (
    <Text variant="caption" tone="tertiary" numberOfLines={1} maxFontSizeMultiplier={1.4}>
      {text}
    </Text>
  ) : null;
}

export interface PlaceCardProps<T> {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Where the card sits; pass the same value to `openVenue` for the shared-element transition. */
  surface?: string;
  item?: T;
}

/** "today", "tomorrow" or "Sat 3 Jan". */
function shortDay(date: string, lang: Lang, today: string, t: ReturnType<typeof useT>['t']): string {
  if (date === today) return t('common.today');
  if (date === addDays(today, 1)) return t('common.tomorrow');
  const parts = dateParts(date, lang);
  return `${parts.weekday} ${parts.day} ${parts.month}`;
}

export const HangoutCard = memo(function HangoutCard({
  hangout,
  onPress,
  onGoing,
  onMakePlan,
  style,
  testID,
  surface = 'list',
}: Omit<PlaceCardProps<Hangout>, 'item'> & { hangout: Hangout; onGoing?: () => void; onMakePlan?: () => void }) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const typeName = useVenueTypeName()(hangout.venueType);
  const distance = distanceText(hangout.distanceKm);
  const coverTag = useCoverTag('venue', hangout.id, surface);
  const count = hangout.going.count;
  const line = [typeName, hangout.locality].filter(Boolean).join(' · ');
  const going = hangout.viewerGoing === true;
  const youGoing = going
    ? hangout.viewerDate
      ? t('discovery.hangouts.youreGoingOn', { day: shortDay(hangout.viewerDate, lang, todayKey(DEFAULT_TIMEZONE), t) })
      : t('discovery.event.goingDone')
    : null;
  return (
    <View style={style}>
      <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={[hangout.name, youGoing, line, distance, tp('going.count', count)].filter(Boolean).join(', ')}>
        <Animated.View {...coverTag} style={styles.venueCover}>
          <VenueCover venue={hangout} style={StyleSheet.absoluteFill} />
          {youGoing ? (
            <Animated.View entering={ZoomIn.springify().damping(14)} style={[styles.youGoing, { backgroundColor: colors.accent }]}>
              <Icon name="checkmark-circle" size={14} color={colors.textOnAccent} />
              <Text variant="caption" weight={800} tone="onAccent" numberOfLines={1} maxFontSizeMultiplier={1.4}>
                {youGoing}
              </Text>
            </Animated.View>
          ) : null}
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
            <Text variant="meta" tone={count > 0 ? 'violet' : 'tertiary'} numberOfLines={1} style={styles.flex}>
              {count > 0 ? tp('going.count', count) : t('going.nobody')}
            </Text>
          </View>
          <Attribution text={hangout.attribution} />
        </View>
      </PressableScale>
      {onGoing && !going ? (
        <PressableScale haptic="toggle" onPress={onGoing} accessibilityLabel={`${t('discovery.hangouts.quickGoing')}: ${hangout.name}`} style={[styles.quick, { backgroundColor: colors.accent }]}>
          <Icon name="walk" size={16} color={colors.textOnAccent} />
          <Text variant="meta" tone="onAccent">
            {t('discovery.hangouts.quickGoing')}
          </Text>
        </PressableScale>
      ) : null}
      {onMakePlan && going ? (
        <PressableScale haptic="tick" onPress={onMakePlan} accessibilityLabel={`${t('going.makePlan')}: ${hangout.name}`} style={[styles.quick, { backgroundColor: colors.violetSoft }]}>
          <Icon name="people" size={16} color={colors.text} />
          <Text variant="meta">{t('going.makePlan')}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
});

export const VenueCard = memo(function VenueCard({ venue, onPress, style, testID, surface = 'list' }: Omit<PlaceCardProps<VenueSummary>, 'item'> & { venue: VenueSummary }) {
  const { t } = useT();
  const typeName = useVenueTypeName()(venue.venueType);
  const coverTag = useCoverTag('venue', venue.id, surface);
  const line = [typeName, venue.locality, distanceText(venue.distanceKm)].filter(Boolean).join(' · ');
  return (
    <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={`${venue.name}, ${line}`} style={style}>
      <Animated.View {...coverTag} style={styles.venueCover}>
        <VenueCover venue={venue} style={StyleSheet.absoluteFill} />
        {venue.confidence === 'demo' ? (
          <View style={styles.badges}>
            <Badge tone="onImage" label={t('common.sample')} />
          </View>
        ) : null}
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

/** A place row for lists and the map pager. */
export const VenueRow = memo(function VenueRow({ venue, onPress, style, surface = 'list' }: Omit<PlaceCardProps<VenueSummary>, 'item'> & { venue: VenueSummary }) {
  const typeName = useVenueTypeName()(venue.venueType);
  const coverTag = useCoverTag('venue', venue.id, surface);
  const { t } = useT();
  const line = [typeName, venue.locality, distanceText(venue.distanceKm)].filter(Boolean).join(' · ');
  return (
    <PressableScale kind="card" onPress={onPress} accessibilityLabel={`${venue.name}, ${line}`} style={[styles.row, style]}>
      <Animated.View {...coverTag} style={styles.thumb}>
        <VenueCover venue={venue} size="sm" style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View style={styles.rowText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {venue.name}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {line}
        </Text>
        {venue.goingThisWeek > 0 ? (
          <Text variant="caption" tone="violet" numberOfLines={1}>
            {t('cards.goingThisWeek', { count: venue.goingThisWeek })}
          </Text>
        ) : null}
        <Attribution text={venue.attribution} />
      </View>
    </PressableScale>
  );
});

/** "You're going" card on Home: the place, the day, who else and the way into a plan. */
export const GoingPlanCard = memo(function GoingPlanCard({ plan, onPress, onMakePlan, style, surface = 'list' }: Omit<PlaceCardProps<GoingPlan>, 'item'> & { plan: GoingPlan; onMakePlan: () => void }) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const coverTag = useCoverTag('venue', plan.venue.id, surface);
  const day = dateParts(plan.entry.date, lang).long;
  return (
    <View style={[styles.boxed, { backgroundColor: colors.surfaceRaised }, style]}>
      <PressableScale kind="card" onPress={onPress} accessibilityLabel={`${plan.venue.name}, ${t('going.onDate', { date: day })}`} style={styles.goingTop}>
        <Animated.View {...coverTag} style={styles.thumb}>
          <VenueCover venue={plan.venue} size="sm" style={StyleSheet.absoluteFill} />
        </Animated.View>
        <View style={styles.rowText}>
          <View style={styles.goingRowTight}>
            <Icon name="checkmark-circle" size={16} color={colors.success} />
            <Text variant="caption" tone="success" weight={800}>
              {t('discovery.home.yourPlan')}
            </Text>
            <Icon name={VISIBILITY_ICONS[plan.entry.visibility]} size={12} color={colors.textTertiary} />
          </View>
          <Text variant="bodyStrong" numberOfLines={1}>
            {plan.venue.name}
          </Text>
          <Text variant="caption" tone="secondary" numberOfLines={2}>
            {t('going.onDate', { date: day })}
          </Text>
          <Attribution text={plan.venue.attribution} />
        </View>
      </PressableScale>
      <View style={styles.goingBottom}>
        {plan.overlap.count > 0 ? (
          <>
            <AvatarStack users={plan.overlap.sample} total={plan.overlap.count} size={24} max={3} ringFirst />
            <Text variant="caption" tone="violet" numberOfLines={1} style={styles.flex}>
              {tp('discovery.home.friendsToo', plan.overlap.count)}
            </Text>
          </>
        ) : (
          <View style={styles.flex} />
        )}
        <PressableScale haptic="tick" onPress={onMakePlan} accessibilityLabel={t('going.makePlan')} style={styles.planLink}>
          <Text variant="meta" tone="violet">
            {t('going.makePlan')}
          </Text>
          <Icon name="arrow-forward" size={14} color={colors.violet} />
        </PressableScale>
      </View>
    </View>
  );
});

/** Editorial collection: opens its picks. */
export const CollectionCard = memo(function CollectionCard({ collection, onPress, style, testID, surface = 'list' }: Omit<PlaceCardProps<CollectionRef>, 'item'> & { collection: CollectionRef }) {
  const { colors } = useTheme();
  const coverTag = useCoverTag('collection', collection.id, surface);
  return (
    <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={[collection.title, collection.subtitle].filter(Boolean).join(', ')} style={style}>
      <View style={styles.collection}>
        <Animated.View {...coverTag} style={StyleSheet.absoluteFill}>
          {collection.cover ? <Img image={collection.cover} style={StyleSheet.absoluteFill} /> : <PlaceArt seed={collection.id} categoryId="culture" style={StyleSheet.absoluteFill} />}
        </Animated.View>
        <View style={[styles.collectionText, { backgroundColor: colors.overlay }]}>
          <View style={styles.flex}>
            <Text variant="eventTitle" tone="onDark" numberOfLines={2}>
              {collection.title}
            </Text>
            {collection.subtitle ? (
              <Text variant="caption" tone="onDark" numberOfLines={1}>
                {collection.subtitle}
              </Text>
            ) : null}
          </View>
          <Icon name="arrow-forward" size={20} color={colors.textOnDark} />
        </View>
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
  const when = plan.startsAt ? eventWhen(plan.startsAt, plan.timeZone ?? 'Asia/Kolkata', lang) : (plan.timeLabel ?? '');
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
  quick: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: radius.pill, marginTop: space[2], paddingHorizontal: space[4], alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 92 },
  thumb: { width: 84, height: 84, borderRadius: radius.md, overflow: 'hidden' },
  rowText: { flex: 1, gap: 2 },
  goingTop: { flexDirection: 'row', gap: space[3], padding: space[3] },
  goingRowTight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  goingBottom: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[3], paddingBottom: space[2], minHeight: 44 },
  planLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, justifyContent: 'center' },
  collection: { aspectRatio: 4 / 3, borderRadius: radius.card, overflow: 'hidden', justifyContent: 'flex-end' },
  collectionText: { flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[3] },
  youGoing: { position: 'absolute', top: space[2], left: space[2], maxWidth: '92%', flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: space[3], paddingVertical: 4 },
});
