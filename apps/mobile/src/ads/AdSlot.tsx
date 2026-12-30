import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BannerAd, BannerAdSize, NativeAd, NativeAdView, NativeAsset, NativeAssetType, NativeMediaView } from 'react-native-google-mobile-ads';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Text } from '@/ui/Text';
import { adsStore, unitId } from './ads';

/**
 * A banner under a main list, or a native ad among places and people. Renders nothing when ads are off, not yet allowed by
 * consent, or failed to load, so a screen never shows an empty box.
 */
export function AdSlot({ kind, style }: { kind: 'banner' | 'native'; style?: StyleProp<ViewStyle> }) {
  const ready = adsStore.use((s) => s.started && s.enabled);
  const id = unitId(kind);
  if (!ready || !id) return null;
  return kind === 'banner' ? <Banner unit={id} style={style} /> : <Native unit={id} style={style} />;
}

function Banner({ unit, style }: { unit: string; style?: StyleProp<ViewStyle> }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <View style={[styles.banner, style]}>
      <BannerAd unitId={unit} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} onAdFailedToLoad={() => setFailed(true)} />
    </View>
  );
}

function Native({ unit, style }: { unit: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const { t } = useT();
  const [ad, setAd] = useState<NativeAd | null>(null);

  useEffect(() => {
    let live = true;
    let loaded: NativeAd | null = null;
    NativeAd.createForAdRequest(unit)
      .then((next) => {
        if (!live) next.destroy();
        else {
          loaded = next;
          setAd(next);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
      loaded?.destroy();
    };
  }, [unit]);

  if (!ad) return null;
  return (
    <NativeAdView nativeAd={ad} style={[styles.native, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }, style]}>
      <View style={styles.row}>
        <View style={[styles.badge, { borderColor: colors.violet }]}>
          <Text variant="caption" weight={800} tone="violet">
            {t('ads.label')}
          </Text>
        </View>
        <NativeAsset assetType={NativeAssetType.HEADLINE}>
          <Text variant="bodyStrong" numberOfLines={1} style={styles.flex}>
            {ad.headline}
          </Text>
        </NativeAsset>
      </View>
      <NativeMediaView style={styles.media} />
      {ad.body ? (
        <NativeAsset assetType={NativeAssetType.BODY}>
          <Text variant="caption" tone="secondary" numberOfLines={2}>
            {ad.body}
          </Text>
        </NativeAsset>
      ) : null}
      {ad.callToAction ? (
        <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
          <Text variant="meta" tone="violet" align="center" style={[styles.cta, { borderColor: colors.violet }]}>
            {ad.callToAction}
          </Text>
        </NativeAsset>
      ) : null}
    </NativeAdView>
  );
}

const styles = StyleSheet.create({
  banner: { alignItems: 'center' },
  native: { borderRadius: radius.card, borderWidth: 1, padding: space[3], gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingRight: space[6] },
  badge: { borderWidth: 1, borderRadius: radius.xs, paddingHorizontal: 5 },
  flex: { flex: 1 },
  // The library sizes the view from the video's shape; a tall video would shrink below AdMob's 120x120 minimum.
  media: { width: '100%', height: 180, aspectRatio: undefined, borderRadius: radius.md, overflow: 'hidden' },
  cta: { borderWidth: 1.5, borderRadius: radius.pill, paddingVertical: space[2], overflow: 'hidden' },
});
