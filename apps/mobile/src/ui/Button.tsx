import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from './Text';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Button({ label, onPress, variant = 'primary', size = 'lg', icon, loading = false, disabled = false, style, testID }: ButtonProps) {
  const { colors } = useTheme();
  const background = { primary: colors.accent, secondary: colors.surfaceSunken, ghost: 'transparent', danger: colors.dangerSoft }[variant];
  const foreground = { primary: colors.textOnAccent, secondary: colors.text, ghost: colors.text, danger: colors.danger }[variant];
  return (
    <PressableScale
      testID={testID}
      haptic="tick"
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[styles.base, size === 'lg' ? styles.lg : styles.md, { backgroundColor: background }, style]}>
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={20} color={foreground} /> : null}
          <Text variant="button" numberOfLines={2} align="center" style={{ color: foreground, flexShrink: 1 }}>
            {label}
          </Text>
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[5] },
  lg: { minHeight: 52, paddingVertical: space[3] },
  md: { minHeight: 44, paddingVertical: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
});
