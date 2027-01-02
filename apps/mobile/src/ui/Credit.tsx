import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PressableScale } from '@/motion/PressableScale';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';

/** A quiet "i" with a 44 px target, for the map data credit. */
export function InfoButton({ label, onPress, style }: { label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <PressableScale haptic="tick" onPress={onPress} accessibilityLabel={label} style={[styles.target, style]}>
      <View style={[styles.dot, { backgroundColor: colors.overlay }]}>
        <Icon name="information" size={14} color="#FFFFFF" />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
