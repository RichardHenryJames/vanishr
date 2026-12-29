import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useOffline } from '@/hooks/useOffline';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';

/** A pill under the status bar while offline, then a brief "back online". Never blocks touches. */
export function OfflineBanner() {
  const offline = useOffline();
  const [state, setState] = useState({ offline: false, back: false });
  if (offline !== state.offline) setState({ offline, back: !offline && state.offline });
  const { colors } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!state.back) return;
    const timer = setTimeout(() => setState((s) => ({ ...s, back: false })), 2500);
    return () => clearTimeout(timer);
  }, [state.back]);

  if (!offline && !state.back) return null;
  return (
    <View pointerEvents="none" style={[styles.host, { top: insets.top + space[1] }]}>
      <Animated.View
        key={offline ? 'off' : 'on'}
        entering={FadeInUp.duration(220)}
        exiting={FadeOutUp.duration(180)}
        accessibilityLiveRegion="polite"
        style={[styles.pill, { backgroundColor: offline ? colors.inverse : colors.accent }]}>
        <Icon name={offline ? 'cloud-offline' : 'cloud-done'} size={16} color={offline ? colors.accent : colors.textOnAccent} />
        <Text variant="meta" tone={offline ? 'inverse' : 'onAccent'} style={styles.text}>
          {offline ? t('offline.banner') : t('offline.back')}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space[4], right: space[4], alignItems: 'center' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radius.pill, paddingHorizontal: space[4], paddingVertical: space[2],
    maxWidth: 520, elevation: 6, shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 6 },
  },
  text: { flexShrink: 1 },
});
