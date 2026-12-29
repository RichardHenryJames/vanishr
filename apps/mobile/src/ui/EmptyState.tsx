import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import Animated, { FadeIn } from 'react-native-reanimated';
import { space } from '@irl/shared';
import { emptyStateSvgs } from '@/brand/emptyStates.generated';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Text } from './Text';
import { Button } from './Button';

export type Illustration =
  | 'no-events'
  | 'no-results'
  | 'no-activity'
  | 'no-communities'
  | 'no-plans'
  | 'nobody-going'
  | 'offline'
  | 'error'
  | 'sign-in-required';

export interface EmptyStateProps {
  illustration: Illustration;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  testID?: string;
}

/** Calm illustration, one sentence about what will appear, and a way forward. Never a blank screen. */
export function EmptyState({ illustration, title, body, actionLabel, onAction, style, compact = false, testID }: EmptyStateProps) {
  const { isDark } = useTheme();
  const art = emptyStateSvgs[illustration];
  const xml = (isDark ? art?.dark : art?.light) ?? art?.light;
  const size = compact ? 112 : 176;
  return (
    <Animated.View testID={testID} entering={FadeIn.duration(220)} style={[styles.wrap, compact ? styles.compact : null, style]}>
      {xml ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <SvgXml xml={xml} width={size} height={size} />
        </View>
      ) : null}
      <Text variant="subsection" align="center" accessibilityRole="header">
        {title}
      </Text>
      <Text tone="secondary" align="center" variant="secondary">
        {body}
      </Text>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} size="md" style={styles.action} /> : null}
    </Animated.View>
  );
}

export function ErrorState({ title, body, onRetry, style }: { title: string; body?: string; onRetry: () => void; style?: StyleProp<ViewStyle> }) {
  const { t } = useT();
  return <EmptyState illustration="error" title={title} body={body ?? t('errors.network')} actionLabel={t('common.retry')} onAction={onRetry} style={style} />;
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', padding: space[7], gap: space[2] },
  compact: { padding: space[4] },
  action: { marginTop: space[3], alignSelf: 'center', minWidth: 180 },
});
