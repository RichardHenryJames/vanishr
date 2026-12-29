'use client';

import type { ImageRef, Me, Visibility3 } from '@irl/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { cityDisplayName, useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Button } from '@/components/ui/Button';
import { Field, Select, Switch, TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { fieldErrors, useApiErrorText } from '../lib/errors';
import { ErrorSummary, FormSection } from '../ui/Form';
import { ImageUploader } from '../ui/ImageUploader';
import { TextArea } from '../ui/TextArea';

interface Values {
  avatar: ImageRef | null;
  displayName: string;
  username: string;
  bio: string;
  website: string;
  instagramHandle: string;
  cityId: string;
  visibility: Visibility3;
  activityVisibility: Visibility3;
  goingVisibility: Visibility3;
  showAttended: boolean;
}

const fromMe = (me: Me): Values => ({
  avatar: me.avatar,
  displayName: me.displayName,
  username: me.username,
  bio: me.profile.bio ?? '',
  website: me.profile.website ?? '',
  instagramHandle: me.profile.instagramHandle ?? '',
  cityId: me.cityId ?? '',
  visibility: me.profile.visibility,
  activityVisibility: me.profile.activityVisibility,
  goingVisibility: me.profile.goingVisibility,
  showAttended: me.profile.showAttended,
});

/** Only what changed, in the shape `PATCH /v1/me` takes. */
export function changesOf(before: Values, after: Values): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ((before.avatar?.id ?? null) !== (after.avatar?.id ?? null)) out.avatarImageId = after.avatar?.id ?? null;
  if (before.displayName !== after.displayName.trim()) out.displayName = after.displayName.trim();
  if (before.username !== after.username.trim().toLowerCase()) out.username = after.username.trim().toLowerCase();
  for (const key of ['bio', 'website'] as const) if (before[key] !== after[key].trim()) out[key] = after[key].trim() || null;
  const handle = after.instagramHandle.trim().replace(/^@/, '');
  if (before.instagramHandle !== handle) out.instagramHandle = handle || null;
  if (before.cityId !== after.cityId && after.cityId) out.cityId = after.cityId;
  for (const key of ['visibility', 'activityVisibility', 'goingVisibility', 'showAttended'] as const) if (before[key] !== after[key]) out[key] = after[key];
  return out;
}

export function EditProfileForm({ me }: { me: Me }) {
  const { t, locale } = useI18n();
  const { setUser } = useSession();
  const { meta, setCity } = useMeta();
  const router = useRouter();
  const toast = useToast();
  const errorText = useApiErrorText();
  const [base] = useState(() => fromMe(me));
  const [values, setValues] = useState(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const patch = (change: Partial<Values>) => setValues((v) => ({ ...v, ...change }));
  const change = changesOf(base, values);
  const dirty = Object.keys(change).length > 0;
  const live = meta.cities.filter((c) => c.status === 'live');

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const validate = () => {
    const found: Record<string, string> = {};
    const name = values.displayName.trim();
    if (!name || name.length > 60) found.displayName = t('social.edit.errorName');
    if (!/^[a-z0-9_.]{3,30}$/.test(values.username.trim().toLowerCase())) found.username = t('social.edit.errorUsername');
    if (values.bio.trim().length > 280) found.bio = t('social.edit.errorBio');
    if (values.website.trim() && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(values.website.trim())) found.website = t('social.edit.errorUrl');
    if (values.instagramHandle.trim() && !/^@?[A-Za-z0-9_.]{1,30}$/.test(values.instagramHandle.trim())) found.instagramHandle = t('social.edit.errorInstagram');
    return found;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;
    if (!dirty) return router.push('/profile');
    setBusy(true);
    try {
      const next = await browserApi().me.update(change);
      setUser(next);
      const city = meta.cities.find((c) => c.id === change.cityId);
      if (city) setCity(city.slug);
      toast({ tone: 'success', title: t('social.edit.saved') });
      router.push('/profile');
      router.refresh();
    } catch (e) {
      setErrors(fieldErrors(e));
      setServerError(errorText(e));
      setBusy(false);
    }
  };

  const visibility = (id: keyof Pick<Values, 'visibility' | 'activityVisibility' | 'goingVisibility'>, label: string, hint?: string) => (
    <div data-field={id}>
      <Field label={label} hint={hint} error={errors[id]}>
        <Select value={values[id]} onChange={(e) => patch({ [id]: e.target.value as Visibility3 })}>
          <option value="public">{t('social.edit.everyone')}</option>
          <option value="followers">{t(id === 'visibility' ? 'social.edit.followers' : 'going.visibility.followers')}</option>
          <option value="private">{t('social.edit.onlyMe')}</option>
        </Select>
      </Field>
    </div>
  );

  const visibilityHint = values.visibility === 'public' ? t('social.edit.publicHint') : values.visibility === 'followers' ? t('social.edit.followersHint') : t('social.edit.privateHint');

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <ErrorSummary errors={errors} serverError={serverError} />
      <FormSection title={t('social.edit.title')}>
        <div data-field="avatarImageId">
          <ImageUploader label={t('social.edit.photo')} aspect={1} round value={values.avatar} onChange={(avatar) => patch({ avatar })} error={errors.avatarImageId} />
        </div>
        <div data-field="displayName">
          <Field label={t('social.edit.name')} required error={errors.displayName}>
            <TextInput value={values.displayName} autoComplete="name" maxLength={60} onChange={(e) => patch({ displayName: e.target.value })} />
          </Field>
        </div>
        <div data-field="username">
          <Field label={t('social.edit.username')} required hint={t('social.edit.usernameHint')} error={errors.username}>
            <TextInput value={values.username} autoCapitalize="none" autoComplete="username" spellCheck={false} maxLength={30} onChange={(e) => patch({ username: e.target.value.toLowerCase() })} />
          </Field>
        </div>
        <div data-field="bio">
          <Field label={t('social.edit.bio')} hint={`${t('social.edit.bioHint')} · ${t('social.common.charsLeft', { count: 280 - values.bio.length })}`} error={errors.bio}>
            <TextArea rows={3} maxLength={280} value={values.bio} onChange={(e) => patch({ bio: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div data-field="website">
            <Field label={t('social.edit.website')} hint={t('social.edit.websiteHint')} error={errors.website}>
              <TextInput type="url" inputMode="url" value={values.website} maxLength={200} placeholder="https://" onChange={(e) => patch({ website: e.target.value })} />
            </Field>
          </div>
          <div data-field="instagramHandle">
            <Field label={t('social.edit.instagram')} error={errors.instagramHandle}>
              <TextInput value={values.instagramHandle} autoCapitalize="none" maxLength={31} onChange={(e) => patch({ instagramHandle: e.target.value })} />
            </Field>
          </div>
        </div>
        <div data-field="cityId">
          <Field label={t('social.edit.city')} error={errors.cityId}>
            <Select value={values.cityId} onChange={(e) => patch({ cityId: e.target.value })}>
              {!values.cityId ? <option value="">-</option> : null}
              {live.map((c) => (
                <option key={c.id} value={c.id}>
                  {cityDisplayName(c, locale)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </FormSection>
      <FormSection title={t('social.edit.privacy')}>
        {visibility('visibility', t('social.edit.visibility'), visibilityHint)}
        {visibility('activityVisibility', t('social.edit.activity'), t('social.edit.activityHint'))}
        {visibility('goingVisibility', t('social.edit.going'), t('settings.goingVisibilityHint'))}
        <Switch label={t('social.edit.showAttended')} hint={t('social.edit.showAttendedHint')} checked={values.showAttended} onCheckedChange={(showAttended) => patch({ showAttended })} />
      </FormSection>
      <div className="sticky bottom-[calc(var(--irl-bottom-nav)+env(safe-area-inset-bottom)+8px)] z-10 sm:bottom-4">
        <Button type="submit" size="lg" full loading={busy} className="shadow-raised">
          {t('social.common.saveChanges')}
        </Button>
      </div>
    </form>
  );
}
