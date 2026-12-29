import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { radius, space, type Me, type Visibility3 } from '@irl/shared';
import { api } from '@/api/client';
import { session, useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { Avatar } from '@/ui/Avatar';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { failToast, fieldErrors } from '@/features/social/kit/errors';
import { goBack } from '@/features/social/kit/nav';
import { ChoiceCards, Field, FormScreen } from '@/features/social/kit/form';
import { useImageUpload } from '@/features/social/kit/ImageField';
import { SignedOut } from '@/features/social/kit/states';
import { useDiscardGuard } from '@/features/social/kit/actions';

export default function EditProfile() {
  const { status, user } = useSession();
  const { t } = useT();
  if (status !== 'signedIn' || !user) {
    return (
      <Screen title={t('social.profile.edit')} back>
        <SignedOut />
      </Screen>
    );
  }
  return <EditForm me={user} />;
}

function initialValues(me: Me) {
  return {
    displayName: me.displayName,
    username: me.username,
    bio: me.profile.bio ?? '',
    website: me.profile.website ?? '',
    instagramHandle: me.profile.instagramHandle ?? '',
    visibility: me.profile.visibility,
    activityVisibility: me.profile.activityVisibility,
    goingVisibility: me.profile.goingVisibility,
    showAttended: me.profile.showAttended,
  };
}

function AudienceField({ label, value, onChange, profile }: { label: string; value: Visibility3; onChange: (v: Visibility3) => void; profile?: boolean }) {
  const { t } = useT();
  return (
    <Field label={label}>
      <ChoiceCards
        value={value}
        onChange={onChange}
        options={[
          { value: 'public', icon: 'globe-outline', title: t('visibility.public'), body: t('visibility.publicBody') },
          { value: 'followers', icon: 'people', title: t(profile ? 'visibility.profileFollowers' : 'visibility.followers'), body: t(profile ? 'visibility.profileFollowersBody' : 'visibility.followersBody') },
          { value: 'private', icon: 'lock-closed', title: t('visibility.private'), body: t('visibility.privateBody') },
        ]}
      />
    </Field>
  );
}

function EditForm({ me }: { me: Me }) {
  const { colors } = useTheme();
  const { t } = useT();
  const client = useQueryClient();
  const [initial] = useState(() => initialValues(me));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const avatar = useImageUpload(me.avatar, { aspect: [1, 1], maxSide: 640 });
  const avatarChanged = (avatar.image?.id ?? null) !== (me.avatar?.id ?? null);
  const changed = (Object.keys(values) as (keyof typeof values)[]).filter((k) => values[k] !== initial[k]);
  const dirty = changed.length > 0 || avatarChanged;
  const { guard, release } = useDiscardGuard(dirty);

  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };

  const save = useMutation({
    mutationFn: () => {
      const patch: Parameters<typeof api.me.update>[0] = {};
      for (const key of changed) {
        const value = values[key];
        if (key === 'bio' || key === 'website' || key === 'instagramHandle') patch[key] = (value as string).trim() || null;
        else if (key === 'displayName' || key === 'username') patch[key] = (value as string).trim();
        else Object.assign(patch, { [key]: value });
      }
      if (avatarChanged) patch.avatarImageId = avatar.image?.id ?? null;
      return api.me.update(patch);
    },
    onSuccess: (updated) => {
      release();
      session.adoptUser(updated);
      void client.invalidateQueries({ queryKey: ['profile'] });
      haptics.success();
      showToast({ message: t('social.profile.savedToast'), icon: 'checkmark-circle' });
      goBack('/profile');
    },
    onError: (error) => {
      const fields = fieldErrors(error);
      if (Object.keys(fields).length) {
        setErrors(fields);
        haptics.error();
        return;
      }
      failToast(error, () => save.mutate());
    },
  });

  const submit = () => {
    const found: Record<string, string> = {};
    const name = values.displayName.trim();
    if (!name || name.length > 60) found.displayName = t('social.profile.errName');
    if (values.username !== initial.username && !/^[a-z0-9_.]{3,30}$/.test(values.username)) found.username = t('social.profile.errUsername');
    if (values.website.trim() && !/^https:\/\/\S+\.\S+/.test(values.website.trim())) found.website = t('social.common.invalidUrl');
    setErrors(found);
    if (Object.keys(found).length) {
      haptics.error();
      return;
    }
    if (avatar.busy) {
      showToast({ message: t('social.common.uploading'), icon: 'cloud-upload-outline' });
      return;
    }
    if (!dirty) {
      goBack('/profile');
      return;
    }
    save.mutate();
  };

  const uri = avatar.preview ?? avatar.image?.urls.md ?? null;

  return (
    <FormScreen testID="edit-profile" title={t('social.profile.edit')} footer={<Button testID="profile-save" label={t('social.profile.save')} loading={save.isPending} onPress={submit} />}>
      <View style={styles.avatarWrap}>
        <PressableScale testID="avatar-change" onPress={avatar.error ? avatar.retry : avatar.choose} accessibilityLabel={t('social.common.changePhoto')} accessibilityState={{ busy: avatar.busy }}>
          {uri ? (
            <Image source={{ uri }} style={styles.avatar} contentFit="cover" transition={200} />
          ) : (
            <Avatar user={{ ...me, avatar: null }} size={112} />
          )}
          {avatar.busy ? (
            <View style={[styles.avatar, styles.overlay, { backgroundColor: colors.overlay }]}>
              <ActivityIndicator color={colors.textOnDark} />
            </View>
          ) : null}
          <View style={[styles.camera, { backgroundColor: colors.accent, borderColor: colors.background }]}>
            <Icon name="camera" size={18} color={colors.textOnAccent} />
          </View>
        </PressableScale>
        <Text variant="meta" tone="violet">
          {t('social.common.changePhoto')}
        </Text>
        {uri ? (
          <Button label={t('social.common.removePhoto')} variant="ghost" size="md" onPress={avatar.remove} />
        ) : null}
        {avatar.error ? (
          <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
            {avatar.error}
          </Text>
        ) : null}
      </View>
      <TextField testID="edit-name" label={t('social.profile.name')} value={values.displayName} maxLength={60} onChangeText={(v) => set('displayName', v)} error={errors.displayName} />
      <Field hint={t('social.profile.usernameHint')}>
        <TextField
          testID="edit-username"
          label={t('social.profile.username')}
          value={values.username}
          maxLength={30}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(v) => set('username', v.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
          error={errors.username}
        />
      </Field>
      <TextField
        label={t('social.profile.bio')}
        placeholder={t('social.profile.bioPlaceholder')}
        value={values.bio}
        maxLength={280}
        multiline
        inputStyle={styles.multiline}
        onChangeText={(v) => set('bio', v)}
        error={errors.bio}
      />
      <TextField label={t('social.profile.website')} placeholder="https://" value={values.website} autoCapitalize="none" keyboardType="url" maxLength={200} onChangeText={(v) => set('website', v)} error={errors.website} />
      <TextField label={t('social.profile.instagram')} placeholder="@" value={values.instagramHandle} autoCapitalize="none" autoCorrect={false} maxLength={40} onChangeText={(v) => set('instagramHandle', v)} error={errors.instagramHandle} />
      <AudienceField profile label={t('social.profile.whoProfile')} value={values.visibility} onChange={(v) => set('visibility', v)} />
      <AudienceField label={t('social.profile.whoActivity')} value={values.activityVisibility} onChange={(v) => set('activityVisibility', v)} />
      <AudienceField label={t('social.profile.whoGoing')} value={values.goingVisibility} onChange={(v) => set('goingVisibility', v)} />
      <View style={[styles.switchRow, { backgroundColor: colors.surfaceRaised }]}>
        <Text variant="bodyStrong" style={styles.flex}>
          {t('social.profile.showAttended')}
        </Text>
        <Switch label={t('social.profile.showAttended')} value={values.showAttended} onValueChange={(v) => set('showAttended', v)} />
      </View>
      {guard}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  avatarWrap: { alignItems: 'center', gap: space[1], paddingTop: space[2] },
  avatar: { width: 112, height: 112, borderRadius: 56 },
  overlay: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  camera: { position: 'absolute', right: 0, bottom: 0, width: 36, height: 36, borderRadius: 18, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, paddingHorizontal: space[4], minHeight: 64 },
});
