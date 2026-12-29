'use client';

import type { ImageRef, OrganizerDetail } from '@irl/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback, useState, type FormEvent } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { haptic } from '@/components/motion/haptics';
import { Button } from '@/components/ui/Button';
import { Field, Select, TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { useDraft } from '../lib/drafts';
import { fieldErrors, useApiErrorText } from '../lib/errors';
import { ErrorSummary } from '../ui/Form';
import { ImageUploader } from '../ui/ImageUploader';
import { TextArea } from '../ui/TextArea';

interface Values {
  name: string;
  description: string;
  cityId: string;
  website: string;
  instagramHandle: string;
  logo: ImageRef | null;
}

type Body = { name: string; description: string | null; cityId: string | null; website: string | null; instagramHandle: string | null; logoImageId: string | null };

const toBody = (v: Values): Body => ({
  name: v.name.trim(),
  description: v.description.trim() || null,
  cityId: v.cityId || null,
  website: v.website.trim() || null,
  instagramHandle: v.instagramHandle.trim().replace(/^@/, '') || null,
  logoImageId: v.logo?.id ?? null,
});

function useValidate() {
  const { t } = useI18n();
  return (v: Values) => {
    const errors: Record<string, string> = {};
    const name = v.name.trim().length;
    if (name < 2 || name > 80) errors.name = t('social.organizer.errorName');
    if (v.description.trim().length > 1000) errors.description = t('social.organizer.errorDescription');
    if (v.website.trim() && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(v.website.trim())) errors.website = t('social.organizer.errorUrl');
    return errors;
  };
}

function Fields({ values, patch, errors }: { values: Values; patch: (change: Partial<Values>) => void; errors: Record<string, string> }) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  return (
    <>
      <div data-field="logoImageId" className="max-w-40">
        <ImageUploader label={t('social.organizer.logo')} aspect={1} value={values.logo} onChange={(logo) => patch({ logo })} error={errors.logoImageId} />
      </div>
      <div data-field="name">
        <Field label={t('social.organizer.name')} required error={errors.name}>
          <TextInput value={values.name} maxLength={80} autoComplete="organization" onChange={(e) => patch({ name: e.target.value })} />
        </Field>
      </div>
      <div data-field="description">
        <Field label={t('social.organizer.description')} optional={t('common.optional')} error={errors.description}>
          <TextArea rows={4} maxLength={1000} value={values.description} onChange={(e) => patch({ description: e.target.value })} />
        </Field>
      </div>
      <div data-field="cityId">
        <Field label={t('social.organizer.city')} error={errors.cityId}>
          <Select value={values.cityId} onChange={(e) => patch({ cityId: e.target.value })}>
            <option value="">{t('social.organizer.noCity')}</option>
            {meta.cities
              .filter((c) => c.status === 'live' || c.id === values.cityId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {locale === 'hi' && c.nameLocal && /[\u0900-\u097F]/.test(c.nameLocal) ? c.nameLocal : c.name}
                </option>
              ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div data-field="website">
          <Field label={t('social.organizer.website')} optional={t('common.optional')} error={errors.website}>
            <TextInput type="url" inputMode="url" placeholder="https://" maxLength={200} value={values.website} onChange={(e) => patch({ website: e.target.value })} />
          </Field>
        </div>
        <div data-field="instagramHandle">
          <Field label={t('social.organizer.instagram')} optional={t('common.optional')} error={errors.instagramHandle}>
            <TextInput value={values.instagramHandle} maxLength={31} autoCapitalize="none" onChange={(e) => patch({ instagramHandle: e.target.value })} />
          </Field>
        </div>
      </div>
    </>
  );
}

export function NewOrganizerForm() {
  const { t } = useI18n();
  const { user } = useSession();
  const { city } = useMeta();
  const router = useRouter();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useApiErrorText();
  const validate = useValidate();
  const initial = useCallback((): Values => ({ name: '', description: '', cityId: city.id, website: '', instagramHandle: '', logo: null }), [city.id]);
  const draft = useDraft(`organizer-${user?.id ?? 'me'}`, initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(draft.value);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;
    const body = toBody(draft.value);
    setBusy(true);
    try {
      const created = await browserApi().request<OrganizerDetail>('POST', '/v1/organizers', { body, idempotencyKey: draft.keyFor(body) });
      draft.clear();
      haptic('success');
      toast({ tone: 'success', title: t('social.organizer.created') });
      await client.invalidateQueries({ queryKey: ['my-organizers'] });
      router.push(`/organizer/${created.id}`);
      router.refresh();
    } catch (e) {
      setErrors(fieldErrors(e));
      setServerError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <ErrorSummary errors={errors} serverError={serverError} />
      <Fields values={draft.value} patch={draft.patch} errors={errors} />
      <Button type="submit" size="lg" full loading={busy}>
        {t('social.organizer.create')}
      </Button>
    </form>
  );
}

export function EditOrganizerForm({ organizer, onSaved }: { organizer: OrganizerDetail; onSaved: (organizer: OrganizerDetail) => void }) {
  const { t } = useI18n();
  const { meta } = useMeta();
  const toast = useToast();
  const errorText = useApiErrorText();
  const validate = useValidate();
  const [values, setValues] = useState<Values>(() => ({
    name: organizer.name,
    description: organizer.description ?? '',
    cityId: meta.cities.find((c) => c.slug === organizer.city?.slug)?.id ?? '',
    website: organizer.website ?? '',
    instagramHandle: organizer.instagramHandle ?? '',
    logo: organizer.logo,
  }));
  const [base, setBase] = useState(() => toBody(values));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;
    const next = toBody(values);
    const change = Object.fromEntries(Object.entries(next).filter(([key, value]) => base[key as keyof Body] !== value));
    if (Object.keys(change).length === 0) {
      toast({ tone: 'success', title: t('social.organizer.saved') });
      return;
    }
    setBusy(true);
    try {
      const saved = await browserApi().organizers.update(organizer.id, change);
      setBase(next);
      toast({ tone: 'success', title: t('social.organizer.saved') });
      onSaved(saved);
    } catch (e) {
      setErrors(fieldErrors(e));
      setServerError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <ErrorSummary errors={errors} serverError={serverError} />
      <Fields values={values} patch={(change) => setValues((v) => ({ ...v, ...change }))} errors={errors} />
      <Button type="submit" full loading={busy}>
        {t('social.common.saveChanges')}
      </Button>
    </form>
  );
}
