/**
 * Dev-only design kit (route /_design): every shared building block with sample data, in light and dark, plus a native module
 * check. Loaded only by non-production builds, so the fixtures never ship.
 */
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type, type EventCard as Event, type GoingDay, type Visibility3 } from '@irl/shared';
import { AdSlot } from '@/ads/AdSlot';
import { CommunityCard, HangoutCard, PlanCard, UserRow, VenueCard } from '@/cards/cards';
import { EventCard } from '@/cards/EventCard';
import * as fx from '@/dev/fixtures';
import { applyGoing } from '@/going/useVenueGoing';
import { GoingPanel } from '@/going/GoingPanel';
import { useT } from '@/i18n/useT';
import { BurstButton } from '@/motion/BurstButton';
import { CountTicker } from '@/motion/CountTicker';
import { HeroCarousel } from '@/motion/HeroCarousel';
import { Rail } from '@/motion/Rail';
import { useTheme } from '@/theme/ThemeProvider';
import type { ThemePref } from '@/state/prefs';
import { Avatar, AvatarStack } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Chip } from '@/ui/Chip';
import { CodeInput } from '@/ui/CodeInput';
import { Dialog } from '@/ui/Dialog';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { IconButton } from '@/ui/IconButton';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Screen } from '@/ui/Screen';
import { SectionHeader } from '@/ui/SectionHeader';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Sheet } from '@/ui/Sheet';
import { Skeleton } from '@/ui/Skeleton';
import { Switch } from '@/ui/Switch';
import { Text, type TextVariant } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { showToast } from '@/ui/Toast';
import { NativeChecks } from './NativeChecks';
function Block({ title, children, inset = true }: { title: string; children: ReactNode; inset?: boolean }) {
  return (
    <View style={styles.block}>
      <SectionHeader title={title} />
      <View style={inset ? styles.inset : null}>{children}</View>
    </View>
  );
}

export function DesignKit() {
  const { colors, pref, setPref } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [chip, setChip] = useState('music');
  const [on, setOn] = useState(true);
  const [checked, setChecked] = useState(false);
  const [code, setCode] = useState('12');
  const [text, setText] = useState('');
  const [count, setCount] = useState(41);
  const [active, setActive] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [days, setDays] = useState<GoingDay[]>(() => fx.goingDays());

  const press = () => showToast({ message: 'Pressed', icon: 'hand-left' });
  const set = (date: string, visibility: Visibility3 | null) =>
    setDays((current) => applyGoing({ venueId: fx.venues[0]!.id, timezone: 'Asia/Kolkata', days: current }, date, visibility).days);
  const hero = fx.events.slice(0, 4);
  const heroHeight = Math.round((width - space[4] * 2) * 1.05);

  return (
    <Screen title={t('design.title')} back testID="design">
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space[10] }} keyboardShouldPersistTaps="handled">
        <View style={styles.inset}>
          <Text tone="secondary">{t('design.subtitle')}</Text>
          <SegmentedControl<ThemePref>
            segments={[
              { value: 'system', label: t('settings.themeSystem') },
              { value: 'light', label: t('design.light') },
              { value: 'dark', label: t('design.dark') },
            ]}
            value={pref}
            onChange={setPref}
          />
        </View>

        <Block title="Type">
          {(Object.keys(type) as TextVariant[]).map((variant) => (
            <Text key={variant} variant={variant}>
              {variant} · आज शाम
            </Text>
          ))}
        </Block>

        <Block title="Controls">
          <Button label="Primary" icon="sparkles" onPress={press} />
          <Button label="Secondary" variant="secondary" onPress={press} />
          <View style={styles.row}>
            <Button label="Ghost" variant="ghost" size="md" onPress={press} style={styles.flex} />
            <Button label="Danger" variant="danger" size="md" onPress={press} style={styles.flex} />
          </View>
          <View style={styles.wrap}>
            {fx.categories.map((c) => (
              <Chip key={c.id} label={c.name} selected={chip === c.id} onPress={() => setChip(c.id)} />
            ))}
          </View>
          <View style={styles.wrap}>
            <Badge label="Neutral" />
            <Badge tone="accent" label="Free" />
            <Badge tone="violet" label="Voting" icon="people" />
            <Badge tone="warning" label="Sample" />
            <Badge tone="danger" label="Cancelled" />
          </View>
          <View style={styles.row}>
            <IconButton icon="share-outline" label="Share" onPress={press} background={colors.surfaceSunken} />
            <IconButton icon="notifications-outline" label="Activity" onPress={press} badge={3} />
            <BurstButton active={active} onPress={() => setActive((v) => !v)} icon="heart-outline" activeIcon="heart" label={t('common.save')} />
            <Button label="+1" size="md" variant="secondary" onPress={() => setCount((c) => c + 1)} />
            <CountTicker count={count} variant="section" tone="violet" />
            <View style={styles.flex} />
            <Switch label="Switch" value={on} onValueChange={setOn} />
          </View>
          <Checkbox checked={checked} onChange={setChecked} label={t('auth.adult')} />
          <TextField label={t('auth.email')} value={text} onChangeText={setText} placeholder={t('auth.emailPlaceholder')} />
          <CodeInput label={t('auth.codeLabel')} value={code} onChange={setCode} />
          <View style={styles.row}>
            <AvatarStack users={fx.people} size={32} max={4} ringFirst />
            <Avatar user={fx.people[0]!} size={44} ring />
          </View>
        </Block>

        <Block title="Feedback">
          <Skeleton height={20} width="70%" />
          <Skeleton height={120} radius={radius.card} />
          <View style={styles.row}>
            <Button label="Toast" size="md" variant="secondary" style={styles.flex} onPress={() => showToast({ message: t('toast.saved'), icon: 'bookmark', actionLabel: t('toast.retry'), onAction: press })} />
            <Button label="Sheet" size="md" variant="secondary" style={styles.flex} onPress={() => setSheet(true)} />
            <Button label="Dialog" size="md" variant="secondary" style={styles.flex} onPress={() => setDialog(true)} />
          </View>
          <EmptyState compact illustration="no-events" title={t('explore.emptyTitle')} body={t('explore.emptyBody')} actionLabel={t('common.retry')} onAction={press} />
          <ErrorState title={t('home.errorTitle')} onRetry={press} />
        </Block>

        <Block title="Hero" inset={false}>
          <HeroCarousel<Event>
            items={hero}
            keyFor={(e) => e.id}
            height={heroHeight}
            accessibilityLabel="Featured"
            slideLabel={(e) => e.title}
            renderItem={(event, _i, media) => (
              <View style={styles.slide}>
                {media(event.cover ? <Img image={event.cover} style={StyleSheet.absoluteFill} /> : <PlaceArt seed={event.id} categoryId={event.category.id} style={StyleSheet.absoluteFill} />)}
                <View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
                  <Text variant="section" tone="onDark" numberOfLines={2}>
                    {event.title}
                  </Text>
                </View>
              </View>
            )}
          />
        </Block>

        <Block title="Events" inset={false}>
          <Rail data={fx.events} keyFor={(e) => e.id} itemWidth={Math.min(280, width * 0.72)} renderItem={(e) => <EventCard event={e} onPress={press} />} />
          <View style={styles.inset}>
            <EventCard event={fx.events[1]!} variant="compact" onPress={press} />
            <EventCard event={fx.events[2]!} variant="preview" onPress={press} />
          </View>
        </Block>

        <Block title="Places, people, plans" inset={false}>
          <Rail data={fx.hangouts} keyFor={(v) => v.id} itemWidth={240} renderItem={(v) => <HangoutCard hangout={v} onPress={press} />} />
          <Rail data={fx.venues} keyFor={(v) => v.id} itemWidth={220} renderItem={(v) => <VenueCard venue={v} onPress={press} />} />
          <Rail data={fx.communities} keyFor={(c) => c.id} itemWidth={200} renderItem={(c) => <CommunityCard community={c} onPress={press} />} />
          <View style={styles.inset}>
            {fx.plans.map((p) => (
              <PlanCard key={p.id} plan={p} onPress={press} />
            ))}
            <UserRow user={fx.people[1]!} ring onPress={press} />
          </View>
        </Block>

        <Block title="I'm going" inset={false}>
          <GoingPanel days={days} timezone="Asia/Kolkata" defaultVisibility="followers" onSet={set} onClear={(date) => set(date, null)} onMakePlan={press} onOpenUser={press} />
        </Block>

        <Block title="Ads (test units)">
          <AdSlot kind="banner" />
          <AdSlot kind="native" />
        </Block>

        <Block title={t('design.native')}>
          <NativeChecks />
        </Block>
      </ScrollView>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Snap sheet" snapPoints={[0.4, 0.85]}>
        <ScrollView contentContainerStyle={styles.inset}>
          {fx.people.map((p) => (
            <UserRow key={p.id} user={p} />
          ))}
        </ScrollView>
      </Sheet>
      <Dialog
        visible={dialog}
        title="Dialog"
        body="A short question with two answers."
        onClose={() => setDialog(false)}
        actions={[
          { label: t('common.ok'), onPress: () => setDialog(false) },
          { label: t('common.cancel'), variant: 'ghost', onPress: () => setDialog(false) },
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: space[6] },
  inset: { paddingHorizontal: space[4], gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  flex: { flex: 1 },
  slide: { flex: 1, borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'flex-end' },
  scrim: { padding: space[4] },
});
