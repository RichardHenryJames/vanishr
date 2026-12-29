import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeInRight, ZoomIn } from 'react-native-reanimated';
import { radius, space, type ImageRef } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Icon } from '@/ui/Icon';
import { showToast } from '@/ui/Toast';
import { errorText } from '../kit/errors';
import { pickImage, uploadImage, type PickedImage } from '../kit/images';

export interface GalleryItem {
  key: string;
  uri: string;
  ref: ImageRef | null;
}

export const MAX_GALLERY = 6;

export function useGallery(initial: ImageRef[]) {
  const { t } = useT();
  const [items, setItems] = useState<GalleryItem[]>(() => initial.map((ref) => ({ key: ref.id, uri: ref.urls.sm, ref })));

  const upload = async (picked: PickedImage) => {
    const key = picked.uri;
    setItems((list) => [...list.filter((i) => i.key !== key), { key, uri: picked.uri, ref: null }]);
    try {
      const ref = await uploadImage(picked);
      setItems((list) => list.map((i) => (i.key === key ? { ...i, ref } : i)));
    } catch (error) {
      setItems((list) => list.filter((i) => i.key !== key));
      showToast({ message: errorText(error, t('social.common.photoFailed')), icon: 'alert-circle' });
    }
  };

  return {
    items,
    busy: items.some((i) => !i.ref),
    ids: items.flatMap((i) => (i.ref ? [i.ref.id] : [])),
    add: () => {
      void pickImage().then((picked) => {
        if (picked) void upload(picked);
      });
    },
    remove: (key: string) => setItems((list) => list.filter((i) => i.key !== key)),
  };
}

export function Gallery({ gallery }: { gallery: ReturnType<typeof useGallery> }) {
  const { colors } = useTheme();
  const { t } = useT();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {gallery.items.map((item) => (
        <Animated.View key={item.key} entering={ZoomIn.springify().damping(16)} style={styles.tile}>
          <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
          {!item.ref ? (
            <View style={[styles.overlay, { backgroundColor: colors.overlay }]} accessibilityLabel={t('social.common.uploading')}>
              <ActivityIndicator color={colors.textOnDark} />
            </View>
          ) : (
            <PressableScale haptic="tick" onPress={() => gallery.remove(item.key)} accessibilityLabel={t('social.common.removePhoto')} style={styles.remove}>
              <View style={[styles.removeDot, { backgroundColor: colors.overlay }]}>
                <Icon name="close" size={16} color={colors.textOnDark} />
              </View>
            </PressableScale>
          )}
        </Animated.View>
      ))}
      {gallery.items.length < MAX_GALLERY ? (
        <Animated.View entering={FadeInRight}>
          <PressableScale
            haptic="tick"
            onPress={gallery.add}
            accessibilityLabel={t('social.common.addPhoto')}
            style={[styles.tile, styles.add, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceRaised }]}>
            <Icon name="add" size={28} color={colors.violet} />
          </PressableScale>
        </Animated.View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space[2] },
  tile: { width: 92, height: 92, borderRadius: radius.md, overflow: 'hidden' },
  add: { borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  overlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', right: 0, top: 0, width: 44, height: 44, alignItems: 'flex-end', padding: 4 },
  removeDot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
