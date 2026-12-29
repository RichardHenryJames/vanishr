import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';

/** Skeletons shaped like the cards they stand in for. */
export function CardSkeletons({ count = 3, compact = false }: { count?: number; compact?: boolean }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }, (_, i) =>
        compact ? (
          <View key={i} style={styles.row}>
            <Skeleton width={84} height={84} radius={radius.md} />
            <View style={styles.lines}>
              <Skeleton width="40%" height={14} />
              <Skeleton width="85%" height={18} />
              <Skeleton width="60%" height={12} />
            </View>
          </View>
        ) : (
          <View key={i} style={styles.card}>
            <Skeleton height={200} radius={radius.card} />
            <Skeleton width="45%" height={14} />
            <Skeleton width="80%" height={20} />
          </View>
        ),
      )}
    </View>
  );
}

/** Spinner while the next page loads, a retry if it failed, and a quiet end marker. */
export function PageFooter({ loading, failed, hasMore, onRetry, show }: { loading: boolean; failed: boolean; hasMore: boolean; onRetry: () => void; show: boolean }) {
  const { colors } = useTheme();
  const { t } = useT();
  if (!show) return null;
  if (loading) return <ActivityIndicator style={styles.footer} color={colors.violet} accessibilityLabel={t('common.loading')} />;
  if (failed) {
    return (
      <PressableScale onPress={onRetry} accessibilityLabel={t('discovery.common.loadMoreFailed')} style={styles.footer}>
        <Text variant="secondary" tone="violet" align="center">
          {t('discovery.common.loadMoreFailed')}
        </Text>
      </PressableScale>
    );
  }
  if (hasMore) return <View style={styles.footer} />;
  return (
    <Text variant="caption" tone="tertiary" align="center" style={styles.footer}>
      {t('discovery.common.end')}
    </Text>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: space[4], gap: space[4] },
  card: { gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  lines: { flex: 1, gap: space[2] },
  footer: { minHeight: 56, justifyContent: 'center', paddingVertical: space[3] },
});
