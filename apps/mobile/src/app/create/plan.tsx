import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { radius, space, ApiError, type PlanDetail, type PlanInput, type PlanOptionInput } from '@irl/shared';
import { api } from '@/api/client';
import { useMeta, useVenueTypeName } from '@/api/meta';
import { useSession } from '@/auth/session';
import { track } from '@/analytics/track';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { prefs } from '@/state/prefs';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { TextField } from '@/ui/TextField';
import { Icon, type IconName } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { showToast } from '@/ui/Toast';
import { dateParts, eventWhen } from '@/util/dates';
import { haptics } from '@/util/haptics';
import { onFlowCompleted } from '@/ads/ads';
import { keys } from '@/features/social/kit/keys';
import { errorText, failToast, fieldErrors } from '@/features/social/kit/errors';
import { goBack, go, paths, replaceWith } from '@/features/social/kit/nav';
import { useSubmissionKey } from '@/features/social/kit/data';
import { ChoiceCards, Field, FormScreen, Stepper } from '@/features/social/kit/form';
import { DateTimeField } from '@/features/social/kit/DateTimeField';
import { EventPicker, VenuePicker } from '@/features/social/kit/pickers';
import { DetailSkeleton, LoadError, SignedOut } from '@/features/social/kit/states';
import { useDiscardGuard } from '@/features/social/kit/actions';
import { fromWall } from '@/features/social/kit/zoned';

interface OptionDraft {
  key: string;
  title: string;
  subtitle: string;
  icon: IconName;
  input: PlanOptionInput;
}

const WHEN = ['tonight', 'tomorrow', 'weekend', 'nextWeek'] as const;
const MAX_OPTIONS = 8;

export default function CreatePlan() {
  const params = useLocalSearchParams<{ venueId?: string; eventId?: string; date?: string; editId?: string }>();
  const signedIn = useSession().status === 'signedIn';
  const { t } = useT();
  const existing = useQuery({ queryKey: keys.plan(params.editId ?? ''), queryFn: () => api.plans.get(params.editId!), enabled: signedIn && Boolean(params.editId) });
  const title = params.editId ? t('social.plan.editTitle') : t('social.plan.newTitle');
  if (!signedIn) {
    return (
      <Screen title={title} back>
        <SignedOut />
      </Screen>
    );
  }
  if (params.editId && !existing.data) {
    return (
      <Screen title={title} back>
        {existing.isError ? <LoadError error={existing.error} onRetry={() => void existing.refetch()} /> : <DetailSkeleton />}
      </Screen>
    );
  }
  return <PlanForm existing={existing.data ?? null} venueId={params.venueId} eventId={params.eventId} date={params.date} />;
}

function PlanForm({ existing, venueId, eventId, date }: { existing: PlanDetail | null; venueId?: string; eventId?: string; date?: string }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const typeName = useVenueTypeName();
  const client = useQueryClient();
  const meta = useMeta();
  const user = useSession().user;
  const citySlug = prefs.use((s) => s.citySlug) ?? user?.citySlug ?? null;
  const city = meta.data?.cities.find((c) => c.slug === (existing?.city?.slug ?? citySlug)) ?? null;
  const timezone = existing?.timeZone ?? city?.timezone ?? 'Asia/Kolkata';

  const venue = useQuery({ queryKey: ['venue', venueId], queryFn: () => api.venues.get(venueId!), enabled: Boolean(venueId) && !existing });
  const event = useQuery({ queryKey: ['event', 'id', eventId], queryFn: () => api.events.get(eventId!), enabled: Boolean(eventId) && !existing });

  const [titleText, setTitleText] = useState<string | null>(existing?.title ?? null);
  const [timeLabel, setTimeLabel] = useState<string | null>(existing?.timeLabel ?? null);
  const [startsAt, setStartsAt] = useState<string | null | undefined>(existing ? existing.startsAt : undefined);
  const [description, setDescription] = useState(existing?.description ?? '');
  const [editedOptions, setEditedOptions] = useState<OptionDraft[] | null>(null);
  const [idea, setIdea] = useState<string | null>(null);
  const [joinPolicy, setJoinPolicy] = useState<'link' | 'invited_only'>(existing?.joinPolicy ?? 'link');
  const [maxMembers, setMaxMembers] = useState(existing?.maxMembers ?? 10);
  const [closesAt, setClosesAt] = useState<string | null>(existing?.votingClosesAt ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [venuePicker, setVenuePicker] = useState(false);
  const [eventPicker, setEventPicker] = useState(false);
  const [now] = useState(() => new Date());
  const keyFor = useSubmissionKey();

  // A date passed from "I'm going" or an event pre-fills the time until the person changes it.
  const fromDate = (() => {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const [y, m, d] = date.split('-').map(Number) as [number, number, number];
    const at = fromWall({ y, m, d, h: 19, min: 0 }, timezone);
    return new Date(at) > now ? at : null;
  })();
  const eventStart = event.data?.startsAt && new Date(event.data.startsAt) > now ? event.data.startsAt : null;
  const starts = startsAt !== undefined ? startsAt : (eventStart ?? fromDate);
  const dateLabel = date && !fromDate && !existing ? dateParts(date, lang).long : null;
  const label = timeLabel ?? (starts ? null : dateLabel);

  const prefilled: OptionDraft[] = [];
  if (venue.data) {
    prefilled.push({
      key: `venue-${venue.data.id}`,
      title: venue.data.name,
      subtitle: [typeName(venue.data.venueType), venue.data.locality].filter(Boolean).join(' · '),
      icon: 'location',
      input: { title: venue.data.name, venueId: venue.data.id },
    });
  }
  if (event.data) {
    prefilled.push({
      key: `event-${event.data.id}`,
      title: event.data.title,
      subtitle: eventWhen(event.data.startsAt, event.data.timezone, lang),
      icon: 'calendar',
      input: { title: event.data.title.slice(0, 100), eventId: event.data.id },
    });
  }
  const options = editedOptions ?? prefilled;
  const title = titleText ?? (venue.data?.name ?? event.data?.title ?? '').slice(0, 100);

  const dirty = titleText !== (existing?.title ?? null) || description !== (existing?.description ?? '') || editedOptions !== null;
  const { guard, release } = useDiscardGuard(dirty);

  const addOption = (option: OptionDraft) => {
    if (options.some((o) => o.key === option.key)) return;
    if (options.length >= MAX_OPTIONS) {
      haptics.warning();
      showToast({ message: t('social.plan.optionsFull'), icon: 'alert-circle' });
      return;
    }
    setEditedOptions([...options, option]);
    haptics.tick();
  };

  const addIdea = () => {
    const text = idea?.trim() ?? '';
    if (text.length < 2) return;
    addOption({ key: `idea-${text.toLowerCase()}`, title: text, subtitle: t('social.plan.addIdea'), icon: 'bulb', input: { title: text } });
    setIdea(null);
  };

  const pickWhen = (key: (typeof WHEN)[number]) => {
    const value = t(`social.plan.${key}`);
    setTimeLabel(timeLabel === value ? null : value);
    if (timeLabel !== value) setStartsAt(null);
  };

  const validate = () => {
    const e: Record<string, string> = {};
    const length = title.trim().length;
    if (length < 3 || length > 100) e.title = t('social.plan.errName');
    if (starts && new Date(starts) <= new Date()) e.startsAt = t('social.plan.errFuture');
    if (closesAt && (new Date(closesAt) <= new Date() || (starts && closesAt > starts))) e.votingClosesAt = t('social.plan.errCloses');
    return e;
  };

  const body = (): PlanInput => {
    const base: PlanInput = {
      title: title.trim(),
      description: description.trim() || null,
      timeLabel: label,
      startsAt: starts,
      joinPolicy,
      maxMembers,
      votingClosesAt: closesAt,
    };
    return existing ? base : { ...base, cityId: city?.id ?? null, options: options.map((o) => o.input) };
  };

  const submit = useMutation({
    mutationFn: () => {
      const input = body();
      return existing ? api.plans.update(existing.id, input) : api.request<PlanDetail>('POST', '/v1/plans', { body: input, idempotencyKey: keyFor(input) });
    },
    onSuccess: (plan) => {
      release();
      client.setQueryData(keys.plan(plan.id), plan);
      void client.invalidateQueries({ queryKey: keys.myPlans });
      haptics.success();
      if (existing) goBack(paths.plan(plan.id));
      else {
        track('plan_created', { entityType: 'plan', entityId: plan.id });
        if (venueId && date) track('plan_from_going', { entityType: 'plan', entityId: plan.id });
        replaceWith(`${paths.plan(plan.id)}?created=1`);
        // Well after the confetti on the plan screen; the interstitial itself is frequency capped.
        setTimeout(onFlowCompleted, 2500);
      }
    },
    onError: (error) => {
      const fields = fieldErrors(error);
      if (Object.keys(fields).length) {
        setErrors(fields);
        haptics.error();
        const optionError = Object.entries(fields).find(([k]) => k.startsWith('options'));
        showToast({ message: optionError?.[1] ?? t('social.common.fixErrors'), icon: 'alert-circle' });
        return;
      }
      // The server's 409 for this endpoint is the open-plan limit (duplicates are reported as `duplicate`).
      if (!existing && error instanceof ApiError && error.status === 409 && error.code === 'conflict') {
        haptics.warning();
        showToast({ message: t('social.plan.openPlans'), icon: 'alert-circle', actionLabel: t('social.plan.openPlans2'), onAction: () => go(paths.myPlans) });
        return;
      }
      failToast(error, () => submit.mutate(), errorText(error));
    },
  });

  const create = () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      haptics.error();
      showToast({ message: t('social.common.fixErrors'), icon: 'alert-circle' });
      return;
    }
    submit.mutate();
  };

  return (
    <FormScreen
      testID="create-plan"
      title={existing ? t('social.plan.editTitle') : t('social.plan.newTitle')}
      footer={<Button testID="plan-submit" label={existing ? t('social.plan.saveEdit') : t('social.plan.create')} icon={existing ? 'checkmark' : 'people'} loading={submit.isPending} onPress={create} />}>
      <TextField
        testID="plan-title"
        label={t('social.plan.name')}
        placeholder={t('social.plan.namePlaceholder')}
        value={title}
        maxLength={100}
        onChangeText={(v) => {
          setTitleText(v);
          setErrors((e) => ({ ...e, title: '' }));
        }}
        error={errors.title}
      />
      <Field label={t('social.plan.when')} error={errors.startsAt || errors.timeLabel}>
        <View style={styles.chips}>
          {WHEN.map((key) => (
            <Chip key={key} label={t(`social.plan.${key}`)} selected={label === t(`social.plan.${key}`)} onPress={() => pickWhen(key)} />
          ))}
        </View>
        <DateTimeField
          testID="plan-time"
          label={t('social.plan.exact')}
          placeholder={label ?? t('social.plan.exact')}
          value={starts}
          timeZone={timezone}
          clearable
          onChange={(v) => {
            setStartsAt(v);
            if (v) setTimeLabel(null);
            if (v && closesAt && closesAt > v) setClosesAt(null);
          }}
        />
      </Field>
      <TextField
        label={t('social.plan.description')}
        placeholder={t('social.plan.descriptionPlaceholder')}
        value={description}
        maxLength={1000}
        multiline
        inputStyle={styles.multiline}
        onChangeText={setDescription}
        error={errors.description}
      />

      {!existing ? (
        <Field label={t('social.plan.options')} hint={t('social.plan.optionsHint')} error={errors.options}>
          <Animated.View layout={LinearTransition.springify().damping(20)} style={styles.options}>
            {options.map((o) => (
              <Animated.View key={o.key} entering={FadeInDown.springify().damping(18)} exiting={FadeOut.duration(150)} style={[styles.option, { backgroundColor: colors.surfaceRaised }]}>
                <View style={[styles.optionIcon, { backgroundColor: colors.violetSoft }]}>
                  <Icon name={o.icon} size={18} />
                </View>
                <View style={styles.flex}>
                  <Text variant="bodyStrong" numberOfLines={2}>
                    {o.title}
                  </Text>
                  {o.subtitle ? (
                    <Text variant="caption" tone="secondary" numberOfLines={1}>
                      {o.subtitle}
                    </Text>
                  ) : null}
                </View>
                <IconButton icon="close" label={`${t('social.plan.removeOption')}: ${o.title}`} onPress={() => setEditedOptions(options.filter((x) => x.key !== o.key))} />
              </Animated.View>
            ))}
          </Animated.View>
          {options.length < MAX_OPTIONS ? (
            <View style={styles.adders}>
              <Chip testID="plan-add-place" label={t('social.plan.addPlace')} icon="location" onPress={() => setVenuePicker(true)} />
              <Chip testID="plan-add-event" label={t('social.plan.addEvent')} icon="calendar" onPress={() => setEventPicker(true)} />
              <Chip testID="plan-add-idea" label={t('social.plan.addIdea')} icon="bulb" selected={idea !== null} onPress={() => setIdea(idea === null ? '' : null)} />
            </View>
          ) : null}
          {idea !== null ? (
            <View style={styles.idea}>
              <TextField
                style={styles.flex}
                label={t('social.plan.ideaTitle')}
                placeholder={t('social.plan.ideaPlaceholder')}
                value={idea}
                maxLength={100}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={addIdea}
                onChangeText={setIdea}
              />
              <Button label={t('social.plan.ideaAdd')} size="md" variant="secondary" disabled={idea.trim().length < 2} onPress={addIdea} />
            </View>
          ) : null}
        </Field>
      ) : null}

      <Field label={t('social.plan.whoCanJoin')} error={errors.joinPolicy}>
        <ChoiceCards
          value={joinPolicy}
          onChange={setJoinPolicy}
          options={[
            { value: 'link', icon: 'link', title: t('social.plan.linkPolicy'), body: t('social.plan.linkPolicyBody') },
            { value: 'invited_only', icon: 'lock-closed', title: t('social.plan.invitedPolicy'), body: t('social.plan.invitedPolicyBody') },
          ]}
        />
      </Field>
      <Field label={t('social.plan.maxMembers')} error={errors.maxMembers}>
        <Stepper value={maxMembers} min={Math.max(2, existing?.memberCount ?? 2)} max={100} onChange={setMaxMembers} decreaseLabel={t('social.plan.fewer')} increaseLabel={t('social.plan.more')} />
      </Field>
      <Field label={t('social.plan.closes')} error={errors.votingClosesAt}>
        <DateTimeField label={t('social.plan.closes')} value={closesAt} timeZone={timezone} clearable onChange={setClosesAt} />
      </Field>

      <VenuePicker
        visible={venuePicker}
        cityId={city?.id}
        onClose={() => setVenuePicker(false)}
        onPick={(v) =>
          addOption({ key: `venue-${v.id}`, title: v.name, subtitle: [typeName(v.venueType), v.locality].filter(Boolean).join(' · '), icon: 'location', input: { title: v.name.slice(0, 100), venueId: v.id } })
        }
      />
      <EventPicker
        visible={eventPicker}
        cityId={city?.id}
        onClose={() => setEventPicker(false)}
        onPick={(e) => {
          addOption({ key: `event-${e.id}`, title: e.title, subtitle: eventWhen(e.startsAt, e.timezone, lang), icon: 'calendar', input: { title: e.title.slice(0, 100), eventId: e.id } });
          if (!starts && !label && e.startsAt && new Date(e.startsAt) > now) setStartsAt(e.startsAt);
        }}
      />
      {guard}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginBottom: space[2] },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  options: { gap: space[2] },
  option: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[2], paddingLeft: space[3] },
  optionIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  adders: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] },
  idea: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2], marginTop: space[3] },
});
