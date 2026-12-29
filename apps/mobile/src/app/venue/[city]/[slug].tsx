import { useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useQuery } from '@tanstack/react-query';
import { radius, space, venuePath, type VenueDetail, type VenueSummary, type Visibility3 } from '@irl/shared';
import { api, ApiError } from '@/api/client';
import { useVenueTypeName, useMeta } from '@/api/meta';
import { queryClient } from '@/api/queryClient';
import { useTheme } from '@/theme/ThemeProvider';
import { useT, tNow } from '@/i18n/useT';
import { localeTag } from '@/i18n';
import { useSession } from '@/auth/session';
import { requireSignIn } from '@/auth/gate';
import { errorText } from '@/features/social/kit/errors';
import { pickImage, uploadImage } from '@/features/social/kit/images';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { track } from '@/analytics/track';
import { useOffline } from '@/hooks/useOffline';
import { Entrance } from '@/motion/Entrance';
import { sharedCover } from '@/motion/shared';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { EventCard, distanceText } from '@/cards/EventCard';
import { VenueCover } from '@/cards/cards';
import { GoingPanel } from '@/going/GoingPanel';
import { useVenueGoing } from '@/going/useVenueGoing';
import { ReportSheet, type ReportTarget } from '@/features/social/kit/ReportSheet';
import { DetailScaffold } from '@/features/discovery/DetailScaffold';
import { Gallery } from '@/features/discovery/Gallery';
import { apiIcon } from '@/features/discovery/icons';
import { Notice } from '@/features/discovery/InfoRow';
import { shareUrl, usePublicUrl } from '@/features/discovery/links';
import { MiniMap, openDirections } from '@/features/discovery/maps';
import { openCreatePlan, openEvent, openOrganizer, openUser, venuePreviewKey } from '@/features/discovery/nav';
import { addDays, todayKey } from '@/features/discovery/time';
import { usePullRefresh } from '@/features/discovery/usePullRefresh';
import { DEFAULT_TIMEZONE } from '@/features/discovery/city';

export default function VenueScreen() {
  const params = useLocalSearchParams<{ city: string; slug: string; date?: string }>();
  const { t, lang } = useT();
  const { colors } = useTheme();
  const router = useRouter();
  const offline = useOffline();
  const userId = useSession().user?.id ?? '';
  const query = useQuery({
    queryKey: ['venue-slug', params.city, params.slug, lang, userId],
    queryFn: () => api.venues.bySlug(params.city, params.slug),
    placeholderData: (previous) => (previous && previous.slug === params.slug ? previous : undefined),
  });
  const [preview] = useState(() => queryClient.getQueryData<VenueSummary>(venuePreviewKey(params.city, params.slug)));
  const venue: VenueSummary | undefined = query.data ?? preview;
  const id = query.data?.id;

  useEffect(() => {
    if (id) track('venue_view', { entityType: 'venue', entityId: id });
  }, [id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/home' as Href));
  const notFound = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 410);
  if (!venue || notFound) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.background }]}>
        {notFound ? (
          <View style={styles.center}>
            <EmptyState illustration="no-results" title={t('entity.notFoundTitle')} body={t('entity.notFoundBody')} actionLabel={t('entity.goHome')} onAction={() => router.replace('/home' as Href)} />
          </View>
        ) : query.isError || (offline && query.isPending) ? (
          <View style={styles.center}>
            {offline ? (
              <EmptyState illustration="offline" title={t('discovery.common.offlineTitle')} body={t('discovery.common.offlineBody')} actionLabel={t('common.retry')} onAction={() => void query.refetch()} />
            ) : (
              <ErrorState title={t('entity.errorTitle')} onRetry={() => void query.refetch()} />
            )}
            <Button variant="ghost" label={t('common.back')} onPress={back} />
          </View>
        ) : (
          <View style={styles.loading}>
            <Skeleton height={300} radius={0} />
            <View style={styles.pad}>
              <Skeleton height={32} width="70%" />
              <Skeleton height={20} width="50%" />
              <Skeleton height={92} />
              <Skeleton height={52} />
            </View>
          </View>
        )}
      </View>
    );
  }

  return <VenueView key={venue.id} venue={venue} detail={query.data} date={params.date} onRefresh={() => query.refetch()} failed={query.isError} />;
}

/** The strip covers two weeks; a later date from a "your plans" card widens or moves it. */
function goingRange(today: string, date: string | undefined): { from?: string; days: number } {
  if (!date || date <= addDays(today, 13)) return { days: 14 };
  if (date <= addDays(today, 29)) return { days: 30 };
  return { from: addDays(date, -7), days: 30 };
}

function VenueView({ venue, detail, date, onRefresh, failed }: { venue: VenueSummary; detail: VenueDetail | undefined; date?: string; onRefresh: () => Promise<unknown>; failed: boolean }) {
  const { t, tp, lang } = useT();
  const { colors } = useTheme();
  const session = useSession();
  const meta = useMeta();
  const typeName = useVenueTypeName()(venue.venueType);
  const typeIcon = apiIcon(meta.data?.venueTypes.find((v) => v.id === venue.venueType)?.icon);
  const timezone = meta.data?.cities.find((c) => c.slug === venue.citySlug)?.timezone ?? DEFAULT_TIMEZONE;
  const today = todayKey(timezone);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const going = useVenueGoing(venue.id, goingRange(today, date));
  const { pulling, refresh } = usePullRefresh(() => Promise.all([onRefresh(), going.refetch()]));
  const distance = distanceText(venue.distanceKm);
  const defaultVisibility: Visibility3 = session.user?.profile.goingVisibility ?? 'followers';
  const publicLink = usePublicUrl();
  const hours = openingHours(detail?.openingHours ?? null, lang);

  const open = (url: string) => void WebBrowser.openBrowserAsync(url).catch(() => undefined);
  const [uploading, setUploading] = useState(false);
  const addPhoto = async () => {
    const picked = await pickImage([4, 3]);
    if (!picked) return;
    setUploading(true);
    try {
      const image = await uploadImage(picked);
      await api.venues.addPhoto(venue.id, image.id);
      haptics.success();
      showToast({ message: tNow('discovery.venue.photoAdded'), icon: 'checkmark-circle' });
      await onRefresh();
    } catch (e) {
      haptics.error();
      showToast({ message: errorText(e, tNow('social.common.photoFailed')), icon: 'alert-circle' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={styles.fill}>
      <DetailScaffold
        testID="venue-screen"
        title={venue.name}
        heroHeight={300}
        hero={
          <Animated.View {...sharedCover('venue', venue.id)} style={StyleSheet.absoluteFill}>
            <VenueCover venue={venue} showCredit style={StyleSheet.absoluteFill} />
          </Animated.View>
        }
        actions={
          <IconButton
            testID="venue-share"
            icon="share-social-outline"
            label={t('common.share')}
            background={colors.surfaceRaised}
            onPress={() => void shareUrl(t('share.place', { title: venue.name }), publicLink(venuePath(venue.citySlug, venue.slug)))}
          />
        }
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={refresh} tintColor={colors.violet} colors={[colors.violet]} />}>
        <View style={styles.pad}>
          <View style={styles.badges}>
            <Badge tone="violet" icon={typeIcon} label={typeName} />
            {distance ? <Badge icon="navigate" label={distance} /> : null}
            {venue.confidence === 'demo' ? <Badge tone="violet" label={t('common.sample')} /> : null}
          </View>
          <Text variant="headline" accessibilityRole="header" testID="venue-title">
            {venue.name}
          </Text>
          {venue.address ?? venue.locality ? (
            <Text tone="secondary" variant="secondary" selectable>
              {venue.address ?? venue.locality}
            </Text>
          ) : null}
          {venue.goingThisWeek > 0 ? (
            <Text variant="meta" tone="violet">
              {tp('discovery.venue.goingWeek', venue.goingThisWeek)}
            </Text>
          ) : null}
          {venue.attribution ? (
            <Text variant="caption" tone="tertiary" testID="venue-attribution">
              {t('discovery.venue.mapData', { credit: venue.attribution })}
            </Text>
          ) : null}
          {venue.confidence === 'demo' ? <Notice icon="flask-outline" text={t('discovery.venue.sampleNote')} /> : null}
          <View style={styles.actions}>
            <Button size="md" variant="secondary" icon="navigate-outline" label={t('entity.directions')} onPress={() => openDirections(venue.location, venue.name)} style={styles.flex} />
            {detail?.website?.startsWith('https://') ? (
              <Button size="md" variant="secondary" icon="globe-outline" label={t('entity.website')} onPress={() => open(detail.website!)} style={styles.flex} />
            ) : null}
            {detail?.instagramHandle ? (
              <IconButton
                icon="logo-instagram"
                label={`${t('discovery.venue.instagram')} @${detail.instagramHandle}`}
                background={colors.surfaceSunken}
                onPress={() => open(`https://www.instagram.com/${encodeURIComponent(detail.instagramHandle!)}`)}
              />
            ) : null}
          </View>
          <Button
            testID="venue-add-photo"
            size="md"
            variant="secondary"
            icon="camera-outline"
            label={t('discovery.venue.addPhoto')}
            loading={uploading}
            onPress={() => requireSignIn('create', () => void addPhoto())}
          />
          <Text variant="caption" tone="tertiary">
            {t('discovery.venue.addPhotoHint')}
          </Text>
        </View>

        <Entrance>
          <GoingPanel
            days={going.days}
            timezone={timezone}
            defaultVisibility={defaultVisibility}
            initialDate={date}
            loading={going.loading}
            error={going.error}
            onRetry={() => void going.refetch()}
            onSet={going.set}
            onClear={going.clear}
            onMakePlan={(day) => requireSignIn('create', () => openCreatePlan({ venueId: venue.id, date: day }))}
            onOpenUser={(user) => openUser(user.username)}
          />
        </Entrance>

        <View style={styles.pad}>
          <Text variant="section" accessibilityRole="header">
            {t('discovery.venue.events')}
          </Text>
          {!detail ? (
            failed ? (
              <ErrorState title={t('entity.errorTitle')} onRetry={() => void onRefresh()} />
            ) : (
              <Skeleton height={92} />
            )
          ) : detail.upcoming.length ? (
            detail.upcoming.map((e) => <EventCard key={e.id} event={e} variant="compact" surface="venue" onPress={() => openEvent(e, 'venue')} />)
          ) : (
            <Text variant="secondary" tone="secondary">
              {t('entity.noUpcoming')}
            </Text>
          )}
        </View>

        {detail?.description ? (
          <View style={styles.pad}>
            <Text variant="section" accessibilityRole="header">
              {t('discovery.venue.about')}
            </Text>
            <Text selectable>{detail.description}</Text>
          </View>
        ) : null}

        {detail && (detail.images.length > 1 || detail.visitorPhotoIds.length > 0) ? (
          <View style={styles.block}>
            <Text variant="section" accessibilityRole="header" style={styles.padX}>
              {t('discovery.event.photos')}
            </Text>
            <Gallery images={detail.images} reportable={detail.visitorPhotoIds} onReport={(photo) => requireSignIn('generic', () => setReport({ type: 'venue_photo', id: photo }))} />
          </View>
        ) : null}

        {hours.lines.length ? (
          <View style={styles.pad}>
            <Text variant="section" accessibilityRole="header">
              {t('discovery.venue.hours')}
            </Text>
            <View style={[styles.hours, { backgroundColor: colors.surfaceRaised }]}>
              {hours.lines.map((line) => (
                <View key={line} style={styles.hourRow}>
                  <Icon name="time-outline" size={16} color={colors.textSecondary} />
                  <Text variant="secondary" style={styles.flex} selectable>
                    {line}
                  </Text>
                </View>
              ))}
            </View>
            {hours.fromOsm ? (
              <Text variant="caption" tone="tertiary">
                {t('discovery.venue.hoursSource')}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.pad}>
          <Text variant="section" accessibilityRole="header">
            {t('discovery.event.location')}
          </Text>
          <MiniMap location={venue.location} name={venue.name} />
        </View>

        {detail?.organizers.length ? (
          <View style={styles.pad}>
            <Text variant="section" accessibilityRole="header">
              {t('discovery.venue.runBy')}
            </Text>
            {detail.organizers.map((o) => (
              <Button key={o.id} size="md" variant="secondary" icon={o.verified ? 'checkmark-circle' : 'people-circle-outline'} label={o.name} onPress={() => openOrganizer(o.slug)} />
            ))}
          </View>
        ) : null}

        <View style={[styles.pad, styles.foot]}>
          {venue.attribution ? (
            <Text variant="caption" tone="tertiary">
              {venue.attribution}
            </Text>
          ) : null}
          <Button
            testID="venue-report"
            size="md"
            variant="ghost"
            icon="flag-outline"
            label={t('discovery.venue.report')}
            onPress={() => requireSignIn('generic', () => setReport({ type: 'venue', id: venue.id }))}
          />
        </View>
      </DetailScaffold>
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </View>
  );
}

const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY_NAMES = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** Data sources write hours as day keys or as a raw OpenStreetMap string; weekday names are localised either way. */
export function openingHours(hours: Record<string, string> | null, lang: 'en' | 'hi'): { lines: string[]; fromOsm: boolean } {
  if (!hours) return { lines: [], fromOsm: false };
  const format = new Intl.DateTimeFormat(localeTag(lang), { weekday: 'short', timeZone: 'UTC' });
  // 2024-01-01 was a Monday.
  const dayName = (index: number) => format.format(new Date(Date.UTC(2024, 0, 1 + index, 12)));
  if (hours.raw) {
    const lines = hours.raw
      .split(';')
      .map((part) => part.trim().replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, (code) => dayName(DAY_CODES.indexOf(code))))
      .filter(Boolean);
    return { lines, fromOsm: Boolean(hours.source) };
  }
  const lines = Object.entries(hours)
    .filter(([key]) => key !== 'source')
    .map(([key, value]) => {
      const index = DAY_NAMES.indexOf(key.toLowerCase().trim());
      return `${index < 0 ? key : dayName(index)}: ${value}`;
    });
  return { lines, fromOsm: Boolean(hours.source) };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loading: { gap: space[4] },
  pad: { paddingHorizontal: space[4], gap: space[3] },
  padX: { paddingHorizontal: space[4] },
  block: { gap: space[3] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  actions: { flexDirection: 'row', gap: space[2], alignItems: 'center' },
  hours: { borderRadius: radius.card, padding: space[3], gap: space[2] },
  hourRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  foot: { alignItems: 'flex-start' },
});
