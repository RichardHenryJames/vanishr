import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import type { ErrorBoundaryProps } from 'expo-router';
import { light, space } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { checkForUpdate } from '@/updates/ota';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';

/**
 * The last line of defence, used as the root ErrorBoundary. It renders without any provider (the crash may be in one), always
 * on the light brand surface, and offers to retry, fetch a fixed update, or restart.
 */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const { t } = useT();
  const [checking, setChecking] = useState(false);

  const recover = async () => {
    setChecking(true);
    try {
      if ((await checkForUpdate()) === 'ready') await Updates.reloadAsync();
    } catch {
      // The person can still retry or restart.
    } finally {
      setChecking(false);
    }
  };

  return (
    <View style={styles.fill} onLayout={() => void SplashScreen.hideAsync().catch(() => undefined)}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="headline" align="center" accessibilityRole="header" style={{ color: light.text }}>
          {t('errors.boundaryTitle')}
        </Text>
        <Text align="center" style={{ color: light.textSecondary }}>
          {t('errors.boundaryBody')}
        </Text>
        <View style={styles.actions}>
          <Button label={t('errors.tryAgain')} onPress={() => void retry()} />
          {Updates.isEnabled ? (
            <>
              <Button label={t('errors.boundaryRecover')} variant="secondary" loading={checking} onPress={() => void recover()} />
              <Button label={t('errors.boundaryRestart')} variant="ghost" onPress={() => void Updates.reloadAsync().catch(() => undefined)} />
            </>
          ) : null}
        </View>
        {__DEV__ ? (
          <Text variant="caption" align="center" style={{ color: light.textTertiary }}>
            {error.message}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: light.background },
  content: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: space[6], gap: space[3] },
  actions: { alignSelf: 'stretch', gap: space[2], marginTop: space[5] },
});
