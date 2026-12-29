import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useOffline } from '@/hooks/useOffline';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';

/** Shown over cached content when the device has no connection. */
export function OfflineNotice({ style }: { style?: StyleProp<ViewStyle> }) {
  const offline = useOffline();
  const { colors } = useTheme();
  const { t } = useT();
  if (!offline) return null;
  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      exiting={FadeOutUp.duration(160)}
      accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: colors.surfaceSunken }, style]}>
      <Icon name="cloud-offline-outline" size={18} color={colors.textSecondary} />
      <Text variant="secondary" tone="secondary" style={styles.text}>
        {t('offline.banner')}
      </Text>
    </Animated.View>
  );
}

/** The search entry point used on Home and Explore. */
export function SearchPill({ label, onPress, style }: { label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <PressableScale testID="search-pill" kind="card" haptic="tick" onPress={onPress} accessibilityRole="search" accessibilityLabel={label} style={style}>
      <View style={[styles.pill, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <Icon name="search" size={20} color={colors.textSecondary} />
        <Text tone="secondary" numberOfLines={1} style={styles.text}>
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radius.md, paddingHorizontal: space[3], paddingVertical: space[2], minHeight: 44 },
  text: { flex: 1 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space[4], minHeight: 52 },
});
