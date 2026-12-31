import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { FadeIn } from 'react-native-reanimated';
import { radius, space, type GoingWindow, type VenueGoing, type VenueSummary, type Visibility3 } from '@irl/shared';
import { api } from '@/api/client';
import { useShownImage, useVenueTypeName } from '@/api/meta';
import { useSession } from '@/auth/session';
import { track } from '@/analytics/track';
import { maybeAskForPush } from '@/push/push';
import { applyGoing } from '@/going/useVenueGoing';
import { forgetQuickGoing } from '@/going/useQuickGoing';
import { DateStrip } from '@/going/DateStrip';
import { VisibilitySheet, VISIBILITY_ICONS } from '@/going/VisibilitySheet';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Chip } from '@/ui/Chip';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';
import { Skeleton } from '@/ui/Skeleton';
import { AvatarStack } from '@/ui/Avatar';
import { dateParts, deviceTimeZone, upcomingDates } from '@/util/dates';
import { haptics } from '@/util/haptics';
import { keys } from '@/features/social/kit/keys';
import { failToast, fieldErrors } from '@/features/social/kit/errors';
import { go, paths } from '@/features/social/kit/nav';
import { FormScreen, Field, PickerRow } from '@/features/social/kit/form';
import { VenuePicker } from '@/features/social/kit/pickers';
import { SuccessPanel } from '@/features/social/kit/SuccessPanel';
import { LoadError, SignedOut } from '@/features/social/kit/states';
import { useConfetti } from '@/features/social/kit/Confetti';

const WINDOWS: { value: GoingWindow; key: 'morning' | 'afternoon' | 'evening' | 'lateNight'; icon: 'sunny' | 'partly-sunny' | 'moon' | 'cloudy-night' }[] = [
  { value: 'morning', key: 'morning', icon: 'partly-sunny' },
  { value: 'afternoon', key: 'afternoon', icon: 'sunny' },
  { value: 'evening', key: 'evening', icon: 'moon' },
  { value: 'late_night', key: 'lateNight', icon: 'cloudy-night' },
];

interface Draft {
  date: string;
  window?: GoingWindow | null;
  note?: string;
  visibility?: Visibility3;
}

export default function CreateGoing() {
  const signedIn = useSession().status === 'signedIn';
  const { t } = useT();
  if (!signedIn) {
    return (
      <Screen title={t('social.going.newTitle')} back>
        <SignedOut />
      </Screen>
    );
  }
  return <GoingForm />;
}

function GoingForm() {
  const params = useLocalSearchParams<{ venueId?: string; date?: string }>();
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const typeName = useVenueTypeName();
  const client = useQueryClient();
  const user = useSession().user;
  const [picked, setPicked] = useState<VenueSummary | null>(null);
  const [picking, setPicking] = useState(!params.venueId);
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<Draft>({ date: params.date ?? '' });
  const [done, setDone] = useState<{ date: string; removed?: boolean } | null>(null);
  const { celebrate, confetti } = useConfetti();

  const paramVenue = useQuery({ queryKey: ['venue', params.venueId], queryFn: () => api.venues.get(params.venueId!), enabled: Boolean(params.venueId) });
  const venue: VenueSummary | null = picked ?? paramVenue.data ?? null;
  const shown = useShownImage();
  const cover = shown(venue?.cover);
  const venueId = venue?.id;
  const queryKey = ['venueGoing', venueId, 'create'];
  const going = useQuery({ queryKey, queryFn: () => api.venues.going(venueId!, { days: 30 }), enabled: Boolean(venueId) });

  const timezone = going.data?.timezone ?? deviceTimeZone();
  const today = upcomingDates(1, timezone)[0]!;
  const days = going.data?.days ?? [];
  const day = days.find((d) => d.date === draft.date) ?? days[0];
  const date = day?.date ?? today;
  const mine = day?.mine ?? null;
  const slot = draft.window !== undefined ? draft.window : (mine?.window ?? null);
  const note = draft.note ?? mine?.note ?? '';
  const visibility = draft.visibility ?? mine?.visibility ?? user?.profile.goingVisibility ?? 'followers';

  const save = useMutation({
    mutationFn: () => api.venues.setGoing(venueId!, { date, window: slot, visibility, note: note.trim() || null }),
    onMutate: () => {
      const previous = client.getQueryData<VenueGoing>(queryKey);
      if (previous) client.setQueryData(queryKey, applyGoing(previous, date, visibility));
      setDone({ date });
      celebrate();
      return { previous };
    },
    onSuccess: (data) => {
      client.setQueryData(queryKey, data);
      forgetQuickGoing(venueId!);
      void client.invalidateQueries({ queryKey: ['venueGoing', venueId] });
      void client.invalidateQueries({ queryKey: ['me', 'going'] });
      void client.invalidateQueries({ queryKey: ['home'] });
      void client.invalidateQueries({ queryKey: ['hangouts'] });
      track('going_set', { entityType: 'venue', entityId: venueId });
      void maybeAskForPush();
    },
    onError: (error, _v, context) => {
      if (context?.previous) client.setQueryData(queryKey, context.previous);
      setDone(null);
      const fields = fieldErrors(error);
      failToast(error, () => save.mutate(), fields.date ? t('social.going.errDate') : undefined);
    },
  });

  const remove = useMutation({
    mutationFn: () => api.venues.clearGoing(venueId!, done!.date),
    onMutate: () => setDone((d) => (d ? { ...d, removed: true } : d)),
    onSuccess: (data) => {
      client.setQueryData(queryKey, data);
      forgetQuickGoing(venueId!);
      void client.invalidateQueries({ queryKey: keys.myGoing('upcoming') });
      void client.invalidateQueries({ queryKey: ['home'] });
      void client.invalidateQueries({ queryKey: ['hangouts'] });
      track('going_cleared', { entityType: 'venue', entityId: venueId });
      haptics.toggle();
    },
    onError: (error) => {
      setDone((d) => (d ? { ...d, removed: false } : d));
      failToast(error, () => remove.mutate());
    },
  });

  const picker = (
    <VenuePicker
      visible={picking}
      onClose={() => setPicking(false)}
      onPick={(v) => {
        setPicked(v);
        setDraft({ date: draft.date });
      }}
    />
  );

  if (done && venue) {
    const parts = dateParts(done.date, lang);
    return (
      <Screen back title={t('social.going.newTitle')}>
        {confetti}
        <SuccessPanel
          testID="going-done"
          icon={done.removed ? 'walk-outline' : undefined}
          title={done.removed ? t('social.going.removed') : t('social.going.done')}
          body={t('social.going.doneBody', { place: venue.name, date: parts.long })}>
          {!done.removed ? (
            <Button
              testID="going-make-plan"
              label={t('social.going.makePlan')}
              icon="people"
              onPress={() => go(`/create/plan?venueId=${venue.id}&date=${done.date}`)}
            />
          ) : null}
          <Button label={t('social.going.viewPlace')} variant="secondary" onPress={() => go(paths.venue(venue.citySlug, venue.slug))} />
          {!done.removed ? <Button label={t('social.going.remove')} variant="ghost" onPress={() => remove.mutate()} loading={remove.isPending} /> : null}
        </SuccessPanel>
      </Screen>
    );
  }

  const friends = day?.friends ?? [];
  return (
    <FormScreen
      testID="create-going"
      title={t('social.going.newTitle')}
      footer={
        <Button
          testID="going-submit"
          icon="walk"
          label={mine ? t('social.going.update') : t('social.going.submit')}
          disabled={!venue || !day}
          loading={save.isPending}
          onPress={() => save.mutate()}
        />
      }>
      <Field label={t('social.going.pickPlace')}>
        {venue ? (
          <View style={[styles.venue, { backgroundColor: colors.surfaceRaised }]}>
            <View style={styles.thumb}>
              {cover ? <Img image={cover} size="sm" style={StyleSheet.absoluteFill} /> : <PlaceArt seed={venue.id} venueType={venue.venueType} style={StyleSheet.absoluteFill} />}
            </View>
            <View style={styles.flex}>
              <Text variant="bodyStrong" numberOfLines={2}>
                {venue.name}
              </Text>
              <Text variant="caption" tone="secondary" numberOfLines={1}>
                {[typeName(venue.venueType), venue.locality].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Button label={t('social.common.change')} variant="ghost" size="md" onPress={() => setPicking(true)} />
          </View>
        ) : paramVenue.isFetching ? (
          <Skeleton height={80} radius={radius.card} />
        ) : (
          <PickerRow testID="going-place" icon="location-outline" label={t('social.going.pickPlace')} value={null} placeholder={t('social.going.choosePlace')} onPress={() => setPicking(true)} />
        )}
      </Field>

      {!venue ? (
        <Text tone="secondary" align="center" variant="secondary">
          {t('social.going.pickFirst')}
        </Text>
      ) : going.isError ? (
        <LoadError error={going.error} onRetry={() => void going.refetch()} />
      ) : !day ? (
        <Skeleton height={96} radius={radius.card} />
      ) : (
        <>
          <Field label={t('social.going.when')}>
            <View style={styles.strip}>
              <DateStrip days={days} selected={date} today={today} onSelect={(d) => setDraft({ date: d })} />
            </View>
          </Field>
          <Animated.View key={date} entering={FadeIn.duration(220)} style={[styles.friends, { backgroundColor: colors.surfaceSunken }]}>
            {friends.length > 0 ? (
              <>
                <AvatarStack users={friends} total={friends.length} size={28} ringFirst />
                <Text variant="meta" style={styles.flex}>
                  {tp('going.friendsGoing', friends.length)}
                </Text>
              </>
            ) : (
              <Text variant="caption" tone="secondary" style={styles.flex}>
                {day.count > 0 ? tp('going.count', day.count) : t('social.going.noFriends')}
              </Text>
            )}
          </Animated.View>
          <Field label={t('social.going.window')}>
            <View style={styles.chips}>
              {WINDOWS.map((w) => (
                <Chip
                  key={w.value}
                  label={t(`social.going.${w.key}`)}
                  icon={w.icon}
                  selected={slot === w.value}
                  onPress={() => setDraft((d) => ({ ...d, date, window: slot === w.value ? null : w.value }))}
                />
              ))}
            </View>
          </Field>
          <PickerRow
            testID="going-visibility"
            icon={VISIBILITY_ICONS[visibility]}
            label={t('visibility.sheetTitle')}
            value={t('going.visibilityLabel', { who: t(`visibility.${visibility}`) })}
            placeholder={t('visibility.sheetTitle')}
            onPress={() => setSheet(true)}
          />
          <TextField
            label={t('social.going.note')}
            placeholder={t('social.going.notePlaceholder')}
            value={note}
            maxLength={140}
            onChangeText={(v) => setDraft((d) => ({ ...d, date, note: v }))}
          />
        </>
      )}
      <VisibilitySheet visible={sheet} value={visibility} onClose={() => setSheet(false)} onChange={(v) => setDraft((d) => ({ ...d, date, visibility: v }))} />
      {picker}
      {confetti}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  venue: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[2] },
  thumb: { width: 64, height: 64, borderRadius: radius.md, overflow: 'hidden' },
  strip: { marginHorizontal: -space[4] },
  friends: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radius.card, padding: space[3], minHeight: 52 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
