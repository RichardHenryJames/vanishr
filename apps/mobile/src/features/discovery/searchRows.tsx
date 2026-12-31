import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space, type CommunitySummary, type OrganizerSummary, type Suggestion } from '@irl/shared';
import { useShownImage } from '@/api/meta';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';

const SUGGESTION: Record<Suggestion['type'], { icon: IconName; label: 'typeEvent' | 'typeVenue' | 'typeCommunity' | 'typeCategory' | 'typeLocation' | 'typeQuery' }> = {
  event: { icon: 'calendar-outline', label: 'typeEvent' },
  venue: { icon: 'storefront-outline', label: 'typeVenue' },
  community: { icon: 'people-outline', label: 'typeCommunity' },
  category: { icon: 'pricetag-outline', label: 'typeCategory' },
  location: { icon: 'location-outline', label: 'typeLocation' },
  query: { icon: 'time-outline', label: 'typeQuery' },
};

export function SuggestionRow({ suggestion, onPress }: { suggestion: Suggestion; onPress: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const look = SUGGESTION[suggestion.type];
  const sub = [t(`discovery.search.${look.label}`), suggestion.sublabel].filter(Boolean).join(' · ');
  return (
    <PressableScale kind="card" haptic="tick" onPress={onPress} accessibilityLabel={`${suggestion.label}, ${sub}`} style={styles.row}>
      <View style={[styles.icon, { backgroundColor: colors.surfaceSunken }]}>
        <Icon name={look.icon} size={20} color={colors.textSecondary} />
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {suggestion.label}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <Icon name="arrow-forward" size={16} color={colors.textTertiary} />
    </PressableScale>
  );
}

export const CommunityRow = memo(function CommunityRow({ community, onPress }: { community: CommunitySummary; onPress: () => void }) {
  const { t, tp } = useT();
  const shown = useShownImage();
  const cover = shown(community.cover);
  const line = [community.category?.name, tp('cards.members', community.memberCount)].filter(Boolean).join(' · ');
  return (
    <PressableScale kind="card" onPress={onPress} accessibilityLabel={`${community.name}, ${line}`} style={styles.row}>
      <View style={styles.thumb}>
        {cover ? <Img image={cover} size="sm" style={StyleSheet.absoluteFill} /> : <PlaceArt seed={community.id} categoryId={community.category?.id} style={StyleSheet.absoluteFill} />}
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {community.name}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {line}
        </Text>
        {community.confidence === 'demo' ? <Badge label={t('common.sample')} /> : null}
      </View>
    </PressableScale>
  );
});

export function OrganizerRow({ organizer, onPress }: { organizer: OrganizerSummary; onPress: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const sub = organizer.verified ? t('discovery.search.verified') : t('discovery.search.organizer');
  return (
    <PressableScale kind="card" onPress={onPress} accessibilityLabel={`${organizer.name}, ${sub}`} style={styles.row}>
      <Avatar user={{ id: organizer.id, username: organizer.slug, displayName: organizer.name, avatar: organizer.logo }} size={48} />
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {organizer.name}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {organizer.verified ? <Icon name="checkmark-circle" size={20} color={colors.violet} /> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 60 },
  icon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  thumb: { width: 64, height: 64, borderRadius: radius.md, overflow: 'hidden' },
});
