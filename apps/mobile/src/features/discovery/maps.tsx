import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Camera, Map, Marker, type MapRef } from '@maplibre/maplibre-react-native';
import { radius, space, type LatLng } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Skeleton } from '@/ui/Skeleton';
import { InfoButton } from '@/ui/Credit';
import { openUrl } from '@/util/share';

/** OpenFreeMap vector styles (no key, free tier); both carry OpenStreetMap data, credited in MapLibre's attribution dialog. */
export const useMapStyle = () => (useTheme().isDark ? 'https://tiles.openfreemap.org/styles/dark' : 'https://tiles.openfreemap.org/styles/positron');

export function openDirections(location: LatLng, name: string) {
  const at = `${location.lat},${location.lng}`;
  const url =
    Platform.OS === 'ios'
      ? `https://maps.apple.com/?daddr=${at}&q=${encodeURIComponent(name)}`
      : `geo:${at}?q=${at}(${encodeURIComponent(name)})`;
  void openUrl(url).then((ok) => {
    if (!ok) void Linking.openURL(`https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=17/${location.lat}/${location.lng}`);
  });
}

/** A still map of one spot, mounted after the screen transition so it never slows it. Tapping it opens directions. */
export function MiniMap({ location, name, height = 168 }: { location: LatLng; name: string; height?: number }) {
  const { colors } = useTheme();
  const { t } = useT();
  const style = useMapStyle();
  const [ready, setReady] = useState(false);
  const map = useRef<MapRef>(null);
  // The attribution dialog needs the native map, so its "i" waits for the style.
  const [styled, setStyled] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 420);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={[styles.box, { height, backgroundColor: colors.surfaceSunken }]}>
      {ready ? (
        <Animated.View entering={FadeIn.duration(360)} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Map
            ref={map}
            style={styles.fill}
            mapStyle={style}
            onDidFinishLoadingStyle={() => setStyled(true)}
            androidView="texture"
            dragPan={false}
            touchZoom={false}
            doubleTapZoom={false}
            doubleTapHoldZoom={false}
            touchRotate={false}
            touchPitch={false}
            attribution={false}
            logo={false}
            compass={false}>
            <Camera initialViewState={{ center: [location.lng, location.lat], zoom: 14.5 }} />
            <Marker lngLat={[location.lng, location.lat]} anchor="bottom">
              <View style={styles.pin}>
                <Icon name="location" size={40} color={colors.violet} />
              </View>
            </Marker>
          </Map>
        </Animated.View>
      ) : (
        <Skeleton height={height} radius={0} />
      )}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => openDirections(location, name)} accessibilityRole="button" accessibilityLabel={`${t('entity.directions')}: ${name}`} />
      <View style={[styles.directions, { backgroundColor: colors.surfaceRaised }]} pointerEvents="none">
        <Icon name="navigate" size={14} color={colors.violet} />
        <Text variant="meta" tone="violet">
          {t('entity.directions')}
        </Text>
      </View>
      {styled ? <InfoButton label={t('discovery.map.attributionHint')} onPress={() => void map.current?.showAttribution()} style={styles.credit} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.card, overflow: 'hidden' },
  fill: { flex: 1 },
  pin: { width: 40, height: 40 },
  directions: { position: 'absolute', left: space[2], bottom: space[2], flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: space[3], paddingVertical: space[1] + 2 },
  credit: { position: 'absolute', right: 0, bottom: 0 },
});
