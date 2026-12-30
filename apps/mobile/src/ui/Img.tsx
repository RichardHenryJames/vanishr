import { createContext, useContext } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image, type ImageContentFit } from 'expo-image';
import type { ImageRef } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Text } from './Text';

/** Extra space under a photo credit, for heroes whose bottom edge is covered by the content above them. */
export const CreditInset = createContext(0);

/**
 * Remote cover with a dominant-colour placeholder that blurs into the photo. The box size comes from the parent (fixed aspect
 * ratios), so nothing shifts while loading. Pass `showCredit` where the photo is the subject (detail pages, viewer): cards stay
 * clean and the licence credit appears one tap away.
 */
export function Img({ image, size = 'md', fit = 'cover', style, showCredit = false }: { image: ImageRef; size?: 'sm' | 'md' | 'lg'; fit?: ImageContentFit; style?: StyleProp<ViewStyle>; showCredit?: boolean }) {
  const { colors } = useTheme();
  const { t } = useT();
  const inset = useContext(CreditInset);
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
        <View style={[styles.credit, { backgroundColor: colors.overlay, bottom: 6 + inset }]}>
          <Text variant="caption" tone="onDark" numberOfLines={2}>
            {[image.representative ? t('common.representative') : null, image.attribution ? t('common.attribution', { credit: image.attribution.replace(/^photo:\s*/i, '') }) : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      ) : image.representative && size !== 'sm' ? (
        // Cards must not pass a stand-in off as this place.
        <View style={[styles.credit, { backgroundColor: colors.overlay, bottom: 6 }]}>
          <Text variant="caption" tone="onDark" numberOfLines={1}>
            {t('common.representative')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ credit: { position: 'absolute', right: 6, borderRadius: 6, paddingHorizontal: 6, maxWidth: '90%' } });
