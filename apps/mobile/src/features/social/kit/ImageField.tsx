import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { radius, space, type ImageRef } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { haptics } from '@/util/haptics';
import { errorText } from './errors';
import { pickImage, uploadImage, type PickedImage } from './images';

export interface ImageUpload {
  image: ImageRef | null;
  /** Local preview shown at once, before the upload finishes. */
  preview: string | null;
  busy: boolean;
  error: string | null;
  choose: () => void;
  retry: () => void;
  remove: () => void;
}

export function useImageUpload(initial: ImageRef | null, options: { aspect?: [number, number]; maxSide?: number; onUploaded?: (image: ImageRef | null) => void } = {}): ImageUpload {
  const [image, setImage] = useState<ImageRef | null>(initial);
  const [preview, setPreview] = useState<string | null>(null);
  const [pending, setPending] = useState<PickedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useT();

  const upload = async (picked: PickedImage) => {
    setBusy(true);
    setError(null);
    try {
      const ref = await uploadImage(picked, options.maxSide);
      setImage(ref);
      setPending(null);
      options.onUploaded?.(ref);
      haptics.success();
    } catch (e) {
      haptics.error();
      setError(errorText(e, t('social.common.photoFailed')));
    } finally {
      setBusy(false);
    }
  };

  return {
    image,
    preview,
    busy,
    error,
    choose: () => {
      if (busy) return;
      void pickImage(options.aspect).then((picked) => {
        if (!picked) return;
        setPreview(picked.uri);
        setPending(picked);
        void upload(picked);
      });
    },
    retry: () => {
      if (pending) void upload(pending);
    },
    remove: () => {
      setImage(null);
      setPreview(null);
      setPending(null);
      setError(null);
      options.onUploaded?.(null);
    },
  };
}

/** Cover picker with an instant preview, upload progress and retry. */
export function ImageField({ upload, aspectRatio = 16 / 9, hint, style, testID }: { upload: ImageUpload; aspectRatio?: number; hint?: string; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const { t } = useT();
  const uri = upload.preview ?? upload.image?.urls.md ?? null;
  return (
    <View style={style}>
      <PressableScale
        testID={testID}
        kind="card"
        onPress={upload.error ? upload.retry : upload.choose}
        accessibilityLabel={uri ? t('social.common.changePhoto') : t('social.common.addPhoto')}
        accessibilityState={{ busy: upload.busy }}
        style={[styles.box, { aspectRatio, backgroundColor: colors.surfaceRaised, borderColor: upload.error ? colors.danger : colors.borderStrong, borderStyle: uri ? 'solid' : 'dashed' }]}>
        {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={220} /> : null}
        {!uri ? (
          <View style={styles.empty}>
            <Icon name="image-outline" size={32} color={colors.violet} />
            <Text variant="bodyStrong">{t('social.common.addPhoto')}</Text>
            {hint ? (
              <Text variant="caption" tone="secondary" align="center">
                {hint}
              </Text>
            ) : null}
          </View>
        ) : null}
        {upload.busy ? (
          <Animated.View entering={FadeIn} exiting={FadeOut} style={[styles.overlay, { backgroundColor: colors.overlay }]} accessibilityLiveRegion="polite" accessibilityLabel={t('social.common.uploading')}>
            <ActivityIndicator color={colors.textOnDark} size="large" />
          </Animated.View>
        ) : null}
        {upload.error && !upload.busy ? (
          <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
            <Icon name="refresh" size={28} color={colors.textOnDark} />
            <Text variant="meta" tone="onDark" align="center">
              {upload.error}
            </Text>
          </View>
        ) : null}
      </PressableScale>
      {uri && !upload.busy ? (
        <View style={styles.actions}>
          <PressableScale haptic="tick" onPress={upload.choose} accessibilityLabel={t('social.common.changePhoto')} style={styles.action}>
            <Icon name="swap-horizontal" size={18} color={colors.violet} />
            <Text variant="meta" tone="violet">
              {t('social.common.changePhoto')}
            </Text>
          </PressableScale>
          <PressableScale haptic="tick" onPress={upload.remove} accessibilityLabel={t('social.common.removePhoto')} style={styles.action}>
            <Icon name="trash-outline" size={18} color={colors.textSecondary} />
            <Text variant="meta" tone="secondary">
              {t('social.common.removePhoto')}
            </Text>
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.card, borderWidth: 1.5, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: space[1], padding: space[4] },
  overlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: space[2], padding: space[4] },
  actions: { flexDirection: 'row', gap: space[4], justifyContent: 'flex-end', flexWrap: 'wrap' },
  action: { flexDirection: 'row', alignItems: 'center', gap: space[1], minHeight: 44 },
});
