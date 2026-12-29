import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image, type ImageContentFit } from 'expo-image';
import type { ImageRef } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Text } from './Text';

/**
 * Remote cover with a dominant-colour placeholder that blurs into the photo. The box size comes from the parent (fixed aspect
 * ratios), so nothing shifts while loading. Pass `showCredit` where the photo is the subject (detail pages, viewer): cards stay
 * clean and the licence credit appears one tap away.
 */
export function Img({ image, size = 'md', fit = 'cover', style, showCredit = false }: { image: ImageRef; size?: 'sm' | 'md' | 'lg'; fit?: ImageContentFit; style?: StyleProp<ViewStyle>; showCredit?: boolean }) {
  const { colors } = useTheme();
  const { t } = useT();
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
      {showCredit && (image.attribution || image.representative) ? (
        <View style={[styles.credit, { backgroundColor: colors.overlay }]}>
          <Text variant="caption" tone="onDark" numberOfLines={1}>
            {[image.representative ? t('common.representative') : null, image.attribution ? t('common.attribution', { credit: image.attribution.replace(/^photo:\s*/i, '') }) : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ credit: { position: 'absolute', right: 6, bottom: 6, borderRadius: 6, paddingHorizontal: 6, maxWidth: '90%' } });
