import { useContext } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from './Text';
import { Icon, type IconName } from './Icon';
import { GlassFill, GlassTargetContext } from './Glass';

/** 44 px icon control with a required accessibility label; `badge` shows a count bubble. Glass inside a glass surface. */
export function IconButton({ icon, label, onPress, color, background, size = 22, badge, style, testID }: { icon: IconName; label: string; onPress: () => void; color?: string; background?: string; size?: number; badge?: number; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const glass = useContext(GlassTargetContext);
  const frosted = glass && background;
  return (
    <PressableScale
      testID={testID}
      haptic="tick"
      onPress={onPress}
      accessibilityLabel={badge ? `${label} (${badge})` : label}
      style={[{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: frosted ? undefined : background }, style]}>
      {frosted ? <GlassFill target={glass} radius={22} /> : null}
      <Icon name={icon} size={size} color={color} />
      {badge ? (
        <View style={{ position: 'absolute', top: 4, right: 4, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: colors.violet, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="caption" style={{ color: '#FFFFFF', fontSize: 10, lineHeight: 13 }} maxFontSizeMultiplier={1.2}>
            {badge > 9 ? '9+' : badge}
          </Text>
        </View>
      ) : null}
    </PressableScale>
  );
}
