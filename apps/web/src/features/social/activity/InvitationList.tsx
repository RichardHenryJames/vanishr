'use client';

import type { Invitation } from '@irl/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Users, Vote } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { haptic } from '@/components/motion/haptics';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { timeAgo } from '@/lib/dates';
import { routes } from '@/lib/routes';
import { useApiErrorText } from '../lib/errors';

function subjectOf(invitation: Invitation): { title: string; href: string | null } {
  if (invitation.plan) return { title: invitation.plan.title, href: routes.plan(invitation.plan.id) };
  if (invitation.event) return { title: invitation.event.title, href: routes.event(invitation.event.citySlug, invitation.event.slug) };
  if (invitation.community) return { title: invitation.community.name, href: routes.community(invitation.community.citySlug, invitation.community.slug) };
  return { title: '', href: null };
}

const ICONS = { plan: Vote, event: CalendarDays, community: Users } as const;

function InvitationRow({ invitation }: { invitation: Invitation }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const [status, setStatus] = useState(invitation.status);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const subject = subjectOf(invitation);
  const Icon = ICONS[invitation.kind];
  const heading =
    invitation.kind === 'plan'
      ? t('social.activity.invitedPlan', { name: invitation.inviter.displayName })
      : invitation.kind === 'event'
        ? t('social.activity.invitedEvent', { name: invitation.inviter.displayName })
        : t('social.activity.invitedCommunity', { name: invitation.inviter.displayName });

  const answer = async (accept: boolean) => {
    setBusy(accept ? 'accept' : 'decline');
    try {
      if (accept) {
        await browserApi().invitations.accept(invitation.id);
        haptic('success');
        if (invitation.kind === 'plan') track('plan_joined', { entityType: 'plan', entityId: invitation.plan?.id });
        if (invitation.kind === 'community') track('community_joined', { entityType: 'community', entityId: invitation.community?.id });
      } else {
        await browserApi().invitations.decline(invitation.id);
      }
      setStatus(accept ? 'accepted' : 'declined');
      void client.invalidateQueries({ queryKey: ['my-plans'] });
      void client.invalidateQueries({ queryKey: ['invitations'] });
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className="flex gap-3 rounded-card bg-raised p-3 shadow-card">
      <span className="relative h-fit shrink-0">
        <Avatar user={invitation.inviter} size={48} />
        <span className="absolute -bottom-1 -end-1 flex h-6 w-6 items-center justify-center rounded-full bg-violet text-on-dark ring-2 ring-raised">
          <Icon size={12} aria-hidden="true" />
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-secondary text-fg-2">{heading}</p>
        <p className="truncate text-body font-extrabold">
          {subject.href ? (
            <Link href={subject.href} className="hover:underline">
              {subject.title}
            </Link>
          ) : (
            subject.title
          )}
        </p>
        {invitation.message ? <p className="mt-0.5 line-clamp-2 text-secondary">“{invitation.message}”</p> : null}
        <time dateTime={invitation.createdAt} suppressHydrationWarning className="text-caption text-fg-3">
          {timeAgo(invitation.createdAt, locale, 'Asia/Kolkata')}
        </time>
        <div className="mt-2 flex flex-wrap gap-2">
          {status === 'pending' ? (
            <>
              <Button size="sm" loading={busy === 'accept'} disabled={busy !== null} onClick={() => void answer(true)}>
                {t('social.activity.accept')}
              </Button>
              <Button size="sm" variant="secondary" loading={busy === 'decline'} disabled={busy !== null} onClick={() => void answer(false)}>
                {t('social.activity.decline')}
              </Button>
            </>
          ) : (
            <Badge tone={status === 'accepted' ? 'success' : 'neutral'} className="pop">
              {t(`social.activity.${status}`)}
            </Badge>
          )}
        </div>
      </div>
    </article>
  );
}

export function InvitationList({ initial }: { initial: Invitation[] }) {
  return (
    <ul className="stagger flex flex-col gap-2">
      {initial.map((invitation) => (
        <li key={invitation.id}>
          <InvitationRow invitation={invitation} />
        </li>
      ))}
    </ul>
  );
}
