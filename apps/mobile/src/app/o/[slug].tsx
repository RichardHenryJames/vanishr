import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { space, type OrganizerDetail } from '@irl/shared';
import { api } from '@/api/client';
import { requireSignIn } from '@/auth/gate';
import { useT } from '@/i18n/useT';
import { EventCard } from '@/cards/EventCard';
import { VenueCard } from '@/cards/cards';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Badge } from '@/ui/Badge';
import { openUrl, shareLink } from '@/util/share';
import { keys } from '@/features/social/kit/keys';
import { go, paths } from '@/features/social/kit/nav';
import { ActionSheet } from '@/features/social/kit/actions';
import { DetailSkeleton, LoadError } from '@/features/social/kit/states';
import { ReportSheet, type ReportTarget } from '@/features/social/kit/ReportSheet';
import { OrganizerLogo } from '@/features/social/organiser/parts';

export default function OrganiserPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const organiser = useQuery({ queryKey: keys.organizerBySlug(slug), queryFn: () => api.organizers.bySlug(slug) });
  if (!organiser.data) {
    return (
      <Screen back>
        {organiser.isError ? <LoadError error={organiser.error} onRetry={() => void organiser.refetch()} /> : <DetailSkeleton />}
      </Screen>
    );
  }
  return <Page organiser={organiser.data} />;
}

function Page({ organiser: o }: { organiser: OrganizerDetail }) {
  const { t } = useT();
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const share = () => void shareLink(o.name, `/o/${o.slug}`);
  return (
    <Screen back title={o.name} testID="organiser-page" right={<IconButton icon="ellipsis-horizontal" label={t('social.common.more')} onPress={() => setMenu(true)} />}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.hero}>
          <OrganizerLogo organizer={o} size={96} />
          <Text variant="headline" align="center" accessibilityRole="header">
            {o.name}
          </Text>
          <View style={styles.badges}>
            {o.verified ? <Badge tone="accent" icon="checkmark-circle" label={t('social.organiser.verified')} /> : null}
            {o.city ? <Badge tone="violet" icon="location" label={o.city.name} /> : null}
          </View>
          {o.description ? (
            <Text variant="body" align="center">
              {o.description}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {o.canEdit ? <Button testID="organiser-manage" size="md" label={t('social.organiser.manage')} icon="settings-outline" onPress={() => go(`/organizer/${o.id}`)} style={styles.flex} /> : null}
            {o.website ? <Button size="md" variant="secondary" icon="globe-outline" label={t('social.organiser.website_action')} onPress={() => void openUrl(o.website!)} style={styles.flex} /> : null}
            {o.instagramHandle ? (
              <Button size="md" variant="secondary" icon="logo-instagram" label="Instagram" onPress={() => void openUrl(`https://instagram.com/${o.instagramHandle!.replace(/^@/, '')}`)} style={styles.flex} />
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <Text variant="section" accessibilityRole="header">
            {t('social.organiser.upcoming')}
          </Text>
          {o.upcoming.length ? (
            o.upcoming.map((e, i) => (
              <Entrance key={e.id} index={i}>
                <EventCard event={e} onPress={() => go(paths.event(e.citySlug, e.slug))} />
              </Entrance>
            ))
          ) : (
            <Text variant="secondary" tone="secondary">
              {t('social.organiser.noUpcoming')}
            </Text>
          )}
        </View>

        {o.venues.length ? (
          <View style={styles.section}>
            <Text variant="section" accessibilityRole="header">
              {t('social.organiser.places')}
            </Text>
            {o.venues.map((v) => (
              <VenueCard key={v.id} venue={v} onPress={() => go(paths.venue(v.citySlug, v.slug))} />
            ))}
          </View>
        ) : null}
      </ScrollView>
      <ActionSheet
        visible={menu}
        onClose={() => setMenu(false)}
        title={o.name}
        actions={[
          { key: 'share', label: t('common.share'), icon: 'share-outline', onPress: share },
          ...(!o.canEdit ? [{ key: 'report', label: t('social.organiser.report'), icon: 'flag-outline' as const, destructive: true, onPress: () => requireSignIn('generic', () => setReport({ type: 'organizer', id: o.id })) }] : []),
        ]}
      />
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 130 },
  body: { padding: space[4], paddingBottom: space[9], gap: space[6] },
  hero: { alignItems: 'center', gap: space[2] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[1] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'stretch', gap: space[2], marginTop: space[2] },
  section: { gap: space[3] },
});
