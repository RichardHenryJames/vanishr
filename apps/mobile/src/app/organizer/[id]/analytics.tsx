import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Animated, { FadeIn } from 'react-native-reanimated';
import { radius, space, type OrganizerAnalytics } from '@irl/shared';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { CountTicker } from '@/motion/CountTicker';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { EmptyState } from '@/ui/EmptyState';
import { keys } from '@/features/social/kit/keys';
import { go, paths } from '@/features/social/kit/nav';
import { DetailSkeleton, LoadError, SignedOut } from '@/features/social/kit/states';
import { EventBars, Funnel } from '@/features/social/organiser/Charts';

const PERIODS = ['7', '30', '90'] as const;
const METRICS = ['impressions', 'views', 'saves', 'interested', 'going', 'shares'] as const;

export default function Analytics() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useSession().status === 'signedIn';
  const { colors } = useTheme();
  const { t } = useT();
  const [days, setDays] = useState<(typeof PERIODS)[number]>('30');
  const data = useQuery({ queryKey: keys.analytics(id, Number(days)), queryFn: () => api.organizers.analytics(id, Number(days)), enabled: signedIn, placeholderData: keepPreviousData });

  return (
    <Screen title={t('social.analytics.title')} back testID="analytics">
      {!signedIn ? (
        <SignedOut />
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
          <SegmentedControl
            accessibilityLabel={t('social.analytics.period')}
            value={days}
            onChange={setDays}
            segments={PERIODS.map((p) => ({ value: p, label: t('social.analytics.days', { count: p }) }))}
          />
          {data.isError && !data.data ? (
            <LoadError error={data.error} onRetry={() => void data.refetch()} />
          ) : !data.data ? (
            <DetailSkeleton />
          ) : (
            <Report report={data.data} surface={colors.surfaceRaised} />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function Report({ report, surface }: { report: OrganizerAnalytics; surface: string }) {
  const { t } = useT();
  const { totals, events } = report;
  if (METRICS.every((m) => totals[m] === 0)) return <EmptyState illustration="no-activity" title={t('social.analytics.emptyTitle')} body={t('social.analytics.emptyBody')} />;
  const max = Math.max(1, ...events.map((e) => Math.max(e.views, e.going)));
  const percent = totals.views > 0 ? Math.min(100, Math.round((totals.going / totals.views) * 100)) : 0;
  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.report}>
      <View style={styles.tiles}>
        {METRICS.map((m, i) => (
          <Entrance key={m} index={i} style={styles.tileWrap}>
            <View style={[styles.tile, { backgroundColor: surface }]} accessible accessibilityLabel={t('social.analytics.chartLabel', { label: t(`social.analytics.${m}`), value: totals[m] })}>
              <CountTicker count={totals[m]} variant="section" />
              <Text variant="caption" tone="secondary" numberOfLines={2}>
                {t(`social.analytics.${m}`)}
              </Text>
            </View>
          </Entrance>
        ))}
      </View>
      <View style={[styles.card, { backgroundColor: surface }]}>
        <Text variant="subsection" accessibilityRole="header">
          {t('social.analytics.funnel')}
        </Text>
        <Funnel
          steps={(['impressions', 'views', 'saves', 'interested', 'going'] as const).map((m) => ({ label: t(`social.analytics.${m}`), value: totals[m] }))}
        />
        <Text variant="secondary" tone="secondary">
          {t('social.analytics.conversion', { percent })}
        </Text>
      </View>
      {events.length ? (
        <View style={[styles.card, { backgroundColor: surface }]}>
          <Text variant="subsection" accessibilityRole="header">
            {t('social.analytics.perEvent')}
          </Text>
          {events.slice(0, 10).map((e, i) => (
            <EventBars
              key={e.eventId}
              title={e.title}
              views={e.views}
              going={e.going}
              max={max}
              index={i}
              onPress={e.slug && e.citySlug ? () => go(paths.event(e.citySlug!, e.slug!)) : undefined}
            />
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  body: { padding: space[4], gap: space[4], paddingBottom: space[9] },
  report: { gap: space[4] },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  tileWrap: { flexBasis: '30%', flexGrow: 1 },
  tile: { borderRadius: radius.card, padding: space[3], alignItems: 'flex-start', minHeight: 76 },
  card: { borderRadius: radius.card, padding: space[4], gap: space[3] },
});
