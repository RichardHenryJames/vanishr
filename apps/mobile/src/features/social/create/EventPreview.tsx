import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { aspect, radius, space, type Category, type ImageRef, type Lang } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { localeTag } from '@/i18n';
import { PlaceArt } from '@/ui/PlaceArt';
import { Badge } from '@/ui/Badge';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';
import { eventWhen } from '@/util/dates';

export function priceText(isFree: boolean, min: number | null, max: number | null, currency: string | undefined, lang: Lang, freeLabel: string): string {
  if (isFree) return freeLabel;
  const money = (v: number) => new Intl.NumberFormat(localeTag(lang), { style: currency ? 'currency' : 'decimal', currency, maximumFractionDigits: 0 }).format(v);
  if (min === null && max === null) return '';
  if (min !== null && max !== null && max !== min) return `${money(min)} – ${money(max)}`;
  return money(min ?? max!);
}

export interface PreviewData {
  title: string;
  cover: ImageRef | null;
  localCover: string | null;
  category: Category | null;
  startsAt: string | null;
  timezone: string;
  place: string;
  price: string;
  free: boolean;
  visibility: string;
}

function Row({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Icon name={icon} size={18} color={colors.violet} />
      <Text variant="meta" tone="secondary" style={styles.rowLabel}>
        {label}
      </Text>
      <Text variant="secondary" weight={700} style={styles.flex}>
        {value}
      </Text>
    </View>
  );
}

/** The event as people will see it in a feed, then the details underneath. No live actions: nothing exists yet. */
export function EventPreview({ data }: { data: PreviewData }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const when = data.startsAt ? eventWhen(data.startsAt, data.timezone, lang) : '';
  return (
    <View style={styles.wrap}>
      <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
        <View style={styles.cover}>
          {data.localCover ?? data.cover ? (
            <Image source={{ uri: data.localCover ?? data.cover!.urls.md }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <PlaceArt seed={data.title || 'preview'} categoryId={data.category?.id} style={StyleSheet.absoluteFill} />
          )}
          {data.free ? <Badge tone="accent" label={t('common.free')} style={styles.badge} /> : null}
        </View>
        <View style={styles.body}>
          <Text variant="meta" tone="violet">
            {when}
          </Text>
          <Text variant="eventTitle" numberOfLines={3}>
            {data.title}
          </Text>
          <Text variant="secondary" tone="secondary" numberOfLines={2}>
            {[data.place, data.price && !data.free ? data.price : ''].filter(Boolean).join(' · ')}
          </Text>
          {data.category ? (
            <Text variant="caption" tone="tertiary">
              {data.category.names[lang]}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={[styles.summary, { backgroundColor: colors.surface }]}>
        <Row icon="time-outline" label={t('social.event.summaryWhen')} value={when} />
        <Row icon="location-outline" label={t('social.event.summaryWhere')} value={data.place} />
        <Row icon="pricetag-outline" label={t('social.event.summaryPrice')} value={data.price || '—'} />
        <Row icon="eye-outline" label={t('social.event.summaryVisibility')} value={data.visibility} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[4] },
  card: { borderRadius: radius.card, overflow: 'hidden', elevation: 3, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  cover: { aspectRatio: aspect.card },
  badge: { position: 'absolute', left: space[2], top: space[2] },
  body: { padding: space[3], gap: 2 },
  summary: { borderRadius: radius.card, padding: space[3], gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  rowLabel: { width: 82 },
  flex: { flex: 1 },
});
