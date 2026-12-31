import { useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useQuery } from '@tanstack/react-query';
import { dayLabel, eventPath, formatEventWhen, priceText, radius, space, type EventCard as Event, type EventDetail } from '@irl/shared';
import { api, ApiError } from '@/api/client';
import { useShownImage } from '@/api/meta';
import { queryClient } from '@/api/queryClient';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { localeTag } from '@/i18n';
import { useSession } from '@/auth/session';
import { requireSignIn } from '@/auth/gate';
import { track } from '@/analytics/track';
import { useEventActions } from '@/features/eventActions';
import { useOffline } from '@/hooks/useOffline';
import { BurstButton } from '@/motion/BurstButton';
import { PressableScale } from '@/motion/PressableScale';
import { Rail } from '@/motion/Rail';
import { sharedCover } from '@/motion/shared';
import { Text } from '@/ui/Text';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { AvatarStack } from '@/ui/Avatar';
import { CreditButton } from '@/ui/Credit';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { EventCard, EventCover, ConfidenceBadge, distanceText } from '@/cards/EventCard';
import { PeoplePicker } from '@/features/social/kit/pickers';
import { ReportSheet, type ReportTarget } from '@/features/social/kit/ReportSheet';
import { Attendees } from '@/features/discovery/Attendees';
import { addToCalendar } from '@/features/discovery/calendar';
import { Comments } from '@/features/discovery/Comments';
import { DetailScaffold } from '@/features/discovery/DetailScaffold';
import { Gallery } from '@/features/discovery/Gallery';
import { InfoCard, InfoRow, Notice } from '@/features/discovery/InfoRow';
import { usePublicUrl } from '@/features/discovery/links';
import { MiniMap, openDirections } from '@/features/discovery/maps';
import { eventPreviewKey, openCreatePlan, openEvent, openOrganizer, openVenueBySlug } from '@/features/discovery/nav';
import { ShareSheet } from '@/features/discovery/ShareSheet';
import { ToggleButton } from '@/features/discovery/ToggleButton';
import { usePullRefresh } from '@/features/discovery/usePullRefresh';
import { useRailWidths } from '@/features/discovery/HomeSections';

export default function EventScreen() {
  const params = useLocalSearchParams<{ city: string; slug: string }>();
  const { t, lang } = useT();
  const { colors } = useTheme();
  const router = useRouter();
  const offline = useOffline();
  const userId = useSession().user?.id ?? '';
  const query = useQuery({
    queryKey: ['event', params.city, params.slug, lang, userId],
    queryFn: () => api.events.bySlug(params.city, params.slug),
    placeholderData: (previous) => (previous && previous.slug === params.slug ? previous : undefined),
  });
  const [preview] = useState(() => queryClient.getQueryData<Event>(eventPreviewKey(params.city, params.slug)));
  const card: Event | undefined = query.data ?? preview;
  const id = query.data?.id;

  useEffect(() => {
    if (id) track('event_view', { entityType: 'event', entityId: id });
  }, [id]);

  const notFound = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 410);
  if (!card || notFound) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.background }]}>
        {notFound ? (
          <View style={styles.center}>
            <EmptyState
              illustration="no-events"
              title={t('entity.notFoundTitle')}
              body={t('entity.notFoundBody')}
              actionLabel={t('entity.goHome')}
              onAction={() => router.replace('/home' as Href)}
            />
          </View>
        ) : query.isError || (offline && query.isPending) ? (
          <View style={styles.center}>
            {offline ? (
              <EmptyState illustration="offline" title={t('discovery.common.offlineTitle')} body={t('discovery.common.offlineBody')} actionLabel={t('common.retry')} onAction={() => void query.refetch()} />
            ) : (
              <ErrorState title={t('entity.errorTitle')} onRetry={() => void query.refetch()} />
            )}
            <Button variant="ghost" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home' as Href))} />
          </View>
        ) : (
          <View style={styles.loading}>
            <Skeleton height={360} radius={0} />
            <View style={styles.pad}>
              <Skeleton height={32} width="80%" />
              <Skeleton height={20} width="50%" />
              <Skeleton height={140} />
              <Skeleton height={80} />
            </View>
          </View>
        )}
      </View>
    );
  }

  return (
    <EventView
      key={card.id}
      card={card}
      event={query.data}
      onRefresh={() => query.refetch()}
      failed={query.isError}
    />
  );
}

function EventView({ card, event, onRefresh, failed }: { card: Event; event: EventDetail | undefined; onRefresh: () => Promise<unknown>; failed: boolean }) {
  const { t, tp, lang } = useT();
  const { colors } = useTheme();
  const router = useRouter();
  const session = useSession();
  const actions = useEventActions(card);
  const widths = useRailWidths();
  const { height: screenHeight } = useWindowDimensions();
  const [share, setShare] = useState(false);
  const [invite, setInvite] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { pulling, refresh } = usePullRefresh(onRefresh);
  const similar = useQuery({ queryKey: ['similar', card.id, lang], queryFn: () => api.events.similar(card.id) });

  const publicLink = usePublicUrl();
  const url = event?.shareUrl || publicLink(eventPath(card.citySlug, card.slug));
  const shown = useShownImage();
  const photos = event?.images.filter(shown) ?? [];
  const open = card.status === 'published';
  const when = formatEventWhen(card.startsAt, card.timezone, lang, card.endsAt);
  const relative = card.startsAt ? dayLabel(card.startsAt, card.timezone, lang) : null;
  const venueName = card.venue?.name ?? card.locationName;
  const location = card.location ?? event?.venueDetail?.location ?? null;
  const distance = distanceText(card.distanceKm);
  // Ideas come from our own list ("IRL Around curated suggestions"): not worth naming.
  const source = card.confidence === 'suggestion' ? null : event?.source;
  const booking = event?.bookingUrl && event.bookingUrl.startsWith('https://') ? event.bookingUrl : null;
  const description = event?.description?.trim() ?? '';
  const long = description.length > 260 || description.split('\n').length > 6;
  const checked = event?.lastVerifiedAt
    ? new Intl.DateTimeFormat(localeTag(lang), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(event.lastVerifiedAt))
    : null;

  const openBooking = () => booking && void WebBrowser.openBrowserAsync(booking).catch(() => showToast({ message: t('errors.generic'), icon: 'alert-circle' }));

  const eventChat = () =>
    api.events
      .conversation(card.id)
      .then((c) => router.push(`/inbox/${encodeURIComponent(c.id)}` as Href))
      .catch(() => showToast({ message: t('errors.generic'), icon: 'alert-circle' }));

  const bottom =
    card.status === 'published' ? (
      <>
        <ToggleButton
          testID="event-interested"
          active={actions.interested}
          onPress={actions.toggleInterested}
          icon="star-outline"
          activeIcon="star"
          label={t('discovery.event.interested')}
          style={styles.flex}
        />
        <ToggleButton
          testID="event-going"
          look="solid"
          active={actions.going}
          onPress={actions.toggleGoing}
          icon="walk-outline"
          activeIcon="checkmark-circle"
          label={t('discovery.event.going')}
          activeLabel={t('discovery.event.goingDone')}
          style={styles.wide}
        />
        {booking ? <IconButton testID="event-book-bar" icon="ticket-outline" label={t('entity.book')} background={colors.surfaceSunken} onPress={openBooking} /> : null}
      </>
    ) : null;

  return (
    <View style={styles.fill}>
      <DetailScaffold
        testID="event-screen"
        title={card.title}
        heroHeight={Math.min(400, Math.round(screenHeight * 0.52))}
        hero={
          <Animated.View {...sharedCover('event', card.id)} style={StyleSheet.absoluteFill}>
            <EventCover event={card} size="lg" style={StyleSheet.absoluteFill} />
            <CreditButton image={shown(card.cover)} placeData={event?.venueDetail?.attribution} />
          </Animated.View>
        }
        actions={
          <>
            <IconButton testID="event-share" icon="share-social-outline" label={t('discovery.event.share')} background={colors.surfaceRaised} onPress={() => setShare(true)} />
            <BurstButton
              testID="event-save"
              active={actions.saved}
              onPress={actions.toggleSave}
              icon="bookmark-outline"
              activeIcon="bookmark"
              label={t('discovery.event.saveAction')}
              activeLabel={t('discovery.event.savedAction')}
              style={[styles.save, { backgroundColor: colors.surfaceRaised }]}
            />
          </>
        }
        bottom={bottom}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={refresh} tintColor={colors.violet} colors={[colors.violet]} />}>
        <View style={styles.pad}>
          <View style={styles.badges}>
            <View style={[styles.category, { backgroundColor: card.category.color }]}>
              <Text variant="caption" weight={800} style={styles.categoryText}>
                {card.category.name}
              </Text>
            </View>
            {event?.categories.filter((c) => c.id !== card.category.id).map((c) => <Badge key={c.id} label={c.name} />)}
            <ConfidenceBadge event={card} onImage={false} />
            {card.price.isFree ? <Badge tone="accent" label={t('common.free')} /> : null}
          </View>
          <Text variant="headline" accessibilityRole="header" testID="event-title">
            {card.title}
          </Text>
          {card.status === 'cancelled' ? (
            <Notice tone="danger" icon="close-circle" text={[t('discovery.event.cancelledTitle'), event?.cancelledReason].filter(Boolean).join('. ')} />
          ) : null}
          {card.status === 'completed' ? <Notice tone="neutral" icon="time-outline" text={t('discovery.event.completedTitle')} /> : null}
          {card.status === 'pending_review' || card.status === 'draft' ? <Notice icon="eye-off-outline" text={t('discovery.event.pendingTitle')} /> : null}
          {event?.visibility === 'unlisted' ? <Notice tone="neutral" icon="link" text={t('discovery.event.unlisted')} /> : null}
          {card.confidence === 'suggestion' ? <Notice icon="information-circle-outline" text={t('discovery.event.suggestionNote')} /> : null}
          {card.confidence === 'demo' ? <Notice icon="flask-outline" text={t('discovery.event.sampleNote')} /> : null}

          <InfoCard>
            {card.startsAt || card.confidence !== 'suggestion' ? (
              <InfoRow
                icon="calendar-outline"
                title={card.startsAt ? when : formatEventWhen(null, card.timezone, lang)}
                subtitle={relative}
                trailing={
                  event?.startsAt && open ? (
                    <PressableScale testID="event-calendar" haptic="tick" onPress={() => void addToCalendar(event, url)} accessibilityLabel={t('discovery.event.addCalendar')} style={styles.link}>
                      <Text variant="meta" tone="violet">
                        {t('discovery.event.addCalendar')}
                      </Text>
                    </PressableScale>
                  ) : null
                }
              />
            ) : null}
            {venueName ? (
              <InfoRow
                icon="location-outline"
                title={venueName}
                subtitle={[event?.address, distance].filter(Boolean).join(' · ') || null}
                onPress={card.venue ? () => openVenueBySlug(card.citySlug, card.venue!.slug) : location ? () => openDirections(location, venueName) : undefined}
              />
            ) : null}
            {priceText(card) || booking ? (
              <InfoRow
                icon="pricetag-outline"
                title={card.price.isFree ? t('common.free') : card.price.label}
                subtitle={t('discovery.event.priceTitle')}
                trailing={
                  booking ? (
                    <Button testID="event-book" size="md" variant="secondary" icon="open-outline" label={t('entity.book')} onPress={openBooking} />
                  ) : null
                }
              />
            ) : null}
            {card.organizer ? (
              <InfoRow
                icon={card.organizer.verified ? 'checkmark-circle' : 'people-circle-outline'}
                title={card.organizer.name}
                subtitle={card.organizer.verified ? t('entity.verified') : t('entity.organizer')}
                onPress={() => openOrganizer(card.organizer!.slug)}
              />
            ) : null}
          </InfoCard>

          {card.reasons.length ? (
            <View style={styles.reasons} accessible accessibilityLabel={`${t('discovery.event.why')}: ${card.reasons.join(', ')}`}>
              {card.reasons.map((r) => (
                <Badge key={r} tone="violet" icon="sparkles" label={r} />
              ))}
            </View>
          ) : null}
          {card.friendsGoing.count > 0 ? (
            <View style={styles.friends}>
              <AvatarStack users={card.friendsGoing.sample} total={card.friendsGoing.count} size={32} ringFirst />
              <Text variant="meta" tone="violet" style={styles.flex}>
                {tp('going.friendsGoing', card.friendsGoing.count)}
              </Text>
            </View>
          ) : null}
        </View>

        {!event && failed ? <ErrorState title={t('entity.errorTitle')} onRetry={() => void onRefresh()} /> : null}

        {description ? (
          <View style={styles.pad}>
            <Text variant="section" accessibilityRole="header">
              {t('entity.about')}
            </Text>
            <Text numberOfLines={expanded || !long ? undefined : 6} selectable>
              {description}
            </Text>
            {long ? (
              <PressableScale haptic="tick" onPress={() => setExpanded((e) => !e)} accessibilityLabel={expanded ? t('discovery.event.readLess') : t('discovery.event.readMore')} style={styles.link}>
                <Text variant="meta" tone="violet">
                  {expanded ? t('discovery.event.readLess') : t('discovery.event.readMore')}
                </Text>
              </PressableScale>
            ) : null}
          </View>
        ) : !event && !failed ? (
          <View style={styles.pad}>
            <Skeleton height={20} width="40%" />
            <Skeleton height={16} />
            <Skeleton height={16} width="85%" />
          </View>
        ) : null}

        {event && photos.length > 1 ? (
          <View style={styles.block}>
            <Text variant="section" accessibilityRole="header" style={styles.padX}>
              {t('discovery.event.photos')}
            </Text>
            <Gallery images={photos} />
          </View>
        ) : null}

        {location ? (
          <View style={styles.pad}>
            <Text variant="section" accessibilityRole="header">
              {t('discovery.event.location')}
            </Text>
            <MiniMap location={location} name={venueName ?? card.title} />
          </View>
        ) : null}

        <View style={styles.pad}>
          <Attendees eventId={card.id} goingCount={actions.goingCount} interestedCount={actions.interestedCount} />
          {card.saveCount > 0 ? (
            <Text variant="caption" tone="tertiary">
              {t('entity.savedCount', { count: card.saveCount })}
            </Text>
          ) : null}
          <View style={styles.social}>
            <Button
              testID="event-plan"
              size="md"
              variant="secondary"
              icon="people-circle-outline"
              label={t('discovery.event.planWithFriends')}
              onPress={() => requireSignIn('create', () => openCreatePlan({ eventId: card.id, venueId: card.venue?.id }))}
            />
            {open ? (
              <Button
                size="md"
                variant="secondary"
                icon="person-add-outline"
                label={t('discovery.event.invite')}
                onPress={() => requireSignIn('generic', () => setInvite(true))}
              />
            ) : null}
            {session.status === 'signedIn' && actions.attendance ? (
              <Button size="md" variant="secondary" icon="chatbubbles-outline" label={t('discovery.event.chat')} onPress={() => void eventChat()} />
            ) : null}
          </View>
        </View>

        <View style={styles.pad}>
          <Comments eventId={card.id} count={event?.commentCount ?? 0} />
        </View>

        {similar.data?.length ? (
          <View style={styles.block}>
            <Text variant="section" accessibilityRole="header" style={styles.padX}>
              {t('discovery.event.similar')}
            </Text>
            <Rail
              data={similar.data}
              keyFor={(e) => e.id}
              itemWidth={widths.event}
              renderItem={(e) => <EventCard event={e} surface="similar" onPress={() => openEvent(e, 'similar')} />}
            />
          </View>
        ) : null}

        <View style={[styles.pad, styles.foot]}>
          {source ? (
            <PressableScale
              disabled={!source.url?.startsWith('https://')}
              onPress={() => source.url && void WebBrowser.openBrowserAsync(source.url)}
              accessibilityRole={source.url ? 'link' : 'text'}
              accessibilityLabel={t('discovery.event.listedBy', { name: source.name })}
              style={styles.link}>
              <Text variant="caption" tone="tertiary">
                {[t('discovery.event.listedBy', { name: source.name }), checked ? t('discovery.event.checkedOn', { date: checked }) : null].filter(Boolean).join(' · ')}
              </Text>
            </PressableScale>
          ) : checked ? (
            <Text variant="caption" tone="tertiary">
              {t('discovery.event.checkedOn', { date: checked })}
            </Text>
          ) : null}
          {event?.canEdit ? (
            <Button size="md" variant="ghost" icon="create-outline" label={t('common.edit')} onPress={() => router.push({ pathname: '/create/event', params: { editId: card.id } } as unknown as Href)} />
          ) : null}
          <Button
            testID="event-report"
            size="md"
            variant="ghost"
            icon="flag-outline"
            label={t('discovery.event.report')}
            onPress={() => requireSignIn('generic', () => setReport({ type: 'event', id: card.id }))}
          />
        </View>
      </DetailScaffold>

      <ShareSheet event={card} url={url} visible={share} onClose={() => setShare(false)} />
      <PeoplePicker
        visible={invite}
        onClose={() => setInvite(false)}
        onSubmit={async (ids) => {
          try {
            await api.events.invite(card.id, ids);
            showToast({ message: t('discovery.event.invited'), icon: 'checkmark-circle' });
            setInvite(false);
          } catch {
            showToast({ message: t('errors.saveFailed'), icon: 'alert-circle' });
          }
        }}
      />
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  wide: { flex: 1.5 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loading: { gap: space[4] },
  pad: { paddingHorizontal: space[4], gap: space[3] },
  padX: { paddingHorizontal: space[4] },
  block: { gap: space[3] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], alignItems: 'center' },
  category: { borderRadius: radius.pill, paddingHorizontal: space[2], paddingVertical: 3 },
  categoryText: { color: '#FFFFFF' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  friends: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  social: { gap: space[2] },
  save: { width: 44, height: 44, borderRadius: 22 },
  foot: { alignItems: 'flex-start' },
});
