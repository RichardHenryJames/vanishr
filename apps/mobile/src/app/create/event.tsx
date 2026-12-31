import { useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { ApiError, ownImage, radius, space, type City, type EventDetail, type EventInput, type LatLng, type MetaResponse, type OrganizerDetail } from '@irl/shared';
import { api } from '@/api/client';
import { useMeta } from '@/api/meta';
import { useSession } from '@/auth/session';
import { track } from '@/analytics/track';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { prefs } from '@/state/prefs';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { eventShareFacts, shareLink } from '@/util/share';
import { deviceTimeZone } from '@/util/dates';
import { onFlowCompleted } from '@/ads/ads';
import { cityName } from '@/state/cities';
import { keys } from '@/features/social/kit/keys';
import { fieldErrors, failToast } from '@/features/social/kit/errors';
import { goBack, paths, replaceWith } from '@/features/social/kit/nav';
import { useSubmissionKey } from '@/features/social/kit/data';
import { categoryIcon } from '@/features/social/kit/categories';
import { ChoiceCards, Field, FormScreen, PickerRow, ProgressSteps } from '@/features/social/kit/form';
import { DateTimeField } from '@/features/social/kit/DateTimeField';
import { ImageField, useImageUpload } from '@/features/social/kit/ImageField';
import { MapPinPicker } from '@/features/social/kit/MapPinPicker';
import { VenuePicker } from '@/features/social/kit/pickers';
import { LoadError, DetailSkeleton, SignedOut } from '@/features/social/kit/states';
import { SuccessPanel } from '@/features/social/kit/SuccessPanel';
import { useConfetti } from '@/features/social/kit/Confetti';
import { useDiscardGuard } from '@/features/social/kit/actions';
import { EventPreview, priceText } from '@/features/social/create/EventPreview';
import { Gallery, useGallery } from '@/features/social/create/Gallery';

interface Venue {
  id: string;
  name: string;
  location: LatLng;
}

interface Form {
  title: string;
  description: string;
  categoryId: string | null;
  extraIds: string[];
  cityId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  venue: Venue | null;
  pin: LatLng | null;
  locationName: string;
  address: string;
  isFree: boolean;
  priceMin: string;
  priceMax: string;
  bookingUrl: string;
  visibility: 'public' | 'unlisted';
  organizerId: string | null;
}

type Errors = Partial<Record<string, string>>;

const STEPS = ['stepBasics', 'stepWhen', 'stepTickets', 'stepPreview'] as const;
const STEP_OF_FIELD: Record<string, number> = {
  title: 0, description: 0, categoryId: 0, extraCategoryIds: 0, coverImageId: 0, imageIds: 0,
  cityId: 1, startsAt: 1, endsAt: 1, timezone: 1, venueId: 1, location: 1, locationName: 1, address: 1,
  priceMin: 2, priceMax: 2, isFree: 2, currency: 2, bookingUrl: 2, visibility: 2, organizerId: 2,
};

const num = (v: string): number | null => {
  const cleaned = v.replace(/[,\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

export default function CreateEvent() {
  const params = useLocalSearchParams<{ editId?: string; organizerId?: string }>();
  const signedIn = useSession().status === 'signedIn';
  const { t } = useT();
  const meta = useMeta();
  const [round, setRound] = useState(0);
  const existing = useQuery({ queryKey: ['event', 'edit', params.editId], queryFn: () => api.events.get(params.editId!), enabled: signedIn && Boolean(params.editId), staleTime: 0 });
  const title = params.editId ? t('social.event.editTitle') : t('social.event.newTitle');

  if (!signedIn) {
    return (
      <Screen title={title} back>
        <SignedOut />
      </Screen>
    );
  }
  if (meta.isError || existing.isError) {
    return (
      <Screen title={title} back>
        <LoadError error={meta.error ?? existing.error} onRetry={() => void (meta.isError ? meta.refetch() : existing.refetch())} />
      </Screen>
    );
  }
  if (!meta.data || (params.editId && !existing.data)) {
    return (
      <Screen title={title} back>
        <DetailSkeleton />
      </Screen>
    );
  }
  if (existing.data && !existing.data.canEdit) {
    return (
      <Screen title={title} back>
        <LoadError error={new ApiError(403, 'forbidden', t('social.event.notEditable'))} onRetry={() => goBack()} />
      </Screen>
    );
  }
  return <EventFlow key={`${params.editId ?? 'new'}-${round}`} meta={meta.data} existing={existing.data ?? null} organizerId={params.organizerId ?? null} onAgain={() => setRound((r) => r + 1)} />;
}

function initialForm(meta: MetaResponse, existing: EventDetail | null, organizerId: string | null, citySlug: string | null): Form {
  const city = existing
    ? meta.cities.find((c) => c.slug === existing.citySlug)
    : (meta.cities.find((c) => c.slug === citySlug && c.status === 'live') ?? meta.cities.find((c) => c.status === 'live'));
  if (!existing) {
    return {
      title: '', description: '', categoryId: null, extraIds: [], cityId: city?.id ?? null, startsAt: null, endsAt: null, venue: null, pin: null,
      locationName: '', address: '', isFree: true, priceMin: '', priceMax: '', bookingUrl: '', visibility: 'public', organizerId,
    };
  }
  const v = existing.venueDetail;
  return {
    title: existing.title,
    description: existing.description ?? '',
    categoryId: existing.category.id,
    extraIds: existing.categories.map((c) => c.id).filter((id) => id !== existing.category.id),
    cityId: city?.id ?? null,
    startsAt: existing.startsAt,
    endsAt: existing.endsAt,
    venue: v ? { id: v.id, name: v.name, location: v.location } : null,
    pin: v ? null : existing.location,
    locationName: v ? '' : (existing.locationName ?? ''),
    address: existing.address ?? '',
    isFree: existing.price.isFree,
    priceMin: existing.price.min !== null ? String(existing.price.min) : '',
    priceMax: existing.price.max !== null && existing.price.max !== existing.price.min ? String(existing.price.max) : '',
    bookingUrl: existing.bookingUrl ?? '',
    visibility: existing.visibility,
    organizerId: existing.organizer?.id ?? null,
  };
}

function EventFlow({ meta, existing, organizerId, onAgain }: { meta: MetaResponse; existing: EventDetail | null; organizerId: string | null; onAgain: () => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const client = useQueryClient();
  const user = useSession().user;
  const citySlug = prefs.use((s) => s.citySlug) ?? user?.citySlug ?? null;
  const [initial] = useState(() => initialForm(meta, existing, organizerId, citySlug));
  const [form, setForm] = useState<Form>(initial);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [venuePicker, setVenuePicker] = useState(false);
  const [mapPicker, setMapPicker] = useState(false);
  const [result, setResult] = useState<EventDetail | null>(null);
  const scroll = useRef<KeyboardAwareScrollViewRef>(null);
  const keyFor = useSubmissionKey();
  const { celebrate, confetti } = useConfetti();
  const cover = useImageUpload(ownImage(existing?.cover), { aspect: [16, 9] });
  const gallery = useGallery(existing?.images.filter((i) => i.id !== existing.cover?.id && !i.representative) ?? []);
  const [initialGallery] = useState(() => gallery.items.map((i) => i.key).join());
  const organisers = useQuery({ queryKey: keys.myOrganizers, queryFn: () => api.me.organizers() });

  const cities = meta.cities.filter((c) => c.status === 'live' || c.id === form.cityId);
  const city: City | null = meta.cities.find((c) => c.id === form.cityId) ?? null;
  const timezone = existing?.timezone ?? city?.timezone ?? deviceTimeZone();
  const currency = existing?.price.currency ?? city?.currency;
  const category = meta.categories.find((c) => c.id === form.categoryId) ?? null;
  const organiser: OrganizerDetail | null = organisers.data?.find((o) => o.id === form.organizerId) ?? null;
  const trusted = Boolean(organiser?.verified) || user?.role === 'admin' || user?.role === 'moderator';
  const min = form.isFree ? null : num(form.priceMin);
  const max = form.isFree ? null : num(form.priceMax);
  const dirty = !result && (JSON.stringify(form) !== JSON.stringify(initial) || Boolean(cover.preview) || gallery.items.map((i) => i.key).join() !== initialGallery);
  const { guard, release } = useDiscardGuard(dirty);

  const update = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      for (const key of Object.keys(patch)) delete next[key === 'venue' || key === 'pin' ? 'location' : key === 'extraIds' ? 'extraCategoryIds' : key];
      return next;
    });
  };

  const goStep = (next: number) => {
    setStep(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  useEffect(() => {
    if (step === 0 || result) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep((s) => Math.max(0, s - 1));
      return true;
    });
    return () => sub.remove();
  }, [step, result]);

  const validate = (at: number): Errors => {
    const e: Errors = {};
    if (at === 0) {
      const length = form.title.trim().length;
      if (length < 3 || length > 140) e.title = t('social.event.errName');
      if (!form.categoryId) e.categoryId = t('social.event.errCategory');
    }
    if (at === 1) {
      const unchanged = existing !== null && form.startsAt === existing.startsAt;
      if (!form.startsAt || (!unchanged && new Date(form.startsAt) <= new Date())) e.startsAt = t('social.event.errStart');
      if (form.endsAt && form.startsAt && form.endsAt < form.startsAt) e.endsAt = t('social.event.errEnd');
      if (!form.venue && !form.pin) e.location = t('social.event.errPlace');
    }
    if (at === 2 && !form.isFree) {
      if (Number.isNaN(min)) e.priceMin = t('social.event.errPrice');
      if (Number.isNaN(max)) e.priceMax = t('social.event.errPrice');
      else if (min !== null && max !== null && max < min) e.priceMax = t('social.event.errPriceOrder');
    }
    if (at === 2 && form.bookingUrl.trim() && !/^https:\/\/\S+\.\S+/.test(form.bookingUrl.trim())) e.bookingUrl = t('social.common.invalidUrl');
    return e;
  };

  const payload = (): EventInput => ({
    title: form.title.trim(),
    description: form.description.trim() || null,
    categoryId: form.categoryId!,
    extraCategoryIds: form.extraIds,
    venueId: form.venue?.id ?? null,
    organizerId: form.organizerId,
    cityId: form.cityId!,
    location: form.venue ? null : form.pin,
    locationName: form.venue ? null : form.locationName.trim() || null,
    address: form.address.trim() || null,
    startsAt: form.startsAt!,
    endsAt: form.endsAt,
    timezone,
    priceMin: form.isFree ? null : min,
    priceMax: form.isFree ? null : max,
    currency,
    isFree: form.isFree,
    bookingUrl: form.bookingUrl.trim() || null,
    coverImageId: cover.image?.id ?? null,
    imageIds: gallery.ids,
    visibility: form.visibility,
  });

  const submit = useMutation({
    mutationFn: async () => {
      const body = payload();
      if (existing) {
        const patch: Partial<EventInput> = { ...body };
        delete patch.cityId;
        return api.events.update(existing.id, patch);
      }
      return api.events.create(body, keyFor(body));
    },
    onSuccess: (event) => {
      release();
      void client.invalidateQueries({ queryKey: keys.myOrganizers });
      if (form.organizerId) {
        void client.invalidateQueries({ queryKey: keys.organizer(form.organizerId) });
        void client.invalidateQueries({ queryKey: keys.organizerEvents(form.organizerId) });
      }
      if (existing) {
        void client.invalidateQueries({ queryKey: ['event'] });
        haptics.success();
        showToast({ message: t('social.event.updated'), icon: 'checkmark-circle' });
      } else {
        track('organizer_event_created', { entityType: 'event', entityId: event.id });
        celebrate();
      }
      setResult(event);
    },
    onError: (error) => {
      const fields = fieldErrors(error);
      const keysWithErrors = Object.keys(fields);
      if (keysWithErrors.length) {
        const mapped: Errors = {};
        for (const k of keysWithErrors) mapped[k === 'venueId' ? 'location' : k] = fields[k];
        setErrors(mapped);
        goStep(Math.min(...keysWithErrors.map((k) => STEP_OF_FIELD[k] ?? 3)));
        haptics.error();
        showToast({ message: t('social.common.fixErrors'), icon: 'alert-circle' });
        return;
      }
      if (error instanceof ApiError && error.code === 'duplicate') {
        haptics.warning();
        showToast({ message: t('social.event.duplicate'), icon: 'alert-circle' });
        return;
      }
      failToast(error, () => submit.mutate());
    },
  });

  const next = () => {
    const found = validate(step);
    setErrors(found);
    if (Object.keys(found).length) {
      haptics.error();
      return;
    }
    haptics.tick();
    goStep(step + 1);
  };

  const publish = () => {
    for (const at of [0, 1, 2]) {
      const found = validate(at);
      if (Object.keys(found).length) {
        setErrors(found);
        goStep(at);
        haptics.error();
        return;
      }
    }
    if (cover.busy || gallery.busy) {
      showToast({ message: t('social.common.uploading'), icon: 'cloud-upload-outline' });
      return;
    }
    submit.mutate();
  };

  const screenTitle = existing ? t('social.event.editTitle') : t('social.event.newTitle');

  if (result) {
    const inReview = result.status === 'pending_review';
    const path = `/${result.citySlug}/events/${result.slug}`;
    return (
      <Screen title={screenTitle} back>
        {confetti}
        <SuccessPanel
          testID="event-done"
          icon={inReview ? 'hourglass-outline' : undefined}
          title={inReview ? t('social.event.reviewTitle') : result.visibility === 'unlisted' ? t('social.event.unlistedTitle') : existing ? t('social.event.updated') : t('social.event.liveTitle')}
          body={inReview ? t('social.event.reviewBody') : result.visibility === 'unlisted' ? t('social.event.unlistedBodyDone') : t('social.event.liveBody')}>
          <Button
            testID="event-view"
            label={t('social.event.viewEvent')}
            onPress={() => {
              replaceWith(paths.event(result.citySlug, result.slug));
              // The interstitial (frequency capped) only comes once the celebration is over and the next screen is up.
              if (!existing) setTimeout(onFlowCompleted, 600);
            }}
          />
          {!inReview ? (
            <Button
              label={t('social.event.shareEvent')}
              variant="secondary"
              icon="share-outline"
              onPress={() => void shareLink(t('share.event', { title: result.title }), path, eventShareFacts(result, lang, city ? cityName(city, lang) : undefined))}
            />
          ) : null}
          {!existing ? (
            <Button label={t('social.event.createAnother')} variant="ghost" onPress={onAgain} />
          ) : (
            <Button label={t('common.done')} variant="ghost" onPress={() => goBack()} />
          )}
        </SuccessPanel>
      </Screen>
    );
  }

  const last = step === STEPS.length - 1;
  const place = form.venue?.name ?? (form.locationName.trim() || (form.pin ? t('social.event.pinSet') : ''));

  return (
    <FormScreen
      testID="create-event"
      title={screenTitle}
      scrollRef={scroll}
      header={
        <View>
          <ProgressSteps step={step} total={STEPS.length} label={t('social.event.stepOf', { current: step + 1, total: STEPS.length })} />
          <Text variant="subsection" style={styles.stepTitle} accessibilityRole="header">
            {t(`social.event.${STEPS[step]!}`)}
          </Text>
        </View>
      }
      footer={
        <View style={styles.footer}>
          {step > 0 ? <Button testID="event-back" label={t('common.back')} variant="secondary" onPress={() => goStep(step - 1)} style={styles.backButton} /> : null}
          <Button
            testID={last ? 'event-publish' : 'event-next'}
            label={!last ? t('social.event.next') : existing ? t('social.event.saveEdit') : trusted || form.visibility === 'unlisted' ? t('social.event.publish') : t('social.event.submitReview')}
            onPress={last ? publish : next}
            loading={submit.isPending}
            style={styles.flex}
          />
        </View>
      }>
      <Animated.View key={step} entering={FadeInRight.duration(220)} style={styles.step}>
        {step === 0 ? (
          <>
            <Field error={errors.coverImageId}>
              <ImageField upload={cover} hint={t('social.event.coverHint')} testID="event-cover" />
            </Field>
            <TextField
              testID="event-title"
              label={t('social.event.name')}
              placeholder={t('social.event.namePlaceholder')}
              value={form.title}
              maxLength={140}
              onChangeText={(v) => update({ title: v })}
              error={errors.title}
            />
            <Field label={t('social.event.category')} error={errors.categoryId ?? errors.extraCategoryIds}>
              <View style={styles.chips}>
                {meta.categories.map((c) => {
                  const primary = form.categoryId === c.id;
                  const extra = form.extraIds.includes(c.id);
                  return (
                    <Chip
                      key={c.id}
                      testID={`category-${c.id}`}
                      label={c.names[lang]}
                      icon={primary ? categoryIcon(c.icon) : extra ? 'add-circle' : categoryIcon(c.icon)}
                      selected={primary || extra}
                      onPress={() => {
                        if (primary) update({ categoryId: form.extraIds[0] ?? null, extraIds: form.extraIds.slice(1) });
                        else if (extra) update({ extraIds: form.extraIds.filter((x) => x !== c.id) });
                        else if (!form.categoryId) update({ categoryId: c.id });
                        else if (form.extraIds.length < 3) update({ extraIds: [...form.extraIds, c.id] });
                        else haptics.warning();
                      }}
                    />
                  );
                })}
              </View>
            </Field>
            <TextField
              testID="event-description"
              label={t('social.event.description')}
              placeholder={t('social.event.descriptionPlaceholder')}
              value={form.description}
              maxLength={8000}
              multiline
              inputStyle={styles.multiline}
              onChangeText={(v) => update({ description: v })}
              error={errors.description}
            />
            <Field label={t('social.common.addPhoto')} hint={t('social.common.optional')} error={errors.imageIds}>
              <Gallery gallery={gallery} />
            </Field>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Field label={t('social.event.city')} error={errors.cityId}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cityRow}>
                {(existing ? cities.filter((c) => c.id === form.cityId) : cities).map((c) => (
                  <Chip key={c.id} label={cityName(c, lang)} selected={c.id === form.cityId} onPress={() => update({ cityId: c.id, venue: null, pin: null })} />
                ))}
              </ScrollView>
            </Field>
            <Field label={t('social.event.starts')} error={errors.startsAt}>
              <DateTimeField testID="event-starts" label={t('social.event.starts')} value={form.startsAt} timeZone={timezone} onChange={(v) => update({ startsAt: v, endsAt: form.endsAt && v && form.endsAt < v ? null : form.endsAt })} />
            </Field>
            <Field label={t('social.event.ends')} error={errors.endsAt}>
              <DateTimeField label={t('social.event.ends')} value={form.endsAt} timeZone={timezone} after={form.startsAt} clearable onChange={(v) => update({ endsAt: v })} />
            </Field>
            <Field label={t('social.event.venue')} hint={t('social.event.venueHint')} error={errors.location ?? errors.venueId}>
              <View style={styles.stack}>
                <PickerRow
                  testID="event-venue"
                  icon="business-outline"
                  label={t('social.event.venue')}
                  value={form.venue?.name ?? null}
                  placeholder={t('social.event.pickVenue')}
                  onPress={() => setVenuePicker(true)}
                  onClear={() => update({ venue: null })}
                  clearLabel={t('common.remove')}
                />
                {!form.venue ? (
                  <PickerRow
                    testID="event-pin"
                    icon="location-outline"
                    label={t('social.event.dropPin')}
                    value={form.pin ? `${t('social.event.pinSet')} · ${t('social.event.changePin')}` : null}
                    placeholder={t('social.event.dropPin')}
                    onPress={() => setMapPicker(true)}
                    onClear={() => update({ pin: null })}
                    clearLabel={t('common.remove')}
                  />
                ) : null}
              </View>
            </Field>
            {!form.venue && form.pin ? (
              <TextField label={t('social.event.locationName')} placeholder={t('social.event.locationNamePlaceholder')} value={form.locationName} maxLength={120} onChangeText={(v) => update({ locationName: v })} error={errors.locationName} />
            ) : null}
            <TextField label={t('social.event.address')} value={form.address} maxLength={300} onChangeText={(v) => update({ address: v })} error={errors.address} />
          </>
        ) : null}

        {step === 2 ? (
          <>
            <View style={[styles.switchRow, { backgroundColor: colors.surfaceRaised }]}>
              <Text variant="bodyStrong" style={styles.flex}>
                {t('social.event.free')}
              </Text>
              <Switch testID="event-free" label={t('social.event.free')} value={form.isFree} onValueChange={(v) => update({ isFree: v })} />
            </View>
            {!form.isFree ? (
              <View style={styles.prices}>
                <TextField style={styles.flex} label={currency ? t('social.event.priceMin', { currency }) : t('discovery.filters.price')} value={form.priceMin} keyboardType="decimal-pad" maxLength={9} onChangeText={(v) => update({ priceMin: v })} error={errors.priceMin} />
                <TextField style={styles.flex} label={t('social.event.priceMax')} value={form.priceMax} keyboardType="decimal-pad" maxLength={9} onChangeText={(v) => update({ priceMax: v })} error={errors.priceMax} />
              </View>
            ) : null}
            <TextField
              label={t('social.event.booking')}
              placeholder="https://"
              value={form.bookingUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              onChangeText={(v) => update({ bookingUrl: v })}
              error={errors.bookingUrl}
            />
            <Field label={t('social.event.visibility')} error={errors.visibility}>
              <ChoiceCards
                value={form.visibility}
                onChange={(v) => update({ visibility: v })}
                options={[
                  { value: 'public', icon: 'globe-outline', title: t('social.event.public'), body: trusted ? t('social.event.publicInstant') : t('social.event.publicReview') },
                  { value: 'unlisted', icon: 'link', title: t('social.event.unlisted'), body: t('social.event.unlistedBody') },
                ]}
              />
            </Field>
            {organisers.data && organisers.data.length > 0 ? (
              <Field label={t('social.event.postingAs')} error={errors.organizerId}>
                <View style={styles.chips}>
                  <Chip label={t('social.event.asMyself')} icon="person" selected={!form.organizerId} onPress={() => update({ organizerId: null })} />
                  {organisers.data.map((o) => (
                    <Chip key={o.id} label={o.name} icon={o.verified ? 'checkmark-circle' : 'business'} selected={form.organizerId === o.id} onPress={() => update({ organizerId: o.id })} />
                  ))}
                </View>
              </Field>
            ) : null}
          </>
        ) : null}

        {last ? (
          <>
            <Text variant="secondary" tone="secondary">
              {t('social.event.previewHint')}
              {!trusted && form.visibility === 'public' && !existing ? ` ${t('social.event.reviewNote')}` : ''}
            </Text>
            <EventPreview
              data={{
                title: form.title.trim(),
                cover: cover.image,
                localCover: cover.preview,
                category,
                startsAt: form.startsAt,
                timezone,
                place,
                price: priceText(form.isFree, Number.isNaN(min) ? null : min, Number.isNaN(max) ? null : max, currency, lang, t('common.free')),
                free: form.isFree,
                visibility: form.visibility === 'public' ? t('social.event.public') : t('social.event.unlisted'),
              }}
            />
          </>
        ) : null}
      </Animated.View>

      <VenuePicker visible={venuePicker} onClose={() => setVenuePicker(false)} cityId={form.cityId} onPick={(v) => update({ venue: { id: v.id, name: v.name, location: v.location }, pin: null })} />
      <MapPinPicker visible={mapPicker} onClose={() => setMapPicker(false)} initial={form.pin} center={city?.center ?? { lat: 12.9716, lng: 77.5946 }} onPick={(p) => update({ pin: p })} />
      {guard}
      {confetti}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stepTitle: { paddingHorizontal: space[4], paddingBottom: space[2] },
  step: { gap: space[5] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  cityRow: { gap: space[2], paddingRight: space[4] },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  stack: { gap: space[2] },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, paddingHorizontal: space[4], minHeight: 60 },
  prices: { flexDirection: 'row', gap: space[3] },
  footer: { flexDirection: 'row', gap: space[2] },
  backButton: { minWidth: 96 },
});
