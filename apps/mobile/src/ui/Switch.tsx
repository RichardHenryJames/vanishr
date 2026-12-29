import { Switch as RNSwitch } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { haptics } from '@/util/haptics';

export function Switch({ value, onValueChange, label, disabled, testID }: { value: boolean; onValueChange: (v: boolean) => void; label: string; disabled?: boolean; testID?: string }) {
  const { colors } = useTheme();
  return (
    <RNSwitch
      testID={testID}
      value={value}
      disabled={disabled}
      onValueChange={(v) => {
        haptics.toggle();
        onValueChange(v);
      }}
      accessibilityLabel={label}
      trackColor={{ false: colors.borderStrong, true: colors.violet }}
      thumbColor={value ? colors.accent : colors.surfaceRaised}
      style={{ minHeight: 44 }}
    />
  );
}
