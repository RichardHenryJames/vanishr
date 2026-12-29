'use client';

import { eventPath, type City, type EventDetail, type EventInput, type ImageRef } from '@irl/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Eye, Globe, Link2, MapPin, PartyPopper, Share2, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useState, type FormEvent } from 'react';
import { useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { haptic } from '@/components/motion/haptics';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Sheet } from '@/components/motion/Sheet';
import { Badge } from '@/components/ui/Badge';
import { Button, IconButton, LinkButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ErrorState } from '@/components/ui/EmptyState';
import { Field, Select, TextInput } from '@/components/ui/Form';
import { ApiIcon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { Segmented } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { useDraft, useIsClient } from '../lib/drafts';
import { errorStatus, fieldErrors, useApiErrorText } from '../lib/errors';
import { isoToZoned, zonedToIso } from '../lib/time';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ChoiceCards, ErrorSummary, FormSection } from '../ui/Form';
import { ImageUploader } from '../ui/ImageUploader';
import { BackLink, RowsSkeleton } from '../ui/Layout';
import { useShare } from '../ui/share';
import { TextArea } from '../ui/TextArea';
import { insideCity } from './geo';
import { emptyLocation, LocationPicker, type LocationValue } from './LocationPicker';

const MAX_IMAGES = 10;

export interface EventValues {
  cityId: string;
  organizerId: string;
  title: string;
  description: string;
  categoryId: string;
  extraCategoryIds: string[];
  date: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: LocationValue;
  price: 'free' | 'paid';
  priceMin: string;
  priceMax: string;
  bookingUrl: string;
  cover: ImageRef | null;
  images: ImageRef[];
  visibility: 'public' | 'unlisted';
}

const amount = (text: string): number | null => (text.trim() === '' ? null : Number(text));

/** The exact body the API takes for these values. */
export function toEventInput(v: EventValues, city: Pick<City, 'id' | 'timezone' | 'currency'>): EventInput {
  const startsAt = zonedToIso(v.date, v.startTime, city.timezone) ?? '';
  const hasEnd = v.endDate !== '' || v.endTime !== '';
  const endsAt = hasEnd ? zonedToIso(v.endDate || v.date, v.endTime || v.startTime, city.timezone) : null;
  const place = v.location.mode === 'place';
  const free = v.price === 'free';
  return {
    cityId: v.cityId || city.id,
    organizerId: v.organizerId || null,
    title: v.title.trim(),
    description: v.description.trim() || null,
    categoryId: v.categoryId,
    extraCategoryIds: v.extraCategoryIds.filter((id) => id !== v.categoryId),
    startsAt,
    endsAt,
    timezone: city.timezone,
    venueId: place ? (v.location.venue?.id ?? null) : null,
    location: place ? null : v.location.point,
    locationName: place ? null : v.location.locationName.trim() || null,
    address: place ? null : v.location.address.trim() || null,
    isFree: free,
    priceMin: free ? null : amount(v.priceMin),
    priceMax: free ? null : amount(v.priceMax),
    currency: city.currency,
    bookingUrl: v.bookingUrl.trim() || null,
    coverImageId: v.cover?.id ?? null,
    imageIds: v.images.map((i) => i.id),
    visibility: v.visibility,
  };
}

/** Fields that differ, for `PATCH /v1/events/{id}` (the city can't change). */
export function eventChanges(before: EventInput, after: EventInput): Partial<EventInput> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof EventInput)[]) {
    if (key === 'cityId') continue;
    if (JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)) out[key] = after[key];
  }
  return out as Partial<EventInput>;
}

export function fromEvent(event: EventDetail, cityId: string): EventValues {
  const start = isoToZoned(event.startsAt, event.timezone);
  const end = isoToZoned(event.endsAt, event.timezone);
  return {
    cityId,
    organizerId: event.organizer?.id ?? '',
    title: event.title,
    description: event.description ?? '',
    categoryId: event.category.id,
    extraCategoryIds: event.categories.map((c) => c.id).filter((id) => id !== event.category.id),
    date: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    location: {
      mode: event.venueDetail ? 'place' : 'pin',
      venue: event.venueDetail,
      point: event.venueDetail ? null : event.location,
      locationName: event.venueDetail ? '' : (event.locationName ?? ''),
      address: event.venueDetail ? '' : (event.address ?? ''),
    },
    price: event.price.isFree ? 'free' : 'paid',
    priceMin: event.price.min === null ? '' : String(event.price.min),
    priceMax: event.price.max === null || event.price.max === event.price.min ? '' : String(event.price.max),
    bookingUrl: event.bookingUrl ?? '',
    cover: event.cover,
    images: event.images.filter((i) => i.id !== event.cover?.id),
    visibility: event.visibility,
  };
}

function useValidate(city: City, unchangedStart: string | null, locationOptional: boolean) {
  const { t } = useI18n();
  return (v: EventValues): Record<string, string> => {
    const e: Record<string, string> = {};
    const title = v.title.trim().length;
    if (title < 3 || title > 140) e.title = t('social.event.errorTitle');
    if (v.description.trim().length > 8000) e.description = t('social.event.errorDescription');
    if (!v.categoryId) e.categoryId = t('social.event.errorCategory');
    const startsAt = zonedToIso(v.date, v.startTime, city.timezone);
    if (!v.date) e.startsAt = t('social.event.errorDate');
    else if (!startsAt) e.startsAt = t('social.event.errorStart');
    else if (startsAt !== unchangedStart && Date.parse(startsAt) <= Date.now()) e.startsAt = t('social.event.errorPast');
    if ((v.endDate || v.endTime) && startsAt) {
      const endsAt = zonedToIso(v.endDate || v.date, v.endTime || v.startTime, city.timezone);
      if (!endsAt || endsAt < startsAt) e.endsAt = t('social.event.errorEnd');
    }
    const loc = v.location;
    if (loc.mode === 'place') {
      if (!loc.venue && !locationOptional) e.venueId = t('social.event.errorLocation');
    } else {
      if (!loc.point) {
        if (!locationOptional) e.location = t('social.event.errorLocation');
      } else if (!insideCity(loc.point, city)) e.location = t('social.location.tooFar', { city: city.name });
      if (loc.locationName.trim().length > 120) e.locationName = t('social.event.errorName');
      if (loc.address.trim().length > 300) e.address = t('social.event.errorAddress');
    }
    if (v.price === 'paid') {
      const min = amount(v.priceMin);
      const max = amount(v.priceMax);
      const bad = (n: number | null) => n !== null && (!Number.isFinite(n) || n < 0 || n > 10_000_000);
      if (min === null || bad(min)) e.priceMin = t('social.event.errorPrice');
      if (bad(max)) e.priceMax = t('social.event.errorPrice');
      else if (min !== null && max !== null && max < min) e.priceMax = t('social.event.errorPriceOrder');
    }
    if (v.bookingUrl.trim() && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(v.bookingUrl.trim())) e.bookingUrl = t('social.event.errorUrl');
    return e;
  };
}

function EventPreview({ values, city }: { values: EventValues; city: City }) {
  const { t, locale } = useI18n();
  const { category } = useMeta();
  const localName = useLocalName();
  const cat = category(values.categoryId);
  const startsAt = zonedToIso(values.date, values.startTime, city.timezone);
  const when = startsAt
    ? new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: city.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(startsAt))
    : t('time.dateTba');
  const money = (n: number) => new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { style: 'currency', currency: city.currency, maximumFractionDigits: 0 }).format(n);
  const min = amount(values.priceMin);
  const max = amount(values.priceMax);
  const price = values.price === 'free' ? t('badge.free') : min === null ? '' : max !== null && max > min ? `${money(min)} – ${money(max)}` : money(min);
  const place = values.location.mode === 'place' ? values.location.venue?.name : values.location.locationName || values.location.address;
  return (
    <article aria-label={t('social.event.previewTitle')} className="overflow-hidden rounded-card bg-raised shadow-raised">
      <Img image={values.cover} sizes="360px" ratio={4 / 3} fallback={<PlaceArt seed={values.title || 'preview'} icon={cat?.icon} color={cat?.color} className="absolute inset-0" />}>
        {cat ? (
          <div className="absolute start-3 top-3">
            <Badge tone="inverse" icon={<ApiIcon name={cat.icon} size={12} />}>
              {localName(cat.names)}
            </Badge>
          </div>
        ) : null}
      </Img>
      <div className="flex flex-col gap-1 p-4">
        <p className="text-meta font-bold text-fg-2">{when}</p>
        <p className="line-clamp-2 text-event-title">{values.title.trim() || t('social.event.previewPlaceholder')}</p>
        {place ? (
          <p className="flex items-center gap-1 text-secondary text-fg-2">
            <MapPin size={14} aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        ) : null}
        {price ? <p className="pt-2 text-secondary font-extrabold">{price}</p> : null}
      </div>
    </article>
  );
}

function Done({ event, onAnother }: { event: EventDetail; onAnother: () => void }) {
  const { t } = useI18n();
  const { share, copy } = useShare();
  const review = event.status === 'pending_review';
  const unlisted = event.visibility === 'unlisted';
  const path = eventPath(event.citySlug, event.slug);
  const Icon = review ? Clock : unlisted ? Link2 : PartyPopper;
  return (
    <div role="status" className="reveal mx-auto flex max-w-md flex-col items-center gap-4 rounded-xl bg-raised p-8 text-center shadow-card">
      <span className="pop flex h-20 w-20 items-center justify-center rounded-full bg-accent text-on-accent">
        <Icon size={36} aria-hidden="true" />
      </span>
      <h1 className="text-headline">{review ? t('social.event.reviewTitle') : unlisted ? t('social.event.unlistedTitle') : t('social.event.liveTitle')}</h1>
      <p className="text-body text-fg-2">{review ? t('social.event.reviewBody', { title: event.title }) : unlisted ? t('social.event.unlistedBody') : t('social.event.liveBody')}</p>
      <div className="flex w-full flex-col gap-2">
        <LinkButton href={path} size="lg" leading={<Eye size={18} aria-hidden="true" />}>
          {t('social.event.view')}
        </LinkButton>
        {!review ? (
          <Button variant="secondary" size="lg" onClick={() => void share({ title: event.title, url: event.shareUrl || path })} leading={<Share2 size={18} aria-hidden="true" />}>
            {t('common.share')}
          </Button>
        ) : null}
        {unlisted ? (
          <Button variant="ghost" onClick={() => void copy(event.shareUrl || new URL(path, location.origin).toString())} leading={<Link2 size={18} aria-hidden="true" />}>
            {t('social.common.copyLink')}
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onAnother}>
          {t('social.event.another')}
        </Button>
      </div>
    </div>
  );
}

interface FormProps {
  values: EventValues;
  patch: (change: Partial<EventValues>) => void;
  editing: EventDetail | null;
  restored: boolean;
  /** Staff editing from the dashboard: only the fields the admin endpoint takes. */
  staff?: boolean;
  onDiscard: () => void;
  onSubmit: (input: EventInput) => Promise<void>;
}

function Form({ values, patch, editing, restored, staff = false, onDiscard, onSubmit }: FormProps) {
  const { t, locale } = useI18n();
  const { meta, city: current } = useMeta();
  const localName = useLocalName();
  const errorText = useApiErrorText();
  const city = meta.cities.find((c) => c.id === values.cityId) ?? current;
  const validate = useValidate(city, editing?.startsAt ?? null, editing !== null && !editing.venueDetail && !editing.location);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [discard, setDiscard] = useState(false);
  const organizers = useQuery({ queryKey: ['my-organizers'], queryFn: () => browserApi().me.organizers(), staleTime: 60_000 });
  const verified = organizers.data?.find((o) => o.id === values.organizerId)?.verified ?? false;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) {
      haptic('warning');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(toEventInput(values, city));
    } catch (e) {
      setErrors(fieldErrors(e));
      setServerError(errorStatus(e) === 409 && !editing ? t('social.event.duplicate') : errorText(e));
      setBusy(false);
    }
  };

  const toggleExtra = (id: string, on: boolean) =>
    patch({ extraCategoryIds: on ? [...values.extraCategoryIds, id].slice(0, 3) : values.extraCategoryIds.filter((x) => x !== id) });

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <form noValidate onSubmit={submit} className="flex min-w-0 flex-col gap-4">
        <ErrorSummary errors={errors} serverError={serverError} />
        {restored ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-violet-soft p-3">
            <p className="text-secondary font-bold">{t('social.event.draftRestored')}</p>
            <Button variant="ghost" size="sm" onClick={() => setDiscard(true)} leading={<Trash2 size={14} aria-hidden="true" />}>
              {t('social.event.discard')}
            </Button>
          </div>
        ) : null}

        <FormSection title={t('social.event.basics')}>
          <div data-field="title">
            <Field label={t('social.event.name')} required error={errors.title}>
              <TextInput value={values.title} maxLength={140} onChange={(e) => patch({ title: e.target.value })} />
            </Field>
          </div>
          <div data-field="description">
            <Field label={t('social.event.description')} error={errors.description} hint={t('social.common.charsLeft', { count: 8000 - values.description.length })}>
              <TextArea rows={5} maxLength={8000} value={values.description} onChange={(e) => patch({ description: e.target.value })} />
            </Field>
          </div>
          <div data-field="categoryId">
            <Field label={t('social.event.category')} required error={errors.categoryId}>
              <Select value={values.categoryId} onChange={(e) => patch({ categoryId: e.target.value, extraCategoryIds: values.extraCategoryIds.filter((id) => id !== e.target.value) })}>
                <option value="">{t('social.event.chooseCategory')}</option>
                {meta.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {localName(c.names)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {staff ? null : (
            <div data-field="extraCategoryIds">
              <p className="mb-2 text-meta font-extrabold">{t('social.event.moreCategories')}</p>
              <div className="flex flex-wrap gap-2">
                {meta.categories
                  .filter((c) => c.id !== values.categoryId)
                  .map((c) => (
                    <Chip key={c.id} selected={values.extraCategoryIds.includes(c.id)} onSelectedChange={(on) => toggleExtra(c.id, on)} disabled={!values.extraCategoryIds.includes(c.id) && values.extraCategoryIds.length >= 3} icon={<ApiIcon name={c.icon} size={14} />}>
                      {localName(c.names)}
                    </Chip>
                  ))}
              </div>
            </div>
          )}
          {!staff && organizers.data && organizers.data.length > 0 ? (
            <div data-field="organizerId">
              <Field label={t('social.event.postAs')} error={errors.organizerId}>
                <Select value={values.organizerId} onChange={(e) => patch({ organizerId: e.target.value })}>
                  <option value="">{t('social.event.yourself')}</option>
                  {organizers.data.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                      {o.verified ? ` ✓ ${t('badge.verified')}` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : null}
        </FormSection>

        <FormSection title={t('social.event.when')} hint={t('social.event.timezone', { city: city.name, tz: city.timezone })}>
          {!editing ? (
            <div data-field="cityId">
              <Field label={t('social.communityForm.city')} error={errors.cityId}>
                <Select value={values.cityId || city.id} onChange={(e) => patch({ cityId: e.target.value, location: emptyLocation() })}>
                  {meta.cities
                    .filter((c) => c.status === 'live')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {locale === 'hi' && c.nameLocal && /[\u0900-\u097F]/.test(c.nameLocal) ? c.nameLocal : c.name}
                      </option>
                    ))}
                </Select>
              </Field>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3" data-field="startsAt">
            <Field label={t('social.event.date')} required error={errors.startsAt}>
              <TextInput type="date" value={values.date} onChange={(e) => patch({ date: e.target.value })} />
            </Field>
            <Field label={t('social.event.startTime')} required>
              <TextInput type="time" value={values.startTime} onChange={(e) => patch({ startTime: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3" data-field="endsAt">
            <Field label={t('social.event.endDate')} optional={t('common.optional')} error={errors.endsAt}>
              <TextInput type="date" value={values.endDate} min={values.date} onChange={(e) => patch({ endDate: e.target.value })} />
            </Field>
            <Field label={t('social.event.endTime')} optional={t('common.optional')}>
              <TextInput type="time" value={values.endTime} onChange={(e) => patch({ endTime: e.target.value })} />
            </Field>
          </div>
        </FormSection>

        <FormSection title={t('social.event.where')}>
          <LocationPicker city={city} value={values.location} onChange={(location) => patch({ location })} errors={errors} />
        </FormSection>

        <FormSection title={t('social.event.price')}>
          <Segmented
            label={t('social.event.priceLabel')}
            value={values.price}
            onChange={(price) => patch({ price })}
            className="self-start"
            items={[
              { id: 'free', label: t('social.event.free') },
              { id: 'paid', label: t('social.event.paid') },
            ]}
          />
          {values.price === 'paid' ? (
            <div className="reveal grid grid-cols-2 gap-3">
              <div data-field="priceMin">
                <Field label={`${t('social.event.priceMin')} (${city.currency})`} required error={errors.priceMin}>
                  <TextInput type="number" inputMode="decimal" min={0} value={values.priceMin} onChange={(e) => patch({ priceMin: e.target.value })} />
                </Field>
              </div>
              <div data-field="priceMax">
                <Field label={t('social.event.priceMax')} error={errors.priceMax}>
                  <TextInput type="number" inputMode="decimal" min={0} value={values.priceMax} onChange={(e) => patch({ priceMax: e.target.value })} />
                </Field>
              </div>
            </div>
          ) : null}
          <div data-field="bookingUrl">
            <Field label={t('social.event.bookingUrl')} hint={t('social.event.bookingHint')} optional={t('common.optional')} error={errors.bookingUrl}>
              <TextInput type="url" inputMode="url" placeholder="https://" value={values.bookingUrl} maxLength={500} onChange={(e) => patch({ bookingUrl: e.target.value })} />
            </Field>
          </div>
        </FormSection>

        {staff ? null : (
          <FormSection title={t('social.event.photos')}>
            <div data-field="coverImageId">
              <ImageUploader label={t('social.event.cover')} aspect={4 / 3} value={values.cover} onChange={(cover) => patch({ cover })} error={errors.coverImageId} />
            </div>
            <div data-field="imageIds">
              <p className="mb-2 text-meta font-extrabold">{t('social.event.gallery', { max: MAX_IMAGES })}</p>
              {values.images.length > 0 ? (
                <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {values.images.map((image, i) => (
                    <li key={image.id} className="relative">
                      <Img image={image} sizes="160px" ratio={1} credit="none" alt={image.alt ?? t('social.event.photoNumber', { n: i + 1 })} className="rounded-control" />
                      <IconButton label={`${t('social.upload.remove')} ${i + 1}`} variant="glass" className="absolute end-1 top-1" onClick={() => patch({ images: values.images.filter((x) => x.id !== image.id) })}>
                        <X size={16} aria-hidden="true" />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              ) : null}
              {values.images.length < MAX_IMAGES ? (
                <div className="max-w-52">
                  <ImageUploader label={t('social.event.addPhoto')} aspect={1} value={null} onChange={(image) => image && patch({ images: [...values.images, image] })} error={errors.imageIds} />
                </div>
              ) : null}
            </div>
          </FormSection>
        )}

        <FormSection title={t('social.event.visibility')}>
          <div data-field="visibility">
            <ChoiceCards
              label={t('social.event.visibility')}
              value={values.visibility}
              onChange={(visibility) => patch({ visibility })}
              options={[
                { id: 'public', title: t('social.event.public'), hint: verified ? t('social.organizer.verifiedBody') : t('social.event.publicHint', { city: city.name }), icon: Globe },
                { id: 'unlisted', title: t('social.event.unlisted'), hint: t('social.event.unlistedHint'), icon: Link2 },
              ]}
            />
          </div>
        </FormSection>

        <div className="sticky bottom-[calc(var(--irl-bottom-nav)+env(safe-area-inset-bottom)+8px)] z-10 flex gap-2 sm:bottom-4">
          <Button variant="secondary" size="lg" className="shadow-raised lg:hidden" onClick={() => setPreview(true)} leading={<Eye size={18} aria-hidden="true" />}>
            {t('social.event.preview')}
          </Button>
          <Button type="submit" size="lg" full className="shadow-raised" loading={busy} loadingLabel={t('social.event.publishing')} leading={<CheckCircle2 size={18} aria-hidden="true" />}>
            {editing ? t('social.event.save') : t('social.event.publish')}
          </Button>
        </div>
      </form>

      <aside className="sticky top-20 hidden lg:block">
        <p className="mb-2 text-meta font-extrabold text-fg-2">{t('social.event.previewTitle')}</p>
        <EventPreview values={values} city={city} />
      </aside>
      <Sheet open={preview} onClose={() => setPreview(false)} title={t('social.event.previewTitle')}>
        <EventPreview values={values} city={city} />
      </Sheet>
      <ConfirmDialog open={discard} onClose={() => setDiscard(false)} title={t('social.event.discardTitle')} body={t('social.event.discardBody')} confirmLabel={t('social.event.discard')} danger onConfirm={onDiscard} />
    </div>
  );
}

function NewEvent({ organizerId }: { organizerId?: string }) {
  const { user } = useSession();
  const { city } = useMeta();
  const [created, setCreated] = useState<EventDetail | null>(null);
  const initial = useCallback(
    (): EventValues => ({
      cityId: city.id,
      organizerId: organizerId ?? '',
      title: '',
      description: '',
      categoryId: '',
      extraCategoryIds: [],
      date: '',
      startTime: '',
      endDate: '',
      endTime: '',
      location: emptyLocation(),
      price: 'free',
      priceMin: '',
      priceMax: '',
      bookingUrl: '',
      cover: null,
      images: [],
      visibility: 'public',
    }),
    [city.id, organizerId],
  );
  const draft = useDraft(`event-${user?.id ?? 'me'}${organizerId ? `-${organizerId}` : ''}`, initial);

  if (created) {
    return (
      <Done
        event={created}
        onAnother={() => {
          draft.reset();
          setCreated(null);
        }}
      />
    );
  }
  return (
    <Form
      values={draft.value}
      patch={draft.patch}
      editing={null}
      restored={draft.restored}
      onDiscard={draft.reset}
      onSubmit={async (input) => {
        const event = await browserApi().events.create(input, draft.keyFor(input));
        draft.clear();
        haptic('success');
        track('organizer_event_created', { entityType: 'event', entityId: event.id });
        setCreated(event);
        window.scrollTo({ top: 0 });
      }}
    />
  );
}

/** What `PATCH /v1/admin/events/{id}` accepts. */
const STAFF_FIELDS: ReadonlySet<string> = new Set(['title', 'description', 'categoryId', 'venueId', 'organizerId', 'locationName', 'address', 'location', 'startsAt', 'endsAt', 'priceMin', 'priceMax', 'currency', 'isFree', 'bookingUrl', 'visibility']);

function EditLoaded({ event, staff }: { event: EventDetail; staff: boolean }) {
  const { t } = useI18n();
  const { meta, city } = useMeta();
  const router = useRouter();
  const toast = useToast();
  const client = useQueryClient();
  const eventCity = meta.cities.find((c) => c.slug === event.citySlug) ?? city;
  const [base] = useState(() => fromEvent(event, eventCity.id));
  const [values, setValues] = useState(base);
  return (
    <Form
      values={values}
      patch={(change) => setValues((v) => ({ ...v, ...change }))}
      editing={event}
      restored={false}
      staff={staff}
      onDiscard={() => setValues(base)}
      onSubmit={async (input) => {
        const change = eventChanges(toEventInput(base, eventCity), input);
        if (staff) {
          const allowed = Object.fromEntries(Object.entries(change).filter(([key]) => STAFF_FIELDS.has(key)));
          if (Object.keys(allowed).length > 0) await browserApi().admin.updateEvent(event.id, allowed);
          await client.invalidateQueries({ queryKey: ['admin'] });
        } else if (Object.keys(change).length > 0) {
          await browserApi().events.update(event.id, change);
        }
        toast({ tone: 'success', title: t('social.event.saved') });
        router.push(staff ? '/admin/events' : eventPath(event.citySlug, event.slug));
        router.refresh();
      }}
    />
  );
}

function EditEvent({ id, staff }: { id: string; staff: boolean }) {
  const { t } = useI18n();
  const query = useQuery({ queryKey: ['edit-event', id], queryFn: () => browserApi().events.get(id), refetchOnMount: 'always', gcTime: 0 });
  if (query.isPending || query.isFetching) return <RowsSkeleton rows={4} height="h-40" />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;
  if (!query.data.canEdit) return <ErrorState title={t('social.event.cannotEdit')} body="" />;
  return <EditLoaded event={query.data} staff={staff} />;
}

/** `/create?type=event` (and `&edit=<id>` to change an event you manage, or `/admin/events/<id>` for staff). */
export function EventComposer({ editId, organizerId, staff = false }: { editId?: string; organizerId?: string; staff?: boolean }) {
  const { t } = useI18n();
  const isClient = useIsClient();
  const back = staff ? { href: '/admin/events', label: t('admin.events.title') } : editId ? { href: '/organizer', label: t('social.organizer.title') } : { href: '/create', label: t('create.backToCreate') };
  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href={back.href}>{back.label}</BackLink>
      <PageHeader title={editId ? t('social.event.editTitle') : t('social.event.newTitle')} />
      {!isClient ? <RowsSkeleton rows={4} height="h-40" /> : editId ? <EditEvent id={editId} staff={staff} /> : <NewEvent organizerId={organizerId} />}
    </div>
  );
}
