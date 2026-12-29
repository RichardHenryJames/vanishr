import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { space, type OrganizerDetail } from '@irl/shared';
import { api } from '@/api/client';
import { useMeta } from '@/api/meta';
import { useSession } from '@/auth/session';
import { useT } from '@/i18n/useT';
import { prefs } from '@/state/prefs';
import { Screen } from '@/ui/Screen';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { TextField } from '@/ui/TextField';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { cityName } from '@/state/cities';
import { keys } from '@/features/social/kit/keys';
import { failToast, fieldErrors, isStatus } from '@/features/social/kit/errors';
import { goBack, replaceWith } from '@/features/social/kit/nav';
import { useSubmissionKey } from '@/features/social/kit/data';
import { Field, FormScreen } from '@/features/social/kit/form';
import { ImageField, useImageUpload } from '@/features/social/kit/ImageField';
import { DetailSkeleton, LoadError, SignedOut } from '@/features/social/kit/states';
import { useDiscardGuard } from '@/features/social/kit/actions';

export default function OrganiserForm() {
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const signedIn = useSession().status === 'signedIn';
  const { t } = useT();
  const existing = useQuery({ queryKey: keys.organizer(editId ?? ''), queryFn: () => api.organizers.get(editId!), enabled: signedIn && Boolean(editId) });
  const title = editId ? t('social.organiser.editTitle') : t('social.organiser.newTitle');
  if (!signedIn) {
    return (
      <Screen title={title} back>
        <SignedOut />
      </Screen>
    );
  }
  if (editId && !existing.data) {
    return (
      <Screen title={title} back>
        {existing.isError ? <LoadError error={existing.error} onRetry={() => void existing.refetch()} /> : <DetailSkeleton />}
      </Screen>
    );
  }
  return <Form existing={existing.data ?? null} />;
}

function Form({ existing }: { existing: OrganizerDetail | null }) {
  const { t, lang } = useT();
  const client = useQueryClient();
  const meta = useMeta();
  const user = useSession().user;
  const citySlug = prefs.use((s) => s.citySlug) ?? user?.citySlug ?? null;
  const cities = meta.data?.cities.filter((c) => c.status === 'live') ?? [];
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [website, setWebsite] = useState(existing?.website ?? '');
  const [instagram, setInstagram] = useState(existing?.instagramHandle ?? '');
  const [cityId, setCityId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const logo = useImageUpload(existing?.logo ?? null, { aspect: [1, 1], maxSide: 640 });
  const keyFor = useSubmissionKey();
  const city = cityId ?? meta.data?.cities.find((c) => c.slug === (existing?.city?.slug ?? citySlug))?.id ?? null;
  const dirty = name !== (existing?.name ?? '') || description !== (existing?.description ?? '') || Boolean(logo.preview);
  const { guard, release } = useDiscardGuard(dirty);

  const submit = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        description: description.trim() || undefined,
        cityId: city ?? undefined,
        website: website.trim() || undefined,
        instagramHandle: instagram.trim() || undefined,
        logoImageId: logo.image?.id,
      };
      if (existing) {
        return api.organizers.update(existing.id, {
          name: body.name,
          description: body.description ?? null,
          cityId: body.cityId ?? null,
          website: body.website ?? null,
          instagramHandle: body.instagramHandle ?? null,
          logoImageId: logo.image?.id ?? null,
        });
      }
      return api.request<OrganizerDetail>('POST', '/v1/organizers', { body, idempotencyKey: keyFor(body) });
    },
    onSuccess: (organiser) => {
      release();
      haptics.success();
      client.setQueryData(keys.organizer(organiser.id), organiser);
      void client.invalidateQueries({ queryKey: keys.myOrganizers });
      void client.invalidateQueries({ queryKey: ['organizerBySlug'] });
      showToast({ message: existing ? t('social.organiser.updated') : t('social.organiser.created'), icon: 'checkmark-circle' });
      if (existing) goBack(`/organizer/${organiser.id}`);
      else replaceWith(`/organizer/${organiser.id}`);
    },
    onError: (error) => {
      const fields = fieldErrors(error);
      if (Object.keys(fields).length) {
        setErrors(fields);
        haptics.error();
        return;
      }
      if (isStatus(error, 409) && !existing) {
        failToast(error, undefined, t('social.organiser.limit'));
        return;
      }
      failToast(error, () => submit.mutate());
    },
  });

  const save = () => {
    const found: Record<string, string> = {};
    const length = name.trim().length;
    if (length < 2 || length > 80) found.name = t('social.organiser.errName');
    if (website.trim() && !/^https:\/\/\S+\.\S+/.test(website.trim())) found.website = t('social.common.invalidUrl');
    setErrors(found);
    if (Object.keys(found).length) {
      haptics.error();
      return;
    }
    if (logo.busy) {
      showToast({ message: t('social.common.uploading'), icon: 'cloud-upload-outline' });
      return;
    }
    submit.mutate();
  };

  return (
    <FormScreen
      testID="organiser-form"
      title={existing ? t('social.organiser.editTitle') : t('social.organiser.newTitle')}
      footer={<Button testID="organiser-save" label={existing ? t('social.organiser.save') : t('social.organiser.create')} loading={submit.isPending} onPress={save} />}>
      <Field label={t('social.organiser.logo')} error={errors.logoImageId}>
        <View style={styles.logo}>
          <ImageField upload={logo} aspectRatio={1} />
        </View>
      </Field>
      <TextField testID="organiser-name" label={t('social.organiser.name')} placeholder={t('social.organiser.namePlaceholder')} value={name} maxLength={80} onChangeText={setName} error={errors.name} />
      <TextField
        label={t('social.organiser.description')}
        placeholder={t('social.organiser.descriptionPlaceholder')}
        value={description}
        maxLength={1000}
        multiline
        inputStyle={styles.multiline}
        onChangeText={setDescription}
        error={errors.description}
      />
      <Field label={t('social.event.city')} error={errors.cityId}>
        <View style={styles.chips}>
          {cities.map((c) => (
            <Chip key={c.id} label={cityName(c, lang)} selected={city === c.id} onPress={() => setCityId(c.id)} />
          ))}
        </View>
      </Field>
      <TextField label={t('social.organiser.website')} placeholder="https://" value={website} autoCapitalize="none" keyboardType="url" maxLength={200} onChangeText={setWebsite} error={errors.website} />
      <TextField label={t('social.organiser.instagram')} placeholder="@" value={instagram} autoCapitalize="none" autoCorrect={false} maxLength={40} onChangeText={setInstagram} error={errors.instagramHandle} />
      {guard}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  logo: { width: 160 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
