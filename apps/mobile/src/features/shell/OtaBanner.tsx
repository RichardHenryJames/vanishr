import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useOtaUpdates } from '@/updates/ota';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';

/** "Update ready": nothing restarts until the person asks; after "Later" the update applies on the next cold start anyway. */
export function OtaBanner() {
  const { status, reload } = useOtaUpdates();
  const [dismissed, setDismissed] = useState(false);
  const { colors } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  if (status !== 'ready' || dismissed) return null;
  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + layout.bottomNav + space[2] }]}>
      <Animated.View
        entering={FadeInDown.springify().damping(22).stiffness(200)}
        exiting={FadeOutDown.duration(160)}
        accessibilityLiveRegion="polite"
        style={[styles.card, { backgroundColor: colors.inverse }]}>
        <View style={[styles.spark, { backgroundColor: colors.accent }]}>
          <Icon name="sparkles" size={18} color={colors.textOnAccent} />
        </View>
        <View style={styles.text}>
          <Text variant="bodyStrong" tone="inverse" numberOfLines={1}>
            {t('updates.bannerTitle')}
          </Text>
          <Text variant="caption" tone="inverse" numberOfLines={2} style={styles.body}>
            {t('updates.bannerBody')}
          </Text>
        </View>
        <PressableScale testID="ota-restart" haptic="toggle" onPress={reload} accessibilityLabel={t('updates.bannerCta')} style={[styles.cta, { backgroundColor: colors.accent }]}>
          <Text variant="meta" tone="onAccent">
            {t('updates.bannerCta')}
          </Text>
        </PressableScale>
        <IconButton icon="close" size={18} color={colors.inverseText} label={t('updates.bannerLater')} onPress={() => setDismissed(true)} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space[3], right: space[3], alignItems: 'center' },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: space[2], alignSelf: 'stretch', maxWidth: 520, borderRadius: radius.card,
    paddingVertical: space[2], paddingLeft: space[3], paddingRight: space[1], elevation: 8, shadowOpacity: 0.2, shadowRadius: 20, shadowOffset: { width: 0, height: 8 },
  },
  spark: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  body: { opacity: 0.8 },
  cta: { minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space[4], alignItems: 'center', justifyContent: 'center' },
});
