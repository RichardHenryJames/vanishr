import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type Me, type Visibility3 } from '@irl/shared';
import { adsStore, showPrivacyChoices } from '@/ads/ads';
import { resetAnalytics } from '@/analytics/track';
import { api } from '@/api/client';
import { useMeta } from '@/api/meta';
import { session, sessionStore } from '@/auth/session';
import { CitySheet } from '@/features/discovery/CitySheet';
import { DeleteAccountDialog } from '@/features/shell/DeleteAccountDialog';
import { removeDataExport, shareDataExport } from '@/features/shell/exportData';
import { NotificationSettings } from '@/features/shell/NotificationSettings';
import { openLegal } from '@/features/shell/openLegal';
import { VISIBILITY_ICONS, VisibilitySheet } from '@/going/VisibilitySheet';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { cityName } from '@/state/cities';
import { prefs, type ThemePref } from '@/state/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import { haptics } from '@/util/haptics';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Icon } from '@/ui/Icon';
import { ListRow, Section } from '@/ui/ListRow';
import { Screen } from '@/ui/Screen';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Skeleton } from '@/ui/Skeleton';
import { Switch } from '@/ui/Switch';
import { Text } from '@/ui/Text';
import { showToast } from '@/ui/Toast';

export default function Settings() {
  const insets = useSafeAreaInsets();
  const { colors, pref, setPref } = useTheme();
  const { t, lang } = useT();
  const meta = useMeta();
  const signedIn = sessionStore.use((s) => s.status === 'signedIn');
  const user = sessionStore.use((s) => s.user);
  const citySlug = prefs.use((s) => s.citySlug);
  const haptic = prefs.use((s) => s.haptics);
  const analytics = prefs.use((s) => s.analyticsConsent);
  const adChoices = adsStore.use((s) => s.privacyChoices);
  const [cityOpen, setCityOpen] = useState(false);
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [exporting, setExporting] = useState(false);

  const city = meta.data?.cities.find((c) => c.slug === citySlug);
  const goingVisibility = user?.profile.goingVisibility ?? 'followers';

  const changeVisibility = (next: Visibility3) => {
    if (!user || next === user.profile.goingVisibility) return;
    const previous: Me = user;
    session.setUser({ ...user, profile: { ...user.profile, goingVisibility: next } });
    api.me
      .update({ goingVisibility: next })
      .then(session.setUser)
      .catch(() => {
        session.setUser(previous);
        haptics.error();
        showToast({ message: t('settings.saveFailed'), icon: 'alert-circle' });
      });
  };

  const exportData = async () => {
    if (exporting) return;
    setExporting(true);
    showToast({ message: t('settings.exporting'), icon: 'download-outline' });
    try {
      await shareDataExport(t('settings.exportTitle'));
    } catch {
      haptics.error();
      showToast({ message: t('settings.exportFailed'), icon: 'alert-circle' });
    } finally {
      setExporting(false);
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    removeDataExport();
    await session.signOut();
    setSigningOut(false);
    setSignOutOpen(false);
    showToast({ message: t('settings.signedOutToast'), icon: 'log-out-outline' });
  };

  return (
    <Screen title={t('settings.title')} back testID="settings">
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[7] }]}>
        {signedIn ? (
          user ? (
            <PressableScale
              testID="settings-profile"
              kind="card"
              onPress={() => router.push('/profile/edit' as Href)}
              accessibilityLabel={`${user.displayName}. ${t('settings.viewProfile')}`}
              style={[styles.account, { backgroundColor: colors.surfaceRaised }]}>
              <Avatar user={user} size={52} ring />
              <View style={styles.flex}>
                <Text variant="subsection" numberOfLines={1}>
                  {user.displayName}
                </Text>
                <Text variant="caption" tone="secondary" numberOfLines={1}>
                  {user.email ?? `@${user.username}`}
                </Text>
                <Text variant="meta" tone="violet">
                  {t('profile.editProfile')}
                </Text>
              </View>
              <Icon name="chevron-forward" size={18} color={colors.textTertiary} />
            </PressableScale>
          ) : (
            <Skeleton height={84} radius={radius.card} />
          )
        ) : (
          <View style={[styles.account, styles.signedOut, { backgroundColor: colors.surfaceRaised }]}>
            <Text variant="secondary" tone="secondary">
              {t('settings.signedOutBody')}
            </Text>
            <Button testID="settings-sign-in" size="md" label={t('settings.signInCta')} onPress={() => router.push({ pathname: '/auth', params: { reason: 'generic' } })} />
          </View>
        )}
        {signedIn ? (
          <Section>
            <ListRow icon="bookmark-outline" title={t('settings.savedRow')} subtitle={t('settings.savedRowBody')} onPress={() => router.push('/profile/saved' as Href)} />
          </Section>
        ) : null}

        <Section title={t('settings.preferences')}>
          <View style={styles.block}>
            <Text variant="body" weight={600}>
              {t('settings.language')}
            </Text>
            <SegmentedControl
              accessibilityLabel={t('settings.language')}
              segments={[
                { value: 'en', label: 'English' },
                { value: 'hi', label: 'हिन्दी' },
              ]}
              value={lang}
              onChange={(value) => prefs.update({ lang: value })}
            />
          </View>
          <View style={styles.block}>
            <Text variant="body" weight={600}>
              {t('settings.theme')}
            </Text>
            <SegmentedControl<ThemePref>
              accessibilityLabel={t('settings.theme')}
              segments={[
                { value: 'system', label: t('settings.themeSystem') },
                { value: 'light', label: t('settings.themeLight') },
                { value: 'dark', label: t('settings.themeDark') },
              ]}
              value={pref}
              onChange={setPref}
            />
          </View>
          <ListRow testID="settings-city" icon="location-outline" title={t('settings.city')} value={city ? cityName(city, lang) : undefined} onPress={() => setCityOpen(true)} />
          <ListRow
            icon="phone-portrait-outline"
            title={t('settings.haptics')}
            subtitle={t('settings.hapticsBody')}
            trailing={<Switch label={t('settings.haptics')} value={haptic} onValueChange={(value) => prefs.update({ haptics: value })} />}
          />
        </Section>

        <NotificationSettings />

        <Section title={t('settings.privacySection')}>
          {signedIn && user ? (
            <ListRow
              testID="settings-going-visibility"
              icon={VISIBILITY_ICONS[goingVisibility]}
              title={t('settings.goingVisibility')}
              subtitle={t('settings.goingVisibilityBody')}
              value={t(`visibility.${goingVisibility}`)}
              onPress={() => setVisibilityOpen(true)}
            />
          ) : null}
          <ListRow
            icon="analytics-outline"
            title={t('settings.analytics')}
            subtitle={t('settings.analyticsBody')}
            trailing={<Switch testID="settings-analytics" label={t('settings.analytics')} value={analytics} onValueChange={(value) => prefs.update({ analyticsConsent: value })} />}
          />
          <ListRow
            icon="shuffle-outline"
            title={t('settings.analyticsReset')}
            onPress={() => {
              resetAnalytics();
              haptics.success();
              showToast({ message: t('settings.analyticsResetDone'), icon: 'checkmark-circle' });
            }}
          />
          {adChoices ? <ListRow icon="megaphone-outline" title={t('settings.adChoices')} subtitle={t('settings.adChoicesBody')} onPress={() => void showPrivacyChoices()} /> : null}
          {signedIn ? <ListRow testID="settings-export" icon="download-outline" title={t('settings.exportData')} subtitle={t('settings.exportBody')} onPress={() => void exportData()} /> : null}
        </Section>

        <Section title={t('settings.legal')}>
          <ListRow testID="settings-about" icon="information-circle-outline" title={t('settings.about')} onPress={() => router.push('/settings/about')} />
          <ListRow icon="shield-outline" title={t('settings.privacy')} onPress={() => void openLegal('privacy')} />
          <ListRow icon="document-text-outline" title={t('settings.terms')} onPress={() => void openLegal('terms')} />
          <ListRow icon="people-circle-outline" title={t('settings.guidelines')} onPress={() => void openLegal('community-guidelines')} />
          <ListRow icon="heart-outline" title={t('settings.childSafety')} onPress={() => void openLegal('child-safety')} />
          <ListRow icon="help-buoy-outline" title={t('settings.support')} onPress={() => void openLegal('support')} />
        </Section>

        {signedIn ? (
          <Section title={t('settings.account')}>
            <ListRow testID="settings-sign-out" icon="log-out-outline" title={t('common.signOut')} onPress={() => setSignOutOpen(true)} />
            <ListRow testID="settings-delete" icon="trash-outline" title={t('settings.deleteAccount')} danger onPress={() => setDeleteOpen(true)} />
          </Section>
        ) : null}
      </ScrollView>

      <CitySheet visible={cityOpen} onClose={() => setCityOpen(false)} />
      <VisibilitySheet visible={visibilityOpen} value={goingVisibility} onChange={changeVisibility} onClose={() => setVisibilityOpen(false)} />
      <Dialog
        visible={signOutOpen}
        title={t('settings.signOutTitle')}
        body={t('settings.signOutBody')}
        onClose={() => setSignOutOpen(false)}
        actions={[
          { label: t('common.signOut'), loading: signingOut, onPress: () => void signOut(), testID: 'sign-out-confirm' },
          { label: t('common.cancel'), variant: 'ghost', onPress: () => setSignOutOpen(false) },
        ]}
      />
      {deleteOpen ? <DeleteAccountDialog onClose={() => setDeleteOpen(false)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space[4] },
  flex: { flex: 1 },
  account: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[4], marginTop: space[2] },
  signedOut: { flexDirection: 'column', alignItems: 'stretch' },
  block: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[2] },
});
