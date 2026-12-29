import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';
import { Icon, type IconName } from './Icon';

export type BadgeTone = 'neutral' | 'accent' | 'violet' | 'warning' | 'danger' | 'onImage';

export function Badge({ label, tone = 'neutral', icon, style }: { label: string; tone?: BadgeTone; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const look = {
    neutral: { bg: colors.surfaceSunken, fg: colors.textSecondary },
    accent: { bg: colors.accentSoft, fg: colors.text },
    violet: { bg: colors.violetSoft, fg: colors.text },
    warning: { bg: colors.surfaceRaised, fg: colors.warning },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
    onImage: { bg: colors.overlay, fg: colors.textOnDark },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: look.bg }, style]}>
      {icon ? <Icon name={icon} size={12} color={look.fg} /> : null}
      <Text variant="caption" weight={700} style={{ color: look.fg }} numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: space[2], paddingVertical: 3 },
});
