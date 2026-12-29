import { useState } from 'react';
import { StyleSheet, View, ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { radius, space, type EventStatus, type OrganizerDetail, type OrganizerEvent } from '@irl/shared';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT, tNow } from '@/i18n/useT';
import { EventCard } from '@/cards/EventCard';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Icon, type IconName } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Sheet } from '@/ui/Sheet';
import { TextField } from '@/ui/TextField';
import { Badge, type BadgeTone } from '@/ui/Badge';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { keys } from '@/features/social/kit/keys';
import { useInfinitePage } from '@/features/social/kit/data';
import { go, paths } from '@/features/social/kit/nav';
import { errorText, failToast, fieldErrors, isStatus } from '@/features/social/kit/errors';
import { ActionSheet, type SheetAction } from '@/features/social/kit/actions';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { DetailSkeleton, LoadError, RowsSkeleton, SignedOut } from '@/features/social/kit/states';
import { OrganizerLogo, VerificationBadge } from '@/features/social/organiser/parts';

const STATUS: Record<EventStatus, { key: 'statusPublished' | 'statusPending' | 'statusCancelled' | 'statusCompleted' | 'statusDraft' | 'statusRejected' | 'statusRemoved'; tone: BadgeTone }> = {
  published: { key: 'statusPublished', tone: 'accent' },
  pending_review: { key: 'statusPending', tone: 'violet' },
  cancelled: { key: 'statusCancelled', tone: 'danger' },
  completed: { key: 'statusCompleted', tone: 'neutral' },
  draft: { key: 'statusDraft', tone: 'neutral' },
  rejected: { key: 'statusRejected', tone: 'danger' },
  removed: { key: 'statusRemoved', tone: 'danger' },
};

const FILTERS = [undefined, 'published', 'pending_review', 'rejected', 'cancelled', 'completed'] as const;

/** A short text to send with a confirmation: a verification proof, an update to guests or a cancellation reason. */
function TextForm({ label, placeholder, hint, min, max, submitLabel, danger, errorMessage, onSubmit }: { label: string; placeholder?: string; hint?: string; min: number; max: number; submitLabel: string; danger?: boolean; errorMessage: string; onSubmit: (text: string) => Promise<string | null> }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = () => {
    const value = text.trim();
    if (value.length < min) {
      setError(errorMessage);
      haptics.error();
      return;
    }
    setBusy(true);
    void onSubmit(value).then((failure) => {
      setBusy(false);
      setError(failure);
    });
  };
  return (
    <View style={styles.form}>
      {hint ? (
        <Text variant="secondary" tone="secondary">
          {hint}
        </Text>
      ) : null}
      <TextField testID="organiser-text" label={label} placeholder={placeholder} value={text} maxLength={max} multiline inputStyle={styles.multiline} onChangeText={setText} error={error} />
      <Button testID="organiser-text-send" label={submitLabel} variant={danger ? 'danger' : 'primary'} loading={busy} onPress={submit} />
    </View>
  );
}

export default function OrganiserDashboard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useSession().status === 'signedIn';
  const { t } = useT();
  const organiser = useQuery({ queryKey: keys.organizer(id), queryFn: () => api.organizers.get(id), enabled: signedIn });
  if (!signedIn || !organiser.data || !organiser.data.canEdit) {
    return (
      <Screen back title={t('social.organiser.title')}>
        {!signedIn ? (
          <SignedOut />
        ) : organiser.isError ? (
          <LoadError error={organiser.error} onRetry={() => void organiser.refetch()} />
        ) : organiser.data ? (
          <Text tone="secondary" align="center" style={styles.notice}>
            {t('social.organiser.notMember')}
          </Text>
        ) : (
          <DetailSkeleton />
        )}
      </Screen>
    );
  }
  return <Dashboard organiser={organiser.data} refetch={organiser.refetch} />;
}

function Tile({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale testID={testID} kind="card" haptic="tick" onPress={onPress} accessibilityLabel={label} style={[styles.tile, { backgroundColor: colors.surfaceRaised }]}>
      <Icon name={icon} size={24} color={colors.violet} />
      <Text variant="meta" align="center" numberOfLines={2}>
        {label}
      </Text>
    </PressableScale>
  );
}

function Dashboard({ organiser: o, refetch }: { organiser: OrganizerDetail; refetch: () => Promise<unknown> }) {
  const { colors } = useTheme();
  const { t, tp } = useT();
  const client = useQueryClient();
  const [filter, setFilter] = useState<EventStatus | undefined>(undefined);
  const events = useInfinitePage([...keys.organizerEvents(o.id), filter ?? 'all'], (cursor) => api.organizers.events(o.id, { status: filter, cursor }));
  const [selected, setSelected] = useState<OrganizerEvent | null>(null);
  const [verify, setVerify] = useState(false);
  const [announce, setAnnounce] = useState<OrganizerEvent | null>(null);
  const [cancel, setCancel] = useState<OrganizerEvent | null>(null);

  const send = useMutation({
    mutationFn: ({ eventId, message }: { eventId: string; message: string }) => api.organizers.announce(o.id, eventId, message),
  });

  const sendAnnouncement = async (event: OrganizerEvent, message: string): Promise<string | null> => {
    try {
      const { recipients } = await send.mutateAsync({ eventId: event.id, message });
      haptics.success();
      setAnnounce(null);
      showToast({ message: tp('social.organiser.announceSent', recipients), icon: 'megaphone' });
      return null;
    } catch (error) {
      if (isStatus(error, 429)) return tNow('social.organiser.announceLimit');
      return fieldErrors(error).message ?? errorText(error);
    }
  };

  const cancelEvent = async (event: OrganizerEvent, reason: string): Promise<string | null> => {
    try {
      await api.events.cancel(event.id, reason);
      haptics.warning();
      setCancel(null);
      showToast({ message: tNow('social.organiser.cancelled'), icon: 'close-circle' });
      void client.invalidateQueries({ queryKey: keys.organizerEvents(o.id) });
      void refetch();
      void client.invalidateQueries({ queryKey: ['event'] });
      return null;
    } catch (error) {
      return fieldErrors(error).reason ?? errorText(error);
    }
  };

  const requestVerification = async (evidence: string): Promise<string | null> => {
    try {
      await api.organizers.requestVerification(o.id, evidence);
      haptics.success();
      setVerify(false);
      showToast({ message: tNow('social.organiser.requestSent'), icon: 'checkmark-circle' });
      void refetch();
      return null;
    } catch (error) {
      failToast(error);
      return fieldErrors(error).evidence ?? errorText(error);
    }
  };

  const actions: SheetAction[] = selected
    ? [
        { key: 'view', label: t('social.organiser.view'), icon: 'eye-outline', onPress: () => go(paths.event(selected.citySlug, selected.slug)) },
        ...(selected.status !== 'cancelled' && selected.status !== 'completed' && selected.status !== 'removed'
          ? [{ key: 'edit', label: selected.status === 'rejected' ? t('social.organiser.resubmit') : t('social.organiser.edit'), icon: 'create-outline' as const, onPress: () => go(`/create/event?editId=${selected.id}`) }]
          : []),
        ...(selected.status === 'published'
          ? [
              { key: 'announce', label: t('social.organiser.announce'), icon: 'megaphone-outline' as const, onPress: () => setAnnounce(selected) },
              { key: 'cancel', label: t('social.organiser.cancelEvent'), icon: 'close-circle-outline' as const, destructive: true, onPress: () => setCancel(selected) },
            ]
          : []),
      ]
    : [];

  const header = (
    <View style={styles.headerBlock}>
      <View style={styles.identity}>
        <OrganizerLogo organizer={o} size={72} />
        <View style={styles.flex}>
          <Text variant="section" accessibilityRole="header" numberOfLines={3}>
            {o.name}
          </Text>
          <VerificationBadge status={o.verificationStatus} />
        </View>
      </View>
      <View style={styles.tiles}>
        <Tile testID="organiser-create-event" icon="add-circle" label={t('social.organiser.createEvent')} onPress={() => go(`/create/event?organizerId=${o.id}`)} />
        <Tile testID="organiser-analytics" icon="bar-chart" label={t('social.organiser.analytics')} onPress={() => go(`/organizer/${o.id}/analytics`)} />
        <Tile icon="globe-outline" label={t('social.organiser.publicPage')} onPress={() => go(paths.organizer(o.slug))} />
        <Tile icon="create-outline" label={t('social.organiser.editTitle')} onPress={() => go(`/organizer/new?editId=${o.id}`)} />
      </View>
      {o.verificationStatus === 'none' || o.verificationStatus === 'rejected' ? (
        <View style={[styles.verify, { backgroundColor: colors.violetSoft }]}>
          <Text variant="subsection">{t('social.organiser.verifyTitle')}</Text>
          <Text variant="secondary">{t('social.organiser.verifyBody')}</Text>
          <Button testID="organiser-verify" label={t('social.organiser.verifyTitle')} size="md" onPress={() => setVerify(true)} />
        </View>
      ) : null}
      <Text variant="section" accessibilityRole="header">
        {t('social.organiser.events')}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {FILTERS.map((status) => (
          <Chip
            key={status ?? 'all'}
            testID={`organiser-filter-${status ?? 'all'}`}
            label={status ? t(`social.organiser.${STATUS[status].key}`) : t('social.organiser.filterAll')}
            selected={filter === status}
            onPress={() => setFilter(status)}
          />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <Screen back title={t('social.organiser.title')} testID="organiser-dashboard">
      <RefreshList
        data={events.items}
        keyExtractor={(e) => e.id}
        onRefresh={() => Promise.all([events.refetch(), refetch()])}
        onEndReached={events.loadMore}
        loadingMore={events.isFetchingNextPage}
        ListHeaderComponent={header}
        ListEmptyComponent={
          events.isPending ? (
            <RowsSkeleton rows={3} />
          ) : (
            <Text tone="secondary" align="center" style={styles.notice}>
              {events.isError ? errorText(events.error) : filter ? t('social.organiser.noneHere') : t('social.organiser.noEvents')}
            </Text>
          )
        }
        renderItem={({ item, index }) => (
          <Entrance index={index} style={styles.item}>
            <View style={[styles.event, { backgroundColor: colors.surfaceRaised }]}>
              <View style={styles.eventTop}>
                <Badge tone={STATUS[item.status].tone} label={t(`social.organiser.${STATUS[item.status].key}`)} />
                <Text variant="caption" tone="secondary" style={styles.flex}>
                  {tp('social.organiser.going', item.goingCount)}
                </Text>
                <IconButton testID={`event-actions-${index}`} icon="ellipsis-horizontal" label={`${t('social.organiser.actions')}: ${item.title}`} onPress={() => setSelected(item)} />
              </View>
              <EventCard event={item} variant="compact" onPress={() => go(paths.event(item.citySlug, item.slug))} />
              {item.status === 'pending_review' ? (
                <Text variant="caption" tone="secondary" style={styles.note}>
                  {t('social.organiser.pendingHint')}
                </Text>
              ) : null}
              {item.status === 'rejected' ? (
                <View style={[styles.rejected, { backgroundColor: colors.dangerSoft }]}>
                  {item.rejectionReason ? (
                    <>
                      <Text variant="meta" weight={800}>
                        {t('social.organiser.rejectedWhy')}
                      </Text>
                      <Text variant="secondary">{item.rejectionReason}</Text>
                    </>
                  ) : null}
                  <Text variant="caption" tone="secondary">
                    {t('social.organiser.resubmitHint')}
                  </Text>
                  <Button testID={`event-resubmit-${index}`} label={t('social.organiser.resubmit')} size="md" variant="secondary" icon="create-outline" onPress={() => go(`/create/event?editId=${item.id}`)} />
                </View>
              ) : null}
            </View>
          </Entrance>
        )}
      />
      <ActionSheet visible={selected !== null} onClose={() => setSelected(null)} title={selected?.title} actions={actions} />
      <Sheet visible={verify} onClose={() => setVerify(false)} title={t('social.organiser.verifyTitle')}>
        <TextForm label={t('social.organiser.evidence')} hint={t('social.organiser.verifyBody')} min={10} max={2000} errorMessage={t('social.organiser.errEvidence')} submitLabel={t('social.organiser.sendRequest')} onSubmit={requestVerification} />
      </Sheet>
      <Sheet visible={announce !== null} onClose={() => setAnnounce(null)} title={t('social.organiser.announceTitle')}>
        {announce ? (
          <TextForm
            key={announce.id}
            label={announce.title}
            placeholder={t('social.organiser.announcePlaceholder')}
            hint={t('social.organiser.announceHint')}
            min={3}
            max={500}
            errorMessage={t('social.organiser.errReason')}
            submitLabel={t('social.organiser.announce')}
            onSubmit={(text) => sendAnnouncement(announce, text)}
          />
        ) : null}
      </Sheet>
      <Sheet visible={cancel !== null} onClose={() => setCancel(null)} title={t('social.organiser.cancelTitle')}>
        {cancel ? (
          <TextForm
            key={cancel.id}
            label={t('social.organiser.cancelReason')}
            hint={t('social.organiser.cancelBody')}
            min={3}
            max={500}
            danger
            errorMessage={t('social.organiser.errReason')}
            submitLabel={t('social.organiser.cancelEvent')}
            onSubmit={(reason) => cancelEvent(cancel, reason)}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: space[1] },
  notice: { padding: space[6] },
  headerBlock: { paddingHorizontal: space[4], gap: space[4], paddingBottom: space[3] },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  tile: { flexBasis: '46%', flexGrow: 1, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center', gap: space[1], padding: space[3], minHeight: 84 },
  verify: { borderRadius: radius.card, padding: space[4], gap: space[2] },
  item: { paddingHorizontal: space[4], paddingBottom: space[3] },
  event: { borderRadius: radius.card, padding: space[2], gap: space[1] },
  eventTop: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingLeft: space[1] },
  filters: { gap: space[2] },
  note: { paddingHorizontal: space[1] },
  rejected: { borderRadius: radius.md, padding: space[3], gap: space[2] },
  form: { gap: space[3], paddingBottom: space[3] },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
});
