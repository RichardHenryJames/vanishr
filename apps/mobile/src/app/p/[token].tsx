import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { brand, radius, space, type PlanPreview } from '@irl/shared';
import { api } from '@/api/client';
import { requireSignIn } from '@/auth/gate';
import { useSession } from '@/auth/session';
import { track } from '@/analytics/track';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { deviceTimeZone, eventWhen } from '@/util/dates';
import { keys } from '@/features/social/kit/keys';
import { errorText, failToast, isStatus } from '@/features/social/kit/errors';
import { go, paths, replaceWith } from '@/features/social/kit/nav';
import { StickyFooter } from '@/features/social/kit/form';
import { DetailSkeleton } from '@/features/social/kit/states';

function joinBlock(preview: PlanPreview): 'closed' | 'full' | 'invite' | null {
  if (preview.status === 'cancelled' || preview.status === 'completed') return 'closed';
  if (preview.memberCount >= preview.maxMembers) return 'full';
  return preview.joinable ? null : 'invite';
}

/** Public preview behind a share link: who is planning what, never the member list. */
export default function SharedPlan() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const client = useQueryClient();
  const signedIn = useSession().status === 'signedIn';
  const preview = useQuery({ queryKey: keys.planPreview(token), queryFn: () => api.plans.preview(token) });

  const join = useMutation({
    mutationFn: () => api.plans.joinShared(token),
    onSuccess: (plan) => {
      client.setQueryData(keys.plan(plan.id), plan);
      void client.invalidateQueries({ queryKey: keys.myPlans });
      track('plan_joined', { entityType: 'plan', entityId: plan.id });
      showToast({ message: t('social.plan.joinedToast'), icon: 'sparkles' });
      replaceWith(`${paths.plan(plan.id)}?joined=1`);
    },
    onError: (error) => {
      void preview.refetch();
      failToast(error, () => join.mutate(), errorText(error));
    },
  });

  if (!preview.data) {
    return (
      <Screen back>
        {preview.isError ? (
          isStatus(preview.error, 404) ? (
            <EmptyState illustration="no-plans" title={t('social.plan.previewMissingTitle')} body={t('social.plan.previewMissingBody')} actionLabel={t('entity.goHome')} onAction={() => replaceWith('/home')} />
          ) : (
            <ErrorState title={t('social.common.errorTitle')} body={errorText(preview.error)} onRetry={() => void preview.refetch()} />
          )
        ) : (
          <DetailSkeleton />
        )}
      </Screen>
    );
  }

  const p = preview.data;
  const block = joinBlock(p);
  const when = p.startsAt ? eventWhen(p.startsAt, p.timeZone ?? deviceTimeZone(), lang) : p.timeLabel;
  const filled = Math.min(1, p.memberCount / Math.max(1, p.maxMembers));

  return (
    <Screen back testID="plan-preview">
      <Animated.ScrollView contentContainerStyle={styles.body}>
        <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.hero}>
          <LinearGradient colors={[brand.violet, brand.midnight]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Animated.View entering={ZoomIn.delay(120).springify().damping(12)}>
            <Avatar user={p.host} size={76} ring />
          </Animated.View>
          <Text variant="label" tone="onDark">
            {t('social.plan.previewTitle')}
          </Text>
          <Text variant="secondary" tone="onDark" align="center">
            {t('social.plan.previewBy', { name: p.host.displayName })}
          </Text>
          <Text variant="headline" tone="onDark" align="center" accessibilityRole="header">
            {p.title}
          </Text>
          {when ? <Badge tone="accent" icon="time" label={when} style={styles.when} /> : null}
          <Badge tone="onImage" label={t(`plans.status_${p.status}`)} style={styles.when} />
        </Animated.View>

        <View style={[styles.spots, { backgroundColor: colors.surfaceRaised }]} accessible accessibilityLabel={t('social.plan.spots', { count: p.memberCount, max: p.maxMembers })}>
          <View style={styles.spotsRow}>
            <Icon name="people" size={18} color={colors.violet} />
            <Text variant="bodyStrong" style={styles.flex}>
              {tp('social.plan.membersIn', p.memberCount)}
            </Text>
            <Text variant="caption" tone="secondary">
              {t('social.plan.spots', { count: p.memberCount, max: p.maxMembers })}
            </Text>
          </View>
          <View style={[styles.track, { backgroundColor: colors.surfaceSunken }]}>
            <View style={[styles.fill, { width: `${filled * 100}%`, backgroundColor: colors.accent }]} />
          </View>
        </View>

        {p.options.length > 0 ? (
          <View style={styles.options}>
            <Text variant="section" accessibilityRole="header">
              {t('social.plan.optionsPreview')}
            </Text>
            {p.options.map((o, i) => (
              <Entrance key={`${o.title}-${i}`} index={i}>
                <View style={[styles.option, { backgroundColor: colors.surfaceRaised }]}>
                  <View style={[styles.thumb, { backgroundColor: colors.violetSoft }]}>
                    {o.coverUrl ? <Image source={{ uri: o.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : <Icon name="sparkles" size={22} color={colors.violet} />}
                  </View>
                  <Text variant="bodyStrong" style={styles.flex} numberOfLines={3}>
                    {o.title}
                  </Text>
                </View>
              </Entrance>
            ))}
          </View>
        ) : null}
      </Animated.ScrollView>
      <StickyFooter>
        {block === null ? (
          <Button testID="preview-join" label={t('social.plan.join')} icon="enter-outline" loading={join.isPending} onPress={() => requireSignIn('generic', () => join.mutate())} />
        ) : (
          <>
            <Text variant="secondary" tone="secondary" align="center">
              {block === 'closed' ? t('social.plan.joinClosed') : block === 'full' ? t('social.plan.joinFull') : t('social.plan.joinInviteOnly')}
            </Text>
            {signedIn ? <Button label={t('social.plan.openPlans2')} variant="secondary" onPress={() => go('/plans')} /> : null}
          </>
        )}
      </StickyFooter>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: space[4], paddingBottom: space[7], gap: space[4] },
  hero: { borderRadius: radius.xl, overflow: 'hidden', alignItems: 'center', gap: space[2], paddingVertical: space[6], paddingHorizontal: space[4] },
  when: { alignSelf: 'center' },
  spots: { borderRadius: radius.card, padding: space[3], gap: space[2] },
  spotsRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  options: { gap: space[2] },
  option: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[2] },
  thumb: { width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
