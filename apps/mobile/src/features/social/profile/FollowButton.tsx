import { useState } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import type { FollowState } from '@irl/shared';
import { api } from '@/api/client';
import { requireSignIn } from '@/auth/gate';
import { session } from '@/auth/session';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { haptics } from '@/util/haptics';
import { failToast } from '../kit/errors';
import { useConfirm } from '../kit/actions';

/** Follow, requested or following: optimistic, confirmed before unfollowing, rolled back on failure. */
export function FollowButton({ userId, name, following, followedBy, restricted, size = 'md', style, testID }: { userId: string; name: string; following: FollowState; followedBy?: boolean; restricted?: boolean; size?: 'md' | 'lg'; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const [state, setState] = useState(following);
  const [server, setServer] = useState(following);
  // A refreshed profile is the source of truth.
  if (server !== following) {
    setServer(following);
    setState(following);
  }
  const { ask, dialog } = useConfirm();

  const toggle = useMutation({
    mutationFn: async (follow: boolean): Promise<FollowState> => {
      if (!follow) {
        await api.users.unfollow(userId);
        return 'none';
      }
      const result = (await api.users.follow(userId)) as unknown as { following?: FollowState } | undefined;
      return result?.following ?? 'accepted';
    },
    onMutate: (follow) => {
      const previous = state;
      setState(follow ? (restricted ? 'pending' : 'accepted') : 'none');
      return { previous };
    },
    onSuccess: (next, follow) => {
      setState(next);
      if (follow) haptics.success();
      void client.invalidateQueries({ queryKey: ['profile'] });
      void client.invalidateQueries({ queryKey: ['people'] });
      void session.refreshUser();
    },
    onError: (error, follow, context) => {
      if (context) setState(context.previous);
      failToast(error, () => toggle.mutate(follow));
    },
  });

  const press = () =>
    requireSignIn('follow', () => {
      if (state === 'accepted') {
        ask({ title: t('social.profile.unfollowTitle', { name }), confirmLabel: t('social.profile.unfollow'), destructive: true, onConfirm: () => toggle.mutate(false) });
      } else toggle.mutate(state === 'none');
    });

  const label = state === 'accepted' ? t('social.profile.following') : state === 'pending' ? t('social.profile.requested') : followedBy ? t('social.profile.followBack') : t('social.profile.follow');
  return (
    <Animated.View layout={LinearTransition.springify()} style={style}>
      <Animated.View key={state} entering={FadeIn.duration(160)}>
        <Button
          testID={testID}
          size={size}
          label={label}
          variant={state === 'none' ? 'primary' : 'secondary'}
          icon={state === 'accepted' ? 'checkmark' : state === 'pending' ? 'time-outline' : undefined}
          onPress={press}
          style={styles.button}
        />
      </Animated.View>
      {dialog}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ button: { alignSelf: 'stretch' } });
