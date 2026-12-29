import { StyleSheet, View } from 'react-native';
import { space, type PlanSummary } from '@irl/shared';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { useT } from '@/i18n/useT';
import { PlanCard } from '@/cards/cards';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/IconButton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { Badge } from '@/ui/Badge';
import { keys } from '@/features/social/kit/keys';
import { useInfinitePage } from '@/features/social/kit/data';
import { go, paths } from '@/features/social/kit/nav';
import { errorText } from '@/features/social/kit/errors';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { CardsSkeleton, SignedOut } from '@/features/social/kit/states';

type Row = { type: 'header'; title: string } | { type: 'plan'; plan: PlanSummary; invited: boolean };

export default function Plans() {
  const { t } = useT();
  const signedIn = useSession().status === 'signedIn';
  const plans = useInfinitePage(keys.myPlans, (cursor) => api.me.plans(cursor), { enabled: signedIn });

  const create = <IconButton icon="add" label={t('social.plan.new')} testID="plans-new" onPress={() => go('/create/plan')} />;
  if (!signedIn) {
    return (
      <Screen title={t('social.plan.listTitle')} back>
        <SignedOut />
      </Screen>
    );
  }

  const invited = plans.items.filter((p) => p.me?.status === 'invited');
  const rest = plans.items.filter((p) => p.me?.status !== 'invited');
  const rows: Row[] = [
    ...(invited.length ? [{ type: 'header' as const, title: t('social.plan.needsYou') }] : []),
    ...invited.map((plan) => ({ type: 'plan' as const, plan, invited: true })),
    ...(invited.length && rest.length ? [{ type: 'header' as const, title: t('social.plan.listTitle') }] : []),
    ...rest.map((plan) => ({ type: 'plan' as const, plan, invited: false })),
  ];

  return (
    <Screen title={t('social.plan.listTitle')} back right={create} testID="plans">
      {plans.isPending ? (
        <CardsSkeleton count={3} />
      ) : plans.isError && !plans.items.length ? (
        <ErrorState title={t('social.common.errorTitle')} body={errorText(plans.error)} onRetry={() => void plans.refetch()} />
      ) : (
        <RefreshList
          data={rows}
          keyExtractor={(r, i) => (r.type === 'header' ? `h${i}` : r.plan.id)}
          onRefresh={() => plans.refetch()}
          onEndReached={plans.loadMore}
          loadingMore={plans.isFetchingNextPage}
          ListEmptyComponent={<EmptyState illustration="no-plans" title={t('social.plan.emptyTitle')} body={t('social.plan.emptyBody')} actionLabel={t('social.plan.new')} onAction={() => go('/create/plan')} />}
          renderItem={({ item, index }) =>
            item.type === 'header' ? (
              <Text variant="subsection" style={styles.header} accessibilityRole="header">
                {item.title}
              </Text>
            ) : (
              <Entrance index={index} style={styles.item}>
                <View>
                  <PlanCard testID={`plan-${item.plan.id}`} plan={item.plan} onPress={() => go(paths.plan(item.plan.id))} />
                  {item.invited ? <Badge tone="violet" label={t('social.plan.invitedBy', { name: item.plan.host.displayName })} style={styles.badge} /> : null}
                </View>
              </Entrance>
            )
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: space[2] },
  item: { paddingHorizontal: space[4], paddingBottom: space[3] },
  badge: { marginTop: space[1] },
});
