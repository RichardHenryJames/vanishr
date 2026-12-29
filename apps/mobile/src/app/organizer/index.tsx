import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { radius, space } from '@irl/shared';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Button } from '@/ui/Button';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { keys } from '@/features/social/kit/keys';
import { go } from '@/features/social/kit/nav';
import { errorText } from '@/features/social/kit/errors';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { RowsSkeleton, SignedOut } from '@/features/social/kit/states';
import { OrganizerLogo, VerificationBadge } from '@/features/social/organiser/parts';

export default function OrganiserHome() {
  const { colors } = useTheme();
  const { t } = useT();
  const signedIn = useSession().status === 'signedIn';
  const organisers = useQuery({ queryKey: keys.myOrganizers, queryFn: () => api.me.organizers(), enabled: signedIn });
  return (
    <Screen title={t('social.organiser.title')} back testID="organiser-home">
      {!signedIn ? (
        <SignedOut />
      ) : organisers.isPending ? (
        <RowsSkeleton rows={3} />
      ) : organisers.isError ? (
        <ErrorState title={t('social.common.errorTitle')} body={errorText(organisers.error)} onRetry={() => void organisers.refetch()} />
      ) : (
        <RefreshList
          data={organisers.data}
          keyExtractor={(o) => o.id}
          onRefresh={() => organisers.refetch()}
          ListHeaderComponent={
            organisers.data.length ? (
              <Text variant="subsection" style={styles.header} accessibilityRole="header">
                {t('social.organiser.mine')}
              </Text>
            ) : undefined
          }
          ListEmptyComponent={<EmptyState illustration="no-events" title={t('social.organiser.emptyTitle')} body={t('social.organiser.emptyBody')} actionLabel={t('social.organiser.create')} onAction={() => go('/organizer/new')} />}
          ListFooterComponent={
            organisers.data.length ? <Button testID="organiser-new" label={t('social.organiser.create')} variant="secondary" icon="add" onPress={() => go('/organizer/new')} style={styles.footer} /> : undefined
          }
          renderItem={({ item, index }) => (
            <Entrance index={index} style={styles.item}>
              <PressableScale testID={`organiser-${index}`} kind="card" onPress={() => go(`/organizer/${item.id}`)} accessibilityLabel={item.name} style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
                <OrganizerLogo organizer={item} />
                <View style={styles.flex}>
                  <Text variant="bodyStrong" numberOfLines={2}>
                    {item.name}
                  </Text>
                  <VerificationBadge status={item.verificationStatus} />
                </View>
                <Icon name="chevron-forward" color={colors.textTertiary} />
              </PressableScale>
            </Entrance>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: space[1] },
  header: { paddingHorizontal: space[4], paddingVertical: space[2] },
  item: { paddingHorizontal: space[4], paddingBottom: space[3] },
  card: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[3], minHeight: 80 },
  footer: { marginHorizontal: space[4], marginTop: space[2] },
});
