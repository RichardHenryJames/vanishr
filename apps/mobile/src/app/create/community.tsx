import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { space, type CommunityDetail, type CommunityInput } from '@irl/shared';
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
import { onFlowCompleted } from '@/ads/ads';
import { cityName } from '@/state/cities';
import { keys } from '@/features/social/kit/keys';
import { failToast, fieldErrors, isStatus } from '@/features/social/kit/errors';
import { goBack, paths, replaceWith } from '@/features/social/kit/nav';
import { useSubmissionKey } from '@/features/social/kit/data';
import { categoryIcon } from '@/features/social/kit/categories';
import { ChoiceCards, Field, FormScreen } from '@/features/social/kit/form';
import { ImageField, useImageUpload } from '@/features/social/kit/ImageField';
import { DetailSkeleton, LoadError, SignedOut } from '@/features/social/kit/states';
import { SuccessPanel } from '@/features/social/kit/SuccessPanel';
import { useConfetti } from '@/features/social/kit/Confetti';
import { useDiscardGuard } from '@/features/social/kit/actions';

/**
 * The API does not say whether a new community is waiting for review: a public one that anonymous visitors can open is live,
 * a private one follows the server rule (staff, verified organisers and second communities publish at once).
 */
async function isLive(community: CommunityDetail): Promise<boolean> {
  try {
    if (community.visibility === 'public') {
      await api.request('GET', `/v1/communities/${encodeURIComponent(community.id)}`, { auth: 'none' });
      return true;
    }
    const me = await api.me.get();
    if (me.role !== 'user') return true;
    const [mine, organisers] = await Promise.all([api.me.communities(), api.me.organizers()]);
    return organisers.some((o) => o.verified) || mine.some((c) => c.id !== community.id && c.me?.role === 'owner');
  } catch {
    return false;
  }
}

export default function CreateCommunity() {
  const params = useLocalSearchParams<{ editId?: string }>();
  const signedIn = useSession().status === 'signedIn';
  const { t } = useT();
  const existing = useQuery({ queryKey: ['community', 'id', params.editId], queryFn: () => api.communities.get(params.editId!), enabled: signedIn && Boolean(params.editId) });
  const title = params.editId ? t('social.community.editTitle') : t('social.community.newTitle');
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
  return <CommunityForm existing={existing.data ?? null} />;
}

function CommunityForm({ existing }: { existing: CommunityDetail | null }) {
  const { t, lang } = useT();
  const client = useQueryClient();
  const meta = useMeta();
  const user = useSession().user;
  const citySlug = prefs.use((s) => s.citySlug) ?? user?.citySlug ?? null;
  const cities = meta.data?.cities.filter((c) => c.status === 'live') ?? [];
  const defaultCity = meta.data?.cities.find((c) => c.slug === (existing?.citySlug ?? citySlug)) ?? cities[0] ?? null;

  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(existing?.category?.id ?? null);
  const [cityId, setCityId] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<'public' | 'private'>(existing?.visibility ?? 'public');
  const [joinPolicy, setJoinPolicy] = useState<'open' | 'approval'>(existing?.joinPolicy ?? 'open');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ community: CommunityDetail; live: boolean } | null>(null);
  const cover = useImageUpload(existing?.cover ?? null, { aspect: [16, 9] });
  const keyFor = useSubmissionKey();
  const { celebrate, confetti } = useConfetti();
  const city = cityId ?? defaultCity?.id ?? null;

  const dirty = !result && (name !== (existing?.name ?? '') || description !== (existing?.description ?? '') || Boolean(cover.preview));
  const { guard, release } = useDiscardGuard(dirty);

  const submit = useMutation({
    mutationFn: async () => {
      const input: CommunityInput = { name: name.trim(), description: description.trim() || null, categoryId, cityId: city!, coverImageId: cover.image?.id ?? null, visibility, joinPolicy };
      if (existing) {
        const patch: Partial<CommunityInput> = { ...input };
        delete patch.cityId;
        return { community: await api.communities.update(existing.id, patch), live: true };
      }
      const community = await api.request<CommunityDetail>('POST', '/v1/communities', { body: input, idempotencyKey: keyFor(input) });
      return { community, live: await isLive(community) };
    },
    onSuccess: ({ community, live }) => {
      release();
      void client.invalidateQueries({ queryKey: ['community'] });
      void client.invalidateQueries({ queryKey: ['communities'] });
      void client.invalidateQueries({ queryKey: keys.myCommunities });
      if (existing) {
        haptics.success();
        showToast({ message: t('social.common.saved'), icon: 'checkmark-circle' });
        goBack(paths.community(community.citySlug, community.slug));
        return;
      }
      setResult({ community, live });
      celebrate();
    },
    onError: (error) => {
      const fields = fieldErrors(error);
      if (Object.keys(fields).length) {
        setErrors(fields);
        haptics.error();
        return;
      }
      if (isStatus(error, 409) && !existing) {
        failToast(error, undefined, t('social.community.limit'));
        return;
      }
      failToast(error, () => submit.mutate());
    },
  });

  const save = () => {
    const length = name.trim().length;
    if (length < 3 || length > 80) {
      setErrors({ name: t('social.community.errName') });
      haptics.error();
      return;
    }
    if (cover.busy) {
      showToast({ message: t('social.common.uploading'), icon: 'cloud-upload-outline' });
      return;
    }
    setErrors({});
    submit.mutate();
  };

  if (result) {
    const { community, live } = result;
    return (
      <Screen back title={t('social.community.newTitle')}>
        {confetti}
        <SuccessPanel
          testID="community-done"
          icon={live ? undefined : 'hourglass-outline'}
          title={live ? t('social.community.createdTitle') : t('social.community.pendingTitle')}
          body={live ? t('social.community.createdBody') : t('social.community.pendingBody')}>
          <Button
            testID="community-view"
            label={t('social.community.view')}
            onPress={() => {
              replaceWith(paths.community(community.citySlug, community.slug));
              setTimeout(onFlowCompleted, 600);
            }}
          />
          <Button
            label={t('common.done')}
            variant="ghost"
            onPress={() => {
              goBack();
              setTimeout(onFlowCompleted, 600);
            }}
          />
        </SuccessPanel>
      </Screen>
    );
  }

  return (
    <FormScreen
      testID="create-community"
      title={existing ? t('social.community.editTitle') : t('social.community.newTitle')}
      footer={<Button testID="community-submit" label={existing ? t('social.community.saveEdit') : t('social.community.create')} loading={submit.isPending} disabled={!city} onPress={save} />}>
      <Field error={errors.coverImageId}>
        <ImageField upload={cover} testID="community-cover" />
      </Field>
      <TextField
        testID="community-name"
        label={t('social.community.name')}
        placeholder={t('social.community.namePlaceholder')}
        value={name}
        maxLength={80}
        onChangeText={(v) => {
          setName(v);
          setErrors((e) => ({ ...e, name: '' }));
        }}
        error={errors.name}
      />
      <TextField
        label={t('social.community.description')}
        placeholder={t('social.community.descriptionPlaceholder')}
        value={description}
        maxLength={3000}
        multiline
        inputStyle={styles.multiline}
        onChangeText={setDescription}
        error={errors.description}
      />
      <Field label={t('social.community.category')} error={errors.categoryId}>
        <View style={styles.chips}>
          {meta.data?.categories.map((c) => (
            <Chip key={c.id} label={c.names[lang]} icon={categoryIcon(c.icon)} selected={categoryId === c.id} onPress={() => setCategoryId(categoryId === c.id ? null : c.id)} />
          ))}
        </View>
      </Field>
      {!existing ? (
        <Field label={t('social.event.city')} error={errors.cityId}>
          <View style={styles.chips}>
            {cities.map((c) => (
              <Chip key={c.id} label={cityName(c, lang)} selected={city === c.id} onPress={() => setCityId(c.id)} />
            ))}
          </View>
        </Field>
      ) : null}
      <Field label={t('social.community.visibility')} error={errors.visibility}>
        <ChoiceCards
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: 'public', icon: 'globe-outline', title: t('social.community.public'), body: t('social.community.publicBody') },
            { value: 'private', icon: 'lock-closed', title: t('social.community.private'), body: t('social.community.privateBody') },
          ]}
        />
      </Field>
      <Field label={t('social.community.joinPolicy')} error={errors.joinPolicy}>
        <ChoiceCards
          value={joinPolicy}
          onChange={setJoinPolicy}
          options={[
            { value: 'open', icon: 'enter-outline', title: t('social.community.open'), body: t('social.community.openBody') },
            { value: 'approval', icon: 'shield-checkmark-outline', title: t('social.community.approval'), body: t('social.community.approvalBody') },
          ]}
        />
      </Field>
      {guard}
      {confetti}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
});
