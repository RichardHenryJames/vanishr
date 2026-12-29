import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, type LatLng } from '@irl/shared';
import { useNearMe } from '@/location/useNearMe';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { spring } from '@/motion/tokens';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { showToast } from '@/ui/Toast';
import { FullScreen } from './FullScreen';

/** The same free vector style the web app uses. */
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

function PinBody({ initial, center, onPick }: { initial: LatLng | null; center: LatLng; onPick: (p: LatLng) => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraRef>(null);
  const [point, setPoint] = useState<LatLng>(initial ?? center);
  const near = useNearMe();
  const lift = useSharedValue(0);
  const pin = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));
  const start = initial ?? center;

  return (
    <View style={styles.fill}>
      <View style={styles.fill}>
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={MAP_STYLE}
          androidView="texture"
          logo={false}
          touchPitch={false}
          onRegionWillChange={() => lift.set(withSpring(14, spring.snappy))}
          onRegionDidChange={(e) => {
            const [lng, lat] = e.nativeEvent.center;
            setPoint({ lat, lng });
            lift.set(withSpring(0, spring.bouncy));
          }}>
          <Camera ref={camera} initialViewState={{ center: [start.lng, start.lat], zoom: initial ? 16 : 12 }} />
        </Map>
        <View pointerEvents="none" style={styles.pinWrap}>
          <Animated.View style={pin}>
            <Icon name="location" size={44} color={colors.violet} />
          </Animated.View>
          <View style={[styles.shadow, { backgroundColor: colors.overlay }]} />
        </View>
        <IconButton
          icon="locate"
          label={t('social.picker.myLocation')}
          background={colors.surfaceRaised}
          style={styles.locate}
          onPress={() => {
            void near.request().then((coords) => {
              if (coords) camera.current?.flyTo({ center: [coords.lng, coords.lat], zoom: 16, duration: 900 });
              else showToast({ message: t('location.unavailable'), icon: 'locate' });
            });
          }}
        />
      </View>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space[3] }]}>
        <Text variant="secondary" tone="secondary" align="center">
          {t('social.picker.mapHint')}
        </Text>
        <Button testID="map-use" label={t('social.picker.useSpot')} icon="checkmark" onPress={() => onPick(point)} />
      </View>
    </View>
  );
}

export function MapPinPicker({ visible, onClose, initial, center, onPick }: { visible: boolean; onClose: () => void; initial: LatLng | null; center: LatLng; onPick: (p: LatLng) => void }) {
  const { t } = useT();
  return (
    <FullScreen visible={visible} onClose={onClose} title={t('social.picker.mapTitle')} testID="map-picker">
      <PinBody
        initial={initial}
        center={center}
        onPick={(p) => {
          onPick(p);
          onClose();
        }}
      />
    </FullScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pinWrap: { position: 'absolute', left: 0, right: 0, top: '50%', marginTop: -44, alignItems: 'center' },
  shadow: { width: 8, height: 4, borderRadius: 4 },
  locate: { position: 'absolute', right: space[3], bottom: space[3], elevation: 4 },
  footer: { paddingHorizontal: space[4], paddingTop: space[3], gap: space[2] },
});
