import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image, type ImageContentFit } from 'expo-image';
import type { ImageRef } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Remote cover with a dominant-colour placeholder that blurs into the photo. The box size comes from the parent (fixed aspect
 * ratios), so nothing shifts while loading. Photos are never captioned; detail screens add `CreditButton` beside them.
 */
export function Img({ image, size = 'md', fit = 'cover', style }: { image: ImageRef; size?: 'sm' | 'md' | 'lg'; fit?: ImageContentFit; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ backgroundColor: image.color ?? colors.surfaceSunken, overflow: 'hidden' }, style]}>
      <Image
        source={{ uri: image.urls[size] }}
        style={StyleSheet.absoluteFill}
        contentFit={fit}
        transition={220}
        cachePolicy="memory-disk"
        recyclingKey={image.id}
        accessibilityLabel={image.alt ?? undefined}
        accessible={Boolean(image.alt)}
      />
    </View>
  );
}
