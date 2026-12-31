import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import * as Application from 'expo-application';
import * as Clipboard from 'expo-clipboard';
import { router, type Href } from 'expo-router';
import * as Updates from 'expo-updates';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@irl/shared';
import { isDevSurface } from '@/config/env';
import { openLegal } from '@/features/shell/openLegal';
import { localeTag } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useTheme } from '@/theme/ThemeProvider';
import { currentLaunch, useOtaUpdates } from '@/updates/ota';
import { BUNDLE_NOTE } from '@/updates/bundleNote';
import { haptics } from '@/util/haptics';
import { Button } from '@/ui/Button';
import { Icon, type IconName } from '@/ui/Icon';
import { ListRow, Section } from '@/ui/ListRow';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { showToast } from '@/ui/Toast';

/**
 * Versions and updates. The app version and build number come from the installed BINARY (expo-application), never from the
 * JavaScript config, which an over-the-air update can change.
 */
export default function About() {
  const { t, lang } = useT();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { status, lastCheck, check, reload } = useOtaUpdates();
  const [launch] = useState(currentLaunch);

  const format = (date: Date | number | null | undefined) =>
    date ? new Intl.DateTimeFormat(localeTag(lang), { dateStyle: 'medium', timeStyle: 'short' }).format(date) : null;

  const rows: { label: string; value: string; testID?: string }[] = [
    { label: t('about.version'), value: Application.nativeApplicationVersion ?? t('about.none'), testID: 'about-version' },
    { label: t('about.build'), value: Application.nativeBuildVersion ?? t('about.none') },
    { label: t('about.running'), value: launch.kind === 'ota' ? t('about.ota') : t('about.embedded'), testID: 'about-running' },
    { label: t('about.updateId'), value: launch.updateId ?? t('about.none'), testID: 'about-update-id' },
    { label: t('about.channel'), value: launch.channel || t('about.none'), testID: 'about-channel' },
    { label: t('about.runtime'), value: launch.runtimeVersion ?? t('about.none'), testID: 'about-runtime' },
    { label: t('about.created'), value: format(launch.createdAt) ?? t('about.none') },
    { label: t('about.bundleNote'), value: BUNDLE_NOTE, testID: 'about-bundle-note' },
    { label: t('about.lastCheck'), value: format(lastCheck) ?? t('about.never') },
  ];

  const line: { icon: IconName; text: string } =
    status === 'disabled'
      ? { icon: 'construct-outline', text: t('about.disabled') }
      : status === 'checking'
        ? { icon: 'sync', text: t('about.checking') }
        : status === 'downloading'
          ? { icon: 'cloud-download-outline', text: t('about.downloading') }
          : status === 'ready'
            ? { icon: 'sparkles', text: t('about.ready') }
            : status === 'error'
              ? { icon: 'alert-circle-outline', text: t('about.error') }
              : status === 'upToDate'
                ? { icon: 'checkmark-circle', text: t('about.upToDate') }
                : { icon: 'information-circle-outline', text: t('about.whatIsOta') };

  const copy = async () => {
    await Clipboard.setStringAsync([`IRL Around`, ...rows.map((r) => `${r.label}: ${r.value}`)].join('\n'));
    haptics.success();
    showToast({ message: t('about.detailsCopied'), icon: 'copy-outline' });
  };

  return (
    <Screen title={t('about.title')} back testID="about">
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[7] }]}>
        {launch.kind === 'recovered' ? (
          <View style={[styles.notice, { backgroundColor: colors.dangerSoft }]} accessibilityRole="alert">
            <Icon name="medkit-outline" size={20} color={colors.danger} />
            <Text variant="secondary" style={styles.flex}>
              {t('about.recovered')}
            </Text>
          </View>
        ) : null}
        <Animated.View key={status} entering={FadeIn.duration(200)} style={[styles.status, { backgroundColor: colors.surfaceRaised }]} accessibilityLiveRegion="polite">
          <View style={[styles.badge, { backgroundColor: status === 'ready' || status === 'upToDate' ? colors.accent : colors.surfaceSunken }]}>
            <Icon name={line.icon} size={24} color={status === 'ready' || status === 'upToDate' ? colors.textOnAccent : colors.text} />
          </View>
          <Text variant="bodyStrong" align="center">
            {line.text}
          </Text>
          {status === 'ready' ? (
            <Button testID="about-restart" label={t('about.restart')} onPress={reload} style={styles.action} />
          ) : (
            <Button
              testID="about-check"
              label={t('about.check')}
              variant="secondary"
              loading={status === 'checking' || status === 'downloading'}
              disabled={status === 'disabled'}
              onPress={() => void check()}
              style={styles.action}
            />
          )}
        </Animated.View>

        <Section>
          {rows.map((row) => (
            <View key={row.label} testID={row.testID} style={styles.row} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
              <Text variant="caption" tone="secondary">
                {row.label}
              </Text>
              <Text variant="secondary" weight={600} selectable>
                {row.value}
              </Text>
            </View>
          ))}
        </Section>
        <Button label={t('about.copyDetails')} variant="ghost" size="md" icon="copy-outline" onPress={() => void copy()} style={styles.copy} />

        <Section>
          <ListRow testID="about-credits" icon="images-outline" title={t('about.credits')} onPress={() => void openLegal('credits')} />
        </Section>

        {isDevSurface ? (
          <Section title={t('about.debugSection')}>
            <ListRow testID="about-design" icon="color-palette-outline" title={t('about.openDesign')} subtitle={`env: ${process.env.EXPO_PUBLIC_APP_ENV ?? 'development'} · ${Updates.isEnabled ? 'updates on' : 'updates off'}`} onPress={() => router.push('/_design' as Href)} />
          </Section>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space[4] },
  flex: { flex: 1 },
  notice: { flexDirection: 'row', gap: space[3], alignItems: 'center', borderRadius: radius.card, padding: space[4], marginTop: space[2] },
  status: { alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[5], marginTop: space[2] },
  badge: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  action: { alignSelf: 'stretch' },
  row: { paddingHorizontal: space[4], paddingVertical: space[3], gap: 2 },
  copy: { marginTop: space[2] },
});
