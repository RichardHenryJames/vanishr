import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { requireSignIn } from '@/auth/gate';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { isStatus, errorText } from './errors';
import { goBack } from './nav';

export function RowsSkeleton({ rows = 6, avatar = true }: { rows?: number; avatar?: boolean }) {
  return (
    <View style={styles.rows}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          {avatar ? <Skeleton width={44} height={44} radius={22} /> : null}
          <View style={styles.lines}>
            <Skeleton width="70%" height={14} />
            <Skeleton width="45%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function CardsSkeleton({ count = 3, style }: { count?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.cards, style]}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.lines}>
          <Skeleton height={150} radius={radius.card} />
          <Skeleton width="65%" height={18} />
          <Skeleton width="40%" height={12} />
        </View>
      ))}
    </View>
  );
}

export function DetailSkeleton() {
  return (
    <View style={styles.detail}>
      <Skeleton height={180} radius={radius.card} />
      <Skeleton width="80%" height={28} />
      <Skeleton width="50%" height={14} />
      <Skeleton height={72} radius={radius.card} />
      <Skeleton height={72} radius={radius.card} />
      <Skeleton height={52} radius={radius.md} />
    </View>
  );
}

/** Error state of a detail screen: a removed or private thing reads as "not available", everything else offers a retry. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useT();
  if (isStatus(error, 404) || isStatus(error, 403) || isStatus(error, 410)) {
    return <EmptyState illustration="no-results" title={t('social.common.notFoundTitle')} body={t('social.common.notFoundBody')} actionLabel={t('common.back')} onAction={() => goBack()} />;
  }
  return <ErrorState title={t('social.common.errorTitle')} body={errorText(error)} onRetry={onRetry} />;
}

export function SignedOut({ title, body, onSignedIn }: { title?: string; body?: string; onSignedIn?: () => void }) {
  const { t } = useT();
  return (
    <EmptyState
      testID="signed-out"
      illustration="sign-in-required"
      title={title ?? t('social.common.signInTitle')}
      body={body ?? t('social.common.signInBody')}
      actionLabel={t('common.signIn')}
      onAction={() => requireSignIn('generic', () => onSignedIn?.())}
    />
  );
}

const styles = StyleSheet.create({
  rows: { paddingHorizontal: space[4], gap: space[4], paddingTop: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  lines: { flex: 1, gap: space[2] },
  cards: { paddingHorizontal: space[4], gap: space[5], paddingTop: space[3] },
  detail: { padding: space[4], gap: space[3] },
});
