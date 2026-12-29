import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { space, type AttendanceStatus, type UserSummary } from '@irl/shared';
import { api } from '@/api/client';
import { useT } from '@/i18n/useT';
import { useSession } from '@/auth/session';
import { PressableScale } from '@/motion/PressableScale';
import { CountTicker } from '@/motion/CountTicker';
import { Sheet } from '@/ui/Sheet';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { AvatarStack } from '@/ui/Avatar';
import { Text } from '@/ui/Text';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/EmptyState';
import { UserRow } from '@/cards/cards';
import { PageFooter } from './listBits';
import { openUser } from './nav';

function useAttendees(eventId: string, status: AttendanceStatus, enabled: boolean) {
  const userId = useSession().user?.id ?? '';
  return useInfiniteQuery({
    queryKey: ['attendees', eventId, status, userId],
    queryFn: ({ pageParam }) => api.events.attendees(eventId, status, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/** Who's going: a preview stack, live counts and the full list in a sheet. */
export function Attendees({ eventId, goingCount, interestedCount }: { eventId: string; goingCount: number; interestedCount: number }) {
  const { t, tp } = useT();
  const [open, setOpen] = useState(false);
  const going = useAttendees(eventId, 'going', true);
  const people: UserSummary[] = going.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <View style={styles.wrap}>
      <Text variant="section" accessibilityRole="header">
        {t('discovery.event.attendees')}
      </Text>
      <View style={styles.counts}>
        <View style={styles.count} accessible accessibilityLabel={tp('discovery.event.goingCount', goingCount)}>
          <CountTicker count={goingCount} variant="headline" tone="violet" />
          <Text variant="caption" tone="secondary">
            {t('discovery.event.tabGoing')}
          </Text>
        </View>
        <View style={styles.count} accessible accessibilityLabel={tp('discovery.event.interestedCount', interestedCount)}>
          <CountTicker count={interestedCount} variant="headline" />
          <Text variant="caption" tone="secondary">
            {t('discovery.event.tabInterested')}
          </Text>
        </View>
      </View>
      {goingCount + interestedCount > 0 ? (
        <PressableScale
          testID="attendees-open"
          kind="card"
          haptic="tick"
          onPress={() => setOpen(true)}
          accessibilityLabel={t('discovery.event.seeEveryone')}
          style={styles.preview}>
          {people.length ? <AvatarStack users={people} total={Math.max(people.length, goingCount)} size={36} max={6} /> : null}
          <Text variant="meta" tone="violet">
            {t('discovery.event.seeEveryone')}
          </Text>
        </PressableScale>
      ) : (
        <Text variant="secondary" tone="secondary">
          {t('discovery.event.noAttendees')}
        </Text>
      )}
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('discovery.event.attendees')} snapPoints={[0.8]}>
        <AttendeeList eventId={eventId} goingCount={goingCount} interestedCount={interestedCount} onClose={() => setOpen(false)} />
      </Sheet>
    </View>
  );
}

function AttendeeList({ eventId, goingCount, interestedCount, onClose }: { eventId: string; goingCount: number; interestedCount: number; onClose: () => void }) {
  const { t } = useT();
  const [status, setStatus] = useState<AttendanceStatus>('going');
  const list = useAttendees(eventId, status, true);
  const people = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = status === 'going' ? goingCount : interestedCount;

  return (
    <View style={styles.fill}>
      <SegmentedControl
        segments={[
          { value: 'going', label: `${t('discovery.event.tabGoing')} · ${goingCount}` },
          { value: 'interested', label: `${t('discovery.event.tabInterested')} · ${interestedCount}` },
        ]}
        value={status}
        onChange={setStatus}
      />
      {list.isPending && !list.isPaused ? (
        <View style={styles.loading}>
          <Skeleton height={48} />
          <Skeleton height={48} />
          <Skeleton height={48} />
        </View>
      ) : list.isError || list.isPaused ? (
        <ErrorState title={t('errors.generic')} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          key={status}
          data={people}
          keyExtractor={(u) => u.id}
          style={styles.fill}
          renderItem={({ item }) => (
            <UserRow
              user={item}
              onPress={() => {
                onClose();
                openUser(item.username);
              }}
            />
          )}
          ListEmptyComponent={
            <Text variant="secondary" tone="secondary" align="center" style={styles.note}>
              {total === 0 ? t('discovery.event.noAttendees') : t('discovery.event.privateNote')}
            </Text>
          }
          ListFooterComponent={
            <View>
              <PageFooter
                show={Boolean(list.hasNextPage)}
                loading={list.isFetchingNextPage}
                failed={list.isFetchNextPageError}
                hasMore={Boolean(list.hasNextPage)}
                onRetry={() => void list.fetchNextPage()}
              />
              {!list.hasNextPage && people.length > 0 && total > people.length ? (
                <Text variant="caption" tone="tertiary" align="center" style={styles.note}>
                  {t('discovery.event.privateNote')}
                </Text>
              ) : null}
            </View>
          }
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[3] },
  fill: { flex: 1 },
  counts: { flexDirection: 'row', gap: space[7] },
  count: { alignItems: 'flex-start' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48 },
  loading: { gap: space[2], paddingTop: space[3] },
  note: { paddingVertical: space[4] },
});
