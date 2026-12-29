import { useEffect } from 'react';
import { BackHandler, Image, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space } from '@irl/shared';
import { env } from '@/config/env';
import { queryClient } from '@/api/queryClient';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';

const PACKAGE = 'app.vanishr.android';

async function openStore() {
  const candidates = env.storeUrl
    ? [env.storeUrl]
    : Platform.OS === 'ios'
      ? ['itms-apps://apps.apple.com/search?term=IRL%20Around']
      : [`market://details?id=${PACKAGE}`, `https://play.google.com/store/apps/details?id=${PACKAGE}`];
  for (const url of candidates) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // Try the next one (for example no Play Store on this device).
    }
  }
}

/** Blocking screen, shown only when the installed binary is older than the server allows. Back leaves the app. */
export function ForceUpdate({ installed, required }: { installed: string; required: string }) {
  const { colors, isDark } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <Animated.View entering={FadeIn.duration(220)} accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + space[7], paddingBottom: insets.bottom + space[6] }]}>
        <Image
          source={isDark ? require('../../../assets/brand/symbol-dark.png') : require('../../../assets/brand/symbol-light.png')}
          style={styles.symbol}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
        <Text variant="headline" align="center" accessibilityRole="header">
          {t('updates.forceTitle')}
        </Text>
        <Text tone="secondary" align="center">
          {t('updates.forceBody')}
        </Text>
        <Text variant="caption" tone="tertiary" align="center">
          {t('updates.forceInstalled', { installed, required })}
        </Text>
        <View style={styles.actions}>
          <Button testID="force-update-store" label={t('updates.forceCta')} icon="open-outline" onPress={() => void openStore()} />
          <Button label={t('updates.forceRecheck')} variant="ghost" onPress={() => void queryClient.invalidateQueries({ queryKey: ['meta'] })} />
        </View>
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space[6], gap: space[3] },
  symbol: { width: 96, height: 96, marginBottom: space[3] },
  actions: { alignSelf: 'stretch', gap: space[2], marginTop: space[5] },
});
