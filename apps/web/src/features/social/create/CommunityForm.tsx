'use client';

import type { CommunityDetail, CommunityInput } from '@irl/shared';
import type { ImageRef } from '@irl/shared';
import { Globe, Lock, UserCheck, Users } from 'lucide-react';
import { useCallback, useState, type FormEvent } from 'react';
import { useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Button } from '@/components/ui/Button';
import { Field, Select, TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { socialApi } from '../lib/api';
import { useDraft } from '../lib/drafts';
import { fieldErrors, useApiErrorText } from '../lib/errors';
import { ChoiceCards, ErrorSummary, FormSection } from '../ui/Form';
import { ImageUploader } from '../ui/ImageUploader';
import { TextArea } from '../ui/TextArea';

interface Values {
  name: string;
  description: string;
  categoryId: string;
  cityId: string;
  cover: ImageRef | null;
  visibility: 'public' | 'private';
  joinPolicy: 'open' | 'approval';
}

function fromDetail(community: CommunityDetail, cityId: string): Values {
  return {
    name: community.name,
    description: community.description ?? '',
    categoryId: community.category?.id ?? '',
    cityId,
    cover: community.cover,
    visibility: community.visibility,
    joinPolicy: community.joinPolicy,
  };
}

function useValidation() {
  const { t } = useI18n();
  return (v: Values) => {
    const errors: Record<string, string> = {};
    const name = v.name.trim().length;
    if (name < 3 || name > 80) errors.name = t('social.communityForm.errorName');
    if (v.description.trim().length > 3000) errors.description = t('social.communityForm.errorDescription');
    if (!v.cityId) errors.cityId = t('social.communityForm.errorCity');
    return errors;
  };
}

function Fields({ values, patch, errors, editing }: { values: Values; patch: (change: Partial<Values>) => void; errors: Record<string, string>; editing: boolean }) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  const localName = useLocalName();
  const live = meta.cities.filter((c) => c.status === 'live');
  return (
    <>
      <FormSection title={t('social.event.basics')}>
        <div data-field="name">
          <Field label={t('social.communityForm.name')} required error={errors.name}>
            <TextInput value={values.name} maxLength={80} onChange={(e) => patch({ name: e.target.value })} />
          </Field>
        </div>
        <div data-field="description">
          <Field label={t('social.communityForm.description')} error={errors.description} hint={t('social.common.charsLeft', { count: 3000 - values.description.length })}>
            <TextArea value={values.description} maxLength={3000} onChange={(e) => patch({ description: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div data-field="categoryId">
            <Field label={t('social.communityForm.category')} error={errors.categoryId}>
              <Select value={values.categoryId} onChange={(e) => patch({ categoryId: e.target.value })}>
                <option value="">{t('social.communityForm.noCategory')}</option>
                {meta.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {localName(c.names)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {!editing ? (
            <div data-field="cityId">
              <Field label={t('social.communityForm.city')} required error={errors.cityId}>
                <Select value={values.cityId} onChange={(e) => patch({ cityId: e.target.value })}>
                  {live.map((c) => (
                    <option key={c.id} value={c.id}>
                      {locale === 'hi' && c.nameLocal && /[\u0900-\u097F]/.test(c.nameLocal) ? c.nameLocal : c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : null}
        </div>
        <div data-field="coverImageId">
          <ImageUploader label={t('social.communityForm.cover')} aspect={16 / 9} value={values.cover} onChange={(cover) => patch({ cover })} error={errors.coverImageId} />
        </div>
      </FormSection>
      <FormSection title={t('social.communityForm.visibility')}>
        <div data-field="visibility">
          <ChoiceCards
            label={t('social.communityForm.visibility')}
            value={values.visibility}
            onChange={(visibility) => patch({ visibility })}
            options={[
              { id: 'public', title: t('social.communityForm.public'), hint: t('social.communityForm.publicHint'), icon: Globe },
              { id: 'private', title: t('social.communityForm.private'), hint: t('social.communityForm.privateHint'), icon: Lock },
            ]}
          />
        </div>
        <div data-field="joinPolicy">
          <p className="mb-2 text-meta font-extrabold">{t('social.communityForm.joinPolicy')}</p>
          <ChoiceCards
            label={t('social.communityForm.joinPolicy')}
            value={values.joinPolicy}
            onChange={(joinPolicy) => patch({ joinPolicy })}
            options={[
              { id: 'open', title: t('social.communityForm.open'), hint: t('social.communityForm.openHint'), icon: Users },
              { id: 'approval', title: t('social.communityForm.approval'), hint: t('social.communityForm.approvalHint'), icon: UserCheck },
            ]}
          />
        </div>
      </FormSection>
    </>
  );
}

/** Creating a community, with the draft kept on this device. */
export function NewCommunityForm({ onCreated }: { onCreated: (community: CommunityDetail) => void }) {
  const { t } = useI18n();
  const { user } = useSession();
  const { city } = useMeta();
  const toast = useToast();
  const errorText = useApiErrorText();
  const validate = useValidation();
  const initial = useCallback(
    (): Values => ({ name: '', description: '', categoryId: '', cityId: city.id, cover: null, visibility: 'public', joinPolicy: 'open' }),
    [city.id],
  );
  const draft = useDraft(`community-${user?.id ?? 'me'}`, initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(draft.value);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;
    const v = draft.value;
    const input: CommunityInput = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      categoryId: v.categoryId || null,
      cityId: v.cityId,
      coverImageId: v.cover?.id ?? null,
      visibility: v.visibility,
      joinPolicy: v.joinPolicy,
    };
    setBusy(true);
    try {
      const created = await socialApi.createCommunity(input, draft.keyFor(input));
      draft.clear();
      toast({ tone: 'success', title: t('social.communityForm.created') });
      onCreated(created);
    } catch (e) {
      setErrors(fieldErrors(e));
      setServerError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <ErrorSummary errors={errors} serverError={serverError} />
      {draft.restored ? <p className="text-secondary text-fg-2">{t('social.event.draftRestored')}</p> : null}
      <Fields values={draft.value} patch={draft.patch} errors={errors} editing={false} />
      <p className="text-secondary text-fg-2">{t('social.communities.reviewNote')}</p>
      <Button type="submit" size="lg" full loading={busy} loadingLabel={t('social.communityForm.creating')}>
        {t('social.communityForm.create')}
      </Button>
    </form>
  );
}

/** Editing an existing community (owner or moderator). Only changed fields are sent. */
export function EditCommunityForm({ community, cityId, onSaved }: { community: CommunityDetail; cityId: string; onSaved: (community: CommunityDetail) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useApiErrorText();
  const validate = useValidation();
  const [values, setValues] = useState(() => fromDetail(community, cityId));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;
    const change: Partial<CommunityInput> = {};
    if (values.name.trim() !== community.name) change.name = values.name.trim();
    if ((values.description.trim() || null) !== community.description) change.description = values.description.trim() || null;
    if ((values.categoryId || null) !== (community.category?.id ?? null)) change.categoryId = values.categoryId || null;
    if ((values.cover?.id ?? null) !== (community.cover?.id ?? null)) change.coverImageId = values.cover?.id ?? null;
    if (values.visibility !== community.visibility) change.visibility = values.visibility;
    if (values.joinPolicy !== community.joinPolicy) change.joinPolicy = values.joinPolicy;
    if (Object.keys(change).length === 0) return onSaved(community);
    setBusy(true);
    try {
      const saved = await browserApi().communities.update(community.id, change);
      toast({ tone: 'success', title: t('social.communityForm.saved') });
      onSaved(saved);
    } catch (e) {
      setErrors(fieldErrors(e));
      setServerError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4 pb-2">
      <ErrorSummary errors={errors} serverError={serverError} />
      <Fields values={values} patch={(change) => setValues((v) => ({ ...v, ...change }))} errors={errors} editing />
      <Button type="submit" size="lg" full loading={busy}>
        {t('social.common.saveChanges')}
      </Button>
    </form>
  );
}
