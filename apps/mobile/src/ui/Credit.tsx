import { createContext, useContext, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { space, type ImageRef } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Icon } from './Icon';
import { Text } from './Text';

/** Extra space under a photo's "i", for heroes whose bottom edge is covered by the content above them. */
export const CreditInset = createContext(0);

/** A quiet "i" with a 44 px target, for photo and map data credits. */
export function InfoButton({ label, onPress, expanded, style }: { label: string; onPress: () => void; expanded?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <PressableScale haptic="tick" onPress={onPress} accessibilityLabel={label} accessibilityState={{ expanded }} style={[styles.target, style]}>
      <View style={[styles.dot, { backgroundColor: colors.overlay }]}>
        <Icon name="information" size={14} color="#FFFFFF" />
      </View>
    </PressableScale>
  );
}

/**
 * The licence credits of a detail photo (and the place data behind it) sit one tap away instead of on the picture.
 * Renders nothing when there is nothing to credit.
 */
export function CreditButton({ image, placeData }: { image?: ImageRef | null; placeData?: string | null }) {
  const { colors } = useTheme();
  const { t } = useT();
  const inset = useContext(CreditInset);
  const [open, setOpen] = useState(false);
  const lines = [
    image?.attribution ? t('common.attribution', { credit: image.attribution.replace(/^photo:\s*/i, '') }) : null,
    placeData ? t('discovery.venue.mapData', { credit: placeData }) : null,
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <View style={[styles.corner, { bottom: inset }]} pointerEvents="box-none">
      {open ? (
        <Animated.View entering={FadeIn.duration(160)} style={[styles.bubble, { backgroundColor: colors.scrim }]}>
          <Text variant="caption" tone="onDark" selectable accessibilityLiveRegion="polite">
            {lines.join('\n')}
          </Text>
        </Animated.View>
      ) : null}
      <InfoButton label={t('common.showCredits')} expanded={open} onPress={() => setOpen((o) => !o)} />
    </View>
  );
}

const styles = StyleSheet.create({
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', right: 0, maxWidth: '90%', alignItems: 'flex-end' },
  bubble: { marginRight: space[2], borderRadius: 8, paddingHorizontal: space[2], paddingVertical: space[1] },
});
