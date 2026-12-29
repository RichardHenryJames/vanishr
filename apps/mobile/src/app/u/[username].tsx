import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { radius, space, type EventCard as Event, type UserProfile } from '@irl/shared';
import { api } from '@/api/client';
import { requireSignIn } from '@/auth/gate';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { EventCard } from '@/cards/EventCard';
import { CommunityCard } from '@/cards/cards';
import { PressableScale } from '@/motion/PressableScale';
import { CountTicker } from '@/motion/CountTicker';
import { Entrance } from '@/motion/Entrance';
import { Rail } from '@/motion/Rail';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Icon, type IconName } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { openUrl, shareLink } from '@/util/share';
import { keys } from '@/features/social/kit/keys';
import { go, goBack, paths } from '@/features/social/kit/nav';
import { ActionSheet, useConfirm, type SheetAction } from '@/features/social/kit/actions';
import { DetailSkeleton, LoadError } from '@/features/social/kit/states';
import { ReportSheet, type ReportTarget } from '@/features/social/kit/ReportSheet';
import { blockUser } from '@/features/social/kit/block';
import { openChat } from '@/features/social/chat/openChat';
import { FollowButton } from '@/features/social/profile/FollowButton';

export default function ProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const profile = useQuery({ queryKey: keys.profile(username), queryFn: () => api.users.get(username) });
  if (!profile.data) {
    return (
      <Screen back title={`@${username}`}>
        {profile.isError ? <LoadError error={profile.error} onRetry={() => void profile.refetch()} /> : <DetailSkeleton />}
      </Screen>
    );
  }
  return <ProfileView profile={profile.data} />;
}

function Stat({ value, label, onPress }: { value: number; label: string; onPress?: () => void }) {
  return (
    <PressableScale onPress={onPress} disabled={!onPress} accessibilityLabel={`${value} ${label}`} style={styles.stat}>
      <CountTicker count={value} variant="subsection" />
      <Text variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

function Link({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale haptic="tick" onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={styles.link}>
      <Icon name={icon} size={16} color={colors.violet} />
      <Text variant="meta" tone="violet" numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

function EventRail({ title, events }: { title: string; events: Event[] }) {
  return (
    <View style={styles.section}>
      <Text variant="section" accessibilityRole="header" style={styles.pad}>
        {title}
      </Text>
      <Rail data={events} keyFor={(e) => e.id} itemWidth={260} renderItem={(e) => <EventCard event={e} onPress={() => go(paths.event(e.citySlug, e.slug))} />} />
    </View>
  );
}

function ProfileView({ profile: p }: { profile: UserProfile }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const signedIn = useSession().status === 'signedIn';
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const { ask, dialog } = useConfirm();
  const self = p.relationship.isSelf;
  const person = { id: p.id, name: p.displayName };
  const canList = !p.restricted || self;

  const block = () =>
    ask({
      title: t('social.profile.blockTitle', { name: p.displayName }),
      body: t('social.profile.blockBody'),
      confirmLabel: t('social.profile.block'),
      destructive: true,
      onConfirm: () => void blockUser(person).then((ok) => ok && goBack()),
    });

  const menuActions: SheetAction[] = [
    { key: 'share', label: t('social.profile.share'), icon: 'share-outline', onPress: () => void shareLink(p.displayName, `/u/${p.username}`) },
    ...(!self
      ? [
          { key: 'report', label: t('social.profile.report'), icon: 'flag-outline' as const, destructive: true, onPress: () => requireSignIn('generic', () => setReport({ type: 'user', id: p.id, blockUser: person })) },
          { key: 'block', label: t('social.profile.block'), icon: 'ban-outline' as const, destructive: true, onPress: () => requireSignIn('generic', block) },
        ]
      : []),
  ];

  const website = p.website;
  const instagram = p.instagramHandle;

  return (
    <Screen back title={`@${p.username}`} testID="user-profile" right={<IconButton icon="ellipsis-horizontal" label={t('social.common.more')} testID="user-more" onPress={() => setMenu(true)} />}>
      <ScrollView contentContainerStyle={styles.body}>
        <Animated.View entering={FadeInDown.springify().damping(20)} style={styles.header}>
          <Avatar user={p} size={104} ring={p.relationship.following === 'accepted'} />
          <Text variant="headline" align="center" accessibilityRole="header">
            {p.displayName}
          </Text>
          <View style={styles.badges}>
            {p.relationship.followedBy ? <Badge label={t('social.profile.followsYou')} /> : null}
            {p.city ? <Badge tone="violet" icon="location" label={p.city.name} /> : null}
          </View>
          {p.bio ? (
            <Text variant="body" align="center">
              {p.bio}
            </Text>
          ) : null}
          {website || instagram ? (
            <View style={styles.links}>
              {website ? <Link icon="globe-outline" label={website.replace(/^https?:\/\//, '').replace(/\/$/, '')} onPress={() => void openUrl(website)} /> : null}
              {instagram ? <Link icon="logo-instagram" label={`@${instagram.replace(/^@/, '')}`} onPress={() => void openUrl(`https://instagram.com/${instagram.replace(/^@/, '')}`)} /> : null}
            </View>
          ) : null}
        </Animated.View>

        <View style={styles.stats}>
          <Stat value={p.counts.followers} label={t('social.profile.followersLabel')} onPress={canList && signedIn ? () => go(paths.people(p.id, 'followers', p.username)) : undefined} />
          <Stat value={p.counts.following} label={t('social.profile.followingLabel')} onPress={canList && signedIn ? () => go(paths.people(p.id, 'following', p.username)) : undefined} />
          <Stat value={p.counts.communities} label={t('social.profile.communitiesLabel')} />
        </View>

        <View style={styles.actions}>
          {self ? (
            <Button label={t('social.profile.edit')} variant="secondary" size="md" onPress={() => go('/profile/edit')} style={styles.flex} />
          ) : (
            <>
              <FollowButton testID="follow-button" userId={p.id} name={p.displayName} following={p.relationship.following} followedBy={p.relationship.followedBy} restricted={p.restricted} style={styles.flex} />
              <Button testID="message-button" label={t('social.profile.message')} variant="secondary" size="md" icon="chatbubble-outline" onPress={() => openChat({ kind: 'dm', id: p.id })} style={styles.flex} />
            </>
          )}
        </View>

        {p.restricted && !self ? (
          <View style={[styles.locked, { backgroundColor: colors.surfaceRaised }]}>
            <View style={[styles.lockIcon, { backgroundColor: colors.violetSoft }]}>
              <Icon name="lock-closed" size={28} />
            </View>
            <Text variant="subsection" align="center">
              {t('social.profile.privateTitle')}
            </Text>
            <Text variant="secondary" tone="secondary" align="center">
              {t('social.profile.privateBody')}
            </Text>
          </View>
        ) : (
          <>
            {p.interests.length ? (
              <View style={[styles.section, styles.pad]}>
                <Text variant="section" accessibilityRole="header">
                  {t('social.profile.interestsSection')}
                </Text>
                <View style={styles.badges}>
                  {p.interests.map((i) => (
                    <Badge key={i.id} tone="violet" label={i.names[lang]} />
                  ))}
                </View>
              </View>
            ) : null}
            {p.upcoming.length ? (
              <EventRail title={t('social.profile.goingSection')} events={p.upcoming} />
            ) : (
              <View style={[styles.section, styles.pad]}>
                <Text variant="section" accessibilityRole="header">
                  {t('social.profile.goingSection')}
                </Text>
                <Text variant="secondary" tone="secondary">
                  {t('social.profile.nothingUpcoming')}
                </Text>
              </View>
            )}
            {p.attended?.length ? <EventRail title={t('social.profile.beenSection')} events={p.attended} /> : null}
            {p.communities.length ? (
              <View style={[styles.section, styles.pad]}>
                <Text variant="section" accessibilityRole="header">
                  {t('social.profile.communitiesSection')}
                </Text>
                {p.communities.map((c, i) => (
                  <Entrance key={c.id} index={i}>
                    <CommunityCard community={c} onPress={() => go(paths.community(c.citySlug, c.slug))} />
                  </Entrance>
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
      <ActionSheet visible={menu} onClose={() => setMenu(false)} title={p.displayName} actions={menuActions} />
      <ReportSheet target={report} onClose={() => setReport(null)} onBlock={(u) => void blockUser(u).then((ok) => ok && goBack())} />
      {dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { paddingBottom: space[9], gap: space[4] },
  header: { alignItems: 'center', gap: space[2], paddingHorizontal: space[4] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[1], justifyContent: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3], justifyContent: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, maxWidth: 240 },
  stats: { flexDirection: 'row', justifyContent: 'space-evenly', paddingHorizontal: space[4] },
  stat: { alignItems: 'center', minWidth: 80, minHeight: 48 },
  actions: { flexDirection: 'row', gap: space[2], paddingHorizontal: space[4] },
  locked: { marginHorizontal: space[4], borderRadius: radius.card, alignItems: 'center', padding: space[6], gap: space[2] },
  lockIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  section: { gap: space[3] },
  pad: { paddingHorizontal: space[4] },
});
