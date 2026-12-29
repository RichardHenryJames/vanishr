/**
 * One harmless call into each native module, to prove on a new build that the frozen native set initialises. Dev-only.
 */
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import * as Application from 'expo-application';
import * as Calendar from 'expo-calendar';
import * as Device from 'expo-device';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import * as Updates from 'expo-updates';
import * as WebBrowser from 'expo-web-browser';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { Map } from '@maplibre/maplibre-react-native';
import { Skia } from '@shopify/react-native-skia';
import { radius, space } from '@irl/shared';
import { adsStore } from '@/ads/ads';
import { useT } from '@/i18n/useT';
import { useTheme } from '@/theme/ThemeProvider';
import { haptics } from '@/util/haptics';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';

type Result = { name: string; ok: boolean; detail: string };

const CHECKS: [string, () => Promise<string>][] = [
  ['Application', async () => `${Application.nativeApplicationVersion} (${Application.nativeBuildVersion}) ${Application.applicationId}`],
  ['Device', async () => `${Device.modelName} · Android ${Device.osVersion}`],
  ['Updates', async () => `${Updates.isEnabled ? 'on' : 'off'} · ${Updates.channel ?? '-'} · ${Updates.runtimeVersion ?? '-'}`],
  ['SecureStore', async () => { await SecureStore.setItemAsync('irl.check', 'ok'); const v = await SecureStore.getItemAsync('irl.check'); await SecureStore.deleteItemAsync('irl.check'); return String(v); }],
  ['AsyncStorage', async () => { await AsyncStorage.setItem('irl.check', 'ok'); const v = await AsyncStorage.getItem('irl.check'); await AsyncStorage.removeItem('irl.check'); return String(v); }],
  ['FileSystem', async () => { const f = new File(Paths.cache, 'irl-check.txt'); f.create({ overwrite: true }); await f.write('ok'); const v = await f.text(); f.delete(); return v; }],
  ['NetInfo', async () => `${(await NetInfo.fetch()).type}`],
  ['Haptics', async () => { haptics.success(); return 'sent'; }],
  ['Location', async () => (await Location.getForegroundPermissionsAsync()).status],
  ['Notifications', async () => (await Notifications.getPermissionsAsync()).status],
  ['ImagePicker', async () => (await ImagePicker.getMediaLibraryPermissionsAsync()).status],
  // eslint-disable-next-line import/namespace -- re-exported through a barrel the resolver cannot follow
  ['Calendar', async () => (typeof Calendar.createEventInCalendarAsync === 'function' ? 'system editor available' : 'missing')],
  ['Sharing', async () => String(await Sharing.isAvailableAsync())],
  ['WebBrowser', async () => (Platform.OS === 'android' ? `${(await WebBrowser.getCustomTabsSupportingBrowsersAsync()).browserPackages.length} custom tab browsers` : 'iOS Safari')],
  ['Skia', async () => String(Skia.Color('#B8F36B').length)],
  ['Google Sign-In', async () => { const { GoogleSignin } = await import('@react-native-google-signin/google-signin'); return String(await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: false })); }],
  ['Instagram share', async () => { const share = (await import('react-native-share')).default; return Platform.OS === 'android' ? String((await share.isPackageInstalled('com.instagram.android')).isInstalled) : 'n/a'; }],
  ['View shot', async () => typeof (await import('react-native-view-shot')).captureRef],
  ['Ads', async () => (adsStore.get().started ? 'started' : 'not started (consent or flag)')],
];

export function NativeChecks() {
  const { colors } = useTheme();
  const { t } = useT();
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [map, setMap] = useState(false);

  const run = async () => {
    setBusy(true);
    setResults([]);
    for (const [name, check] of CHECKS) {
      let result: Result;
      try {
        result = { name, ok: true, detail: await check() };
      } catch (error) {
        result = { name, ok: false, detail: error instanceof Error ? error.message : String(error) };
      }
      setResults((list) => [...list, result]);
    }
    setMap(true);
    setBusy(false);
  };

  return (
    <View style={styles.list}>
      <Button testID="native-run" label={t('design.runChecks')} loading={busy} onPress={() => void run()} />
      {results.map((r) => (
        <View key={r.name} style={styles.row}>
          <Icon name={r.ok ? 'checkmark-circle' : 'close-circle'} color={r.ok ? colors.success : colors.danger} size={20} />
          <Text variant="meta" style={styles.name}>
            {r.name}
          </Text>
          <Text variant="caption" tone="secondary" style={styles.detail} numberOfLines={3}>
            {r.detail}
          </Text>
        </View>
      ))}
      {map ? (
        <View style={styles.map}>
          <Map style={styles.fill} mapStyle="https://tiles.openfreemap.org/styles/positron" androidView="texture" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 32 },
  name: { width: 120 },
  detail: { flex: 1 },
  map: { height: 180, borderRadius: radius.card, overflow: 'hidden' },
  fill: { flex: 1 },
});
