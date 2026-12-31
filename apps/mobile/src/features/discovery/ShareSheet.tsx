import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import * as Clipboard from 'expo-clipboard';
import { brand, priceText, radius, space, type EventCard as Event } from '@irl/shared';
import { api } from '@/api/client';
import { track } from '@/analytics/track';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';
import { Button } from '@/ui/Button';
import { PlaceArt } from '@/ui/PlaceArt';
import { showToast } from '@/ui/Toast';
import { eventWhen } from '@/util/dates';
import { haptics } from '@/util/haptics';
import { eventPlace, useConfidenceLabel } from '@/cards/EventCard';
import { useCity, useShownImage } from '@/api/meta';
import { eventShareFacts } from '@/util/share';
import { cityDisplayName } from './city';
import { shareUrl } from './links';

type Channel = 'native' | 'copy_link' | 'instagram_story';

/** Counts the share for the organiser; failures are ignored because sharing itself already happened. */
function recordShare(event: Event, channel: Channel) {
  track('event_share', { entityType: 'event', entityId: event.id, props: { channel } });
  api.events.share(event.id, channel).catch(() => undefined);
}

export function ShareSheet({ event, url, visible, onClose }: { event: Event; url: string; visible: boolean; onClose: () => void }) {
  const { t, lang } = useT();
  const city = useCity(event.citySlug);
  const [story, setStory] = useState(false);
  const close = () => {
    setStory(false);
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close} title={story ? t('discovery.share.storyTitle') : t('discovery.share.title')}>
      {story ? (
        <StoryPreview event={event} onDone={close} />
      ) : (
        <View style={styles.options}>
          <Option
            testID="share-link"
            icon="share-social-outline"
            label={t('discovery.share.link')}
            onPress={() => {
              close();
              recordShare(event, 'native');
              void shareUrl(t('share.event', { title: event.title }), url, eventShareFacts(event, lang, cityDisplayName(city, lang)));
            }}
          />
          <Option
            testID="share-copy"
            icon="copy-outline"
            label={t('discovery.share.copy')}
            onPress={() => {
              close();
              recordShare(event, 'copy_link');
              void Clipboard.setStringAsync(url).then(() => {
                haptics.success();
                showToast({ message: t('toast.copied'), icon: 'checkmark-circle' });
              });
            }}
          />
          <Option testID="share-story" icon="logo-instagram" label={t('discovery.share.story')} onPress={() => setStory(true)} />
        </View>
      )}
    </Sheet>
  );
}

function Option({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale testID={testID} kind="card" haptic="tick" onPress={onPress} accessibilityLabel={label} style={styles.option}>
      <View style={[styles.optionIcon, { backgroundColor: colors.surfaceSunken }]}>
        <Icon name={icon} size={24} />
      </View>
      <Text variant="meta" align="center" numberOfLines={2}>
        {label}
      </Text>
    </PressableScale>
  );
}

const STORY = { width: 270, height: 480 };

/** The 9:16 card as it will be shared; captured at 1080 x 1920. */
function StoryPreview({ event, onDone }: { event: Event; onDone: () => void }) {
  const { t, lang } = useT();
  const { height } = useWindowDimensions();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const shown = useShownImage();
  const cover = shown(event.cover);
  const note = useConfidenceLabel()(event);
  const [loaded, setLoaded] = useState(!cover);
  const [busy, setBusy] = useState(false);
  const scale = Math.min(1, (height * 0.55) / STORY.height);

  const share = async () => {
    if (!ref.current) return;
    setBusy(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        showToast({ message: t('discovery.share.storyUnavailable'), icon: 'alert-circle' });
        return;
      }
      const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1920, sizeUnit: 'px' });
      recordShare(event, 'instagram_story');
      await Sharing.shareAsync(uri.startsWith('file://') ? uri : `file://${uri}`, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('discovery.share.story') });
      onDone();
    } catch {
      haptics.error();
      showToast({ message: t('discovery.share.storyFailed'), icon: 'alert-circle' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.story}>
      <Animated.View entering={ZoomIn.springify().damping(18)} style={{ width: STORY.width * scale, height: STORY.height * scale }}>
        {/* Scaled for the preview only: the captured view keeps its full layout size. */}
        <View style={{ width: STORY.width, height: STORY.height, transform: [{ scale }], transformOrigin: 'top left' }}>
          <View ref={ref} collapsable={false} style={styles.card}>
            <View style={styles.cover}>
              {cover ? (
                <Image source={{ uri: cover.urls.md }} style={StyleSheet.absoluteFill} resizeMode="cover" onLoadEnd={() => setLoaded(true)} />
              ) : (
                <PlaceArt seed={event.id} categoryId={event.category.id} style={StyleSheet.absoluteFill} />
              )}
              <LinearGradient colors={['rgba(23,26,44,0.5)', 'rgba(23,26,44,0)', brand.midnight]} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
              <View style={styles.wordmark}>
                <View style={styles.dot} />
                <Text variant="bodyStrong" maxFontSizeMultiplier={1} style={styles.ivory}>
                  IRL Around
                </Text>
              </View>
            </View>
            <View style={styles.info}>
              {event.startsAt || event.confidence !== 'suggestion' ? (
                <Text variant="meta" maxFontSizeMultiplier={1} style={styles.lime} numberOfLines={1}>
                  {eventWhen(event.startsAt, event.timezone, lang)}
                </Text>
              ) : null}
              <Text variant="section" maxFontSizeMultiplier={1} style={styles.ivory} numberOfLines={3}>
                {event.title}
              </Text>
              <Text variant="secondary" maxFontSizeMultiplier={1} style={styles.ivory} numberOfLines={2}>
                {[eventPlace(event), priceText(event)].filter(Boolean).join(' · ')}
              </Text>
              {note ? (
                <Text variant="caption" maxFontSizeMultiplier={1} style={styles.muted}>
                  {note}
                </Text>
              ) : null}
            </View>
            <View style={styles.cta}>
              <Text variant="meta" maxFontSizeMultiplier={1} style={styles.ctaText} numberOfLines={1}>
                {t('discovery.share.storyCta')}
              </Text>
            </View>
          </View>
        </View>
      </Animated.View>
      <Text variant="secondary" tone="secondary" align="center">
        {t('discovery.share.storyBody')}
      </Text>
      {!loaded ? <ActivityIndicator accessibilityLabel={t('discovery.share.storyPreparing')} /> : null}
      <Button testID="story-share" label={t('discovery.share.storyShare')} icon="logo-instagram" loading={busy} disabled={!loaded} onPress={() => void share()} style={styles.stretch} />
    </View>
  );
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: space[3] },
  option: { width: 92, minHeight: 92, alignItems: 'center', gap: space[2] },
  optionIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  story: { alignItems: 'center', gap: space[3] },
  stretch: { alignSelf: 'stretch' },
  card: { width: STORY.width, height: STORY.height, backgroundColor: brand.midnight, borderRadius: radius.lg, overflow: 'hidden' },
  cover: { height: 270 },
  wordmark: { position: 'absolute', top: space[4], left: space[4], flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: brand.lime },
  info: { flex: 1, paddingHorizontal: space[4], gap: 4 },
  cta: { margin: space[4], borderRadius: radius.pill, backgroundColor: brand.lime, paddingVertical: space[2], alignItems: 'center' },
  ivory: { color: brand.ivory },
  lime: { color: brand.lime },
  muted: { color: '#A9ABBA' },
  ctaText: { color: brand.midnight },
});
