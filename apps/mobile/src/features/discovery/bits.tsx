import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';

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
  text: { flex: 1 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space[4], minHeight: 52 },
});
