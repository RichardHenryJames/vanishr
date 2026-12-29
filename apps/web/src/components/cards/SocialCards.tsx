'use client';

import { formatEventWhen, type CommunitySummary, type PlanSummary, type UserSummary } from '@irl/shared';
import { Lock, Users, Vote } from 'lucide-react';
import type { ReactNode } from 'react';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { routes } from '@/lib/routes';

function LinkOrText({ href, id, label, children, className }: { href: string | null; id: string; label: string; children: ReactNode; className?: string }) {
  return href ? (
    <TransitionLink href={href} sharedId={id} className={cn('stretched focus-visible:outline-offset-4', className)} aria-label={label}>
      {children}
    </TransitionLink>
  ) : (
    <>{children}</>
  );
}

export function CommunityCard({ community, className }: { community: CommunitySummary; className?: string }) {
  const { t, tn } = useI18n();
  const href = routes.community(community.citySlug, community.slug);
  return (
    <article data-vt-card className={cn('press-within relative flex h-full flex-col overflow-hidden rounded-card bg-raised shadow-card', className)}>
      <Img
        image={community.cover}
        sizes="(min-width: 1024px) 300px, 72vw"
        ratio={16 / 9}
        vtCover
        fallback={<PlaceArt seed={community.id} icon={community.category?.icon} color={community.category?.color} className="absolute inset-0" />}
      >
        <div className="absolute start-2 top-2 flex flex-wrap gap-1.5">
          {community.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
          {community.visibility === 'private' ? <Badge tone="inverse" icon={<Lock size={11} aria-hidden="true" />}>{t('cards.privateCommunity')}</Badge> : null}
        </div>
      </Img>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="line-clamp-1 text-event-title">
          <LinkOrText href={href} id={community.id} label={t('cards.viewCommunity', { title: community.name })}>
            {community.name}
          </LinkOrText>
        </h3>
        {community.description ? <p className="line-clamp-2 text-secondary text-fg-2">{community.description}</p> : null}
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="flex min-w-0 items-center gap-2 text-caption font-bold text-fg-2">
            <AvatarStack users={community.memberSample} total={community.memberCount} max={3} size={22} />
            <Users size={13} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{tn('cards.members', community.memberCount)}</span>
          </span>
          {community.joinPolicy === 'approval' ? <Badge>{t('cards.joinByApproval')}</Badge> : null}
        </div>
      </div>
    </article>
  );
}

/** Status chip that morphs colour between Voting, Finalized and Cancelled. */
function PlanStatus({ status }: { status: PlanSummary['status'] }) {
  const { t } = useI18n();
  const tone = status === 'voting' ? 'violet' : status === 'finalized' ? 'success' : status === 'cancelled' ? 'danger' : 'neutral';
  return (
    <Badge tone={tone} className="transition-colors duration-300" icon={status === 'voting' ? <Vote size={12} aria-hidden="true" /> : undefined}>
      {t(`cards.planStatus.${status}`)}
    </Badge>
  );
}

export function PlanCard({ plan, className, timezone = 'Asia/Kolkata' }: { plan: PlanSummary; className?: string; timezone?: string }) {
  const { locale, t, tn } = useI18n();
  const when = plan.timeLabel ?? (plan.startsAt ? formatEventWhen(plan.startsAt, plan.timeZone ?? timezone, locale) : null);
  const href = routes.plan(plan.id);
  return (
    <article data-vt-card className={cn('press-within relative flex h-full flex-col gap-3 overflow-hidden rounded-card bg-raised p-4 shadow-card', className)}>
      <div className="flex items-start justify-between gap-3">
        <PlanStatus status={plan.status} />
        <span className="text-caption font-bold text-fg-2">{tn('cards.planOptions', plan.optionCount)}</span>
      </div>
      <div className="min-w-0">
        <h3 className="line-clamp-2 text-event-title">
          <LinkOrText href={href} id={plan.id} label={t('cards.viewPlan', { title: plan.title })}>
            {plan.title}
          </LinkOrText>
        </h3>
        {when ? <p className="mt-0.5 text-secondary text-fg-2">{when}</p> : null}
      </div>
      <div className="mt-auto flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-caption font-bold text-fg-2">
          <Avatar user={plan.host} size={24} />
          <span className="truncate">{t('cards.hostedBy', { name: plan.host.displayName })}</span>
        </span>
        <span className="shrink-0 text-caption font-bold text-fg-2">{tn('cards.planMembers', plan.memberCount)}</span>
      </div>
    </article>
  );
}

export function UserRow({ user, ring, action, subtitle, className }: { user: UserSummary; ring?: 'friend'; action?: ReactNode; subtitle?: string; className?: string }) {
  const { t } = useI18n();
  const href = routes.user(user.username);
  return (
    <div className={cn('relative flex min-h-14 items-center gap-3 rounded-control py-1.5', className)}>
      <Avatar user={user} size={40} ring={ring ?? 'none'} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-body font-bold leading-tight">
          {href ? (
            <TransitionLink href={href} className="stretched" aria-label={t('cards.viewProfile', { name: user.displayName })}>
              {user.displayName}
            </TransitionLink>
          ) : (
            user.displayName
          )}
        </p>
        <p className="truncate text-caption text-fg-2">{subtitle ?? `@${user.username}`}</p>
      </div>
      {action ? <div className="relative z-10 shrink-0">{action}</div> : null}
    </div>
  );
}
