'use client';

import type { FollowState } from '@irl/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Clock, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useAuthGate } from '@/components/auth/AuthGate';
import { haptic } from '@/components/motion/haptics';
import { Button, type ButtonSize } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { socialApi } from '../lib/api';
import { useApiErrorText } from '../lib/errors';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface FollowButtonProps {
  userId: string;
  name: string;
  initial: FollowState;
  followsYou?: boolean;
  /** Private accounts approve followers, so the optimistic state is "Requested". */
  needsApproval?: boolean;
  size?: ButtonSize;
  onChange?: (state: FollowState) => void;
}

/** Follow, Requested (tap to cancel) or Following (tap to unfollow), changing instantly and rolling back if refused. */
export function FollowButton({ userId, name, initial, followsYou, needsApproval, size = 'md', onChange }: FollowButtonProps) {
  const { t } = useI18n();
  const gate = useAuthGate();
  const toast = useToast();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const update = (next: FollowState) => {
    setState(next);
    onChange?.(next);
  };

  const follow = async () => {
    if (!gate.require(t('auth.reasonGeneric'))) return;
    const before = state;
    update(needsApproval ? 'pending' : 'accepted');
    haptic('success');
    setBusy(true);
    try {
      update((await socialApi.follow(userId)).following);
      void client.invalidateQueries({ queryKey: ['invite-people'] });
    } catch (e) {
      update(before);
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const unfollow = async () => {
    const before = state;
    update('none');
    setBusy(true);
    try {
      await browserApi().users.unfollow(userId);
      void client.invalidateQueries({ queryKey: ['invite-people'] });
    } catch (e) {
      update(before);
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {state === 'none' ? (
        <Button size={size} loading={busy} onClick={() => void follow()} leading={<UserPlus size={18} aria-hidden="true" />}>
          {followsYou ? t('social.profile.followBack') : t('social.profile.follow')}
        </Button>
      ) : state === 'pending' ? (
        <Button size={size} variant="secondary" disabled={busy} onClick={() => void unfollow()} aria-label={`${t('social.profile.requested')}. ${t('social.profile.cancelRequest')}`} leading={<Clock size={18} aria-hidden="true" />}>
          {t('social.profile.requested')}
        </Button>
      ) : (
        <Button size={size} variant="secondary" disabled={busy} onClick={() => setConfirm(true)} aria-pressed leading={<Check size={18} aria-hidden="true" className="pop" />}>
          {t('social.profile.following')}
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('social.profile.unfollowTitle', { name })}
        confirmLabel={t('social.profile.unfollow')}
        onConfirm={unfollow}
      />
    </>
  );
}
