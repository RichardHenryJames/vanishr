import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';
import { radius, space, type LatLng } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Skeleton } from '@/ui/Skeleton';
import { openUrl } from '@/util/share';

/** OpenFreeMap vector styles (no key, free tier); both carry OpenStreetMap data, which must be credited. */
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

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 420);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={[styles.box, { height, backgroundColor: colors.surfaceSunken }]}>
      {ready ? (
        <Animated.View entering={FadeIn.duration(360)} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Map
            style={styles.fill}
            mapStyle={style}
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
      <View style={[styles.credit, { backgroundColor: colors.overlay }]} pointerEvents="none">
        <Text variant="caption" tone="onDark" maxFontSizeMultiplier={1.2} style={styles.creditText}>
          {t('discovery.map.attribution')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.card, overflow: 'hidden' },
  fill: { flex: 1 },
  pin: { width: 40, height: 40 },
  directions: { position: 'absolute', left: space[2], bottom: space[2], flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: space[3], paddingVertical: space[1] + 2 },
  credit: { position: 'absolute', right: 0, bottom: 0, paddingHorizontal: 6, borderTopLeftRadius: radius.xs, maxWidth: '65%' },
  creditText: { fontSize: 9, lineHeight: 14 },
});
