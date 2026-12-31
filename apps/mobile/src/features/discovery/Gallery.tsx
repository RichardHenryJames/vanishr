import { useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type ImageRef } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Portal } from '@/ui/overlay';
import { Img } from '@/ui/Img';
import { CreditButton } from '@/ui/Credit';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/IconButton';

/** Extra photos: a snapping strip that opens a full-screen pager. Photos listed in `reportable` can be reported there. */
export function Gallery({ images, reportable, onReport }: { images: ImageRef[]; reportable?: string[]; onReport?: (id: string) => void }) {
  const { t } = useT();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState<number | null>(null);
  const item = Math.round(width * 0.62);
  return (
    <View>
      <FlatList
        horizontal
        data={images}
        keyExtractor={(i) => i.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={item + space[3]}
        decelerationRate="fast"
        contentContainerStyle={styles.strip}
        renderItem={({ item: image, index }) => (
          <PressableScale kind="card" onPress={() => setOpen(index)} accessibilityLabel={image.alt ?? t('discovery.event.photo', { index: index + 1, total: images.length })}>
            <Img image={image} style={[styles.thumb, { width: item }]} />
          </PressableScale>
        )}
      />
      {open !== null ? (
        <Viewer
          images={images}
          start={open}
          onClose={() => setOpen(null)}
          reportable={reportable}
          onReport={(id) => {
            setOpen(null);
            onReport?.(id);
          }}
        />
      ) : null}
    </View>
  );
}

function Viewer({ images, start, onClose, reportable, onReport }: { images: ImageRef[]; start: number; onClose: () => void; reportable?: string[]; onReport: (id: string) => void }) {
  const { t } = useT();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start);
  const shown = images[index];
  return (
    <Portal onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={styles.viewer}>
        <FlatList
          horizontal
          pagingEnabled
          data={images}
          keyExtractor={(i) => i.id}
          initialScrollIndex={start}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item }) => (
            <View style={{ width, height, justifyContent: 'center' }}>
              <View style={{ width, height: height * 0.75 }}>
                <Img image={item} size="lg" fit="contain" style={StyleSheet.absoluteFill} />
                <CreditButton image={item} />
              </View>
            </View>
          )}
        />
        <View style={[styles.viewerBar, { top: insets.top + space[1] }]}>
          <IconButton icon="close" color="#FFFFFF" label={t('common.close')} onPress={onClose} background="rgba(255,255,255,0.16)" />
          <Text variant="meta" tone="onDark" style={styles.counter} accessibilityLiveRegion="polite">
            {t('discovery.event.photo', { index: index + 1, total: images.length })}
          </Text>
          {shown && reportable?.includes(shown.id) ? (
            <IconButton icon="flag-outline" color="#FFFFFF" label={t('discovery.venue.reportPhoto')} onPress={() => onReport(shown.id)} background="rgba(255,255,255,0.16)" />
          ) : (
            <View style={styles.spacer} />
          )}
        </View>
      </Animated.View>
    </Portal>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: space[4], gap: space[3] },
  thumb: { aspectRatio: 4 / 3, borderRadius: radius.card },
  viewer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(10,11,18,0.97)' },
  viewerBar: { position: 'absolute', left: space[3], right: space[3], flexDirection: 'row', alignItems: 'center' },
  counter: { flex: 1, textAlign: 'center' },
  spacer: { width: 44 },
});
