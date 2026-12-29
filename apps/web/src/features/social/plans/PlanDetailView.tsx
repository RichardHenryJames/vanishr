'use client';

import { userPath, type PlanDetail, type PlanOption, type PlanOptionInput, type UserSummary } from '@irl/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, CheckCircle2, Clock, Flag, Link2, LogOut, Pencil, PencilLine, Plus, RefreshCw, Trophy, UserPlus, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { haptic } from '@/components/motion/haptics';
import { UserRow } from '@/components/cards/SocialCards';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { Badge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Field, TextInput } from '@/components/ui/Form';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { dayPhrase, timeAgo, todayKey } from '@/lib/dates';
import { ChatThread } from '../chat/ChatThread';
import { useApiErrorText } from '../lib/errors';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Confetti } from '../ui/Confetti';
import { EntityPickerSheet, type Picked } from '../ui/EntitySearch';
import { BackLink } from '../ui/Layout';
import { Menu, type MenuItem } from '../ui/Menu';
import { PeoplePicker } from '../ui/PeoplePicker';
import { useReport } from '../ui/ReportDialog';
import { useShare } from '../ui/share';
import { TextArea } from '../ui/TextArea';
import { leaders, planIcs, planTimezone, planWhen, withVotes } from './logic';
import { OptionCard, OptionCover, optionHref } from './OptionCard';
import { PlanEditDialog } from './PlanEditDialog';

const MAX_OPTIONS = 8;

export const planKey = (id: string) => ['plan', id] as const;

/** Confetti the first time this device sees the plan decided. */
function CelebrateOnce({ id }: { id: string }) {
  const [show] = useState(() => {
    try {
      return !localStorage.getItem(`irl_confetti_${id}`);
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(`irl_confetti_${id}`, '1');
    } catch {
      // Without storage the confetti may play again next visit; harmless.
    }
  }, [id]);
  return show ? <Confetti /> : null;
}

function StatusChip({ status }: { status: PlanDetail['status'] }) {
  const { t } = useI18n();
  const tone = status === 'voting' ? 'violet' : status === 'finalized' ? 'success' : status === 'cancelled' ? 'danger' : 'neutral';
  return (
    <Badge key={status} tone={tone} className="pop px-3 py-1 text-meta">
      {t(`cards.planStatus.${status}`)}
    </Badge>
  );
}

function PlanChat({ planId, title }: { planId: string; title: string }) {
  const { t } = useI18n();
  const conversation = useQuery({ queryKey: ['plan-conversation', planId], queryFn: () => browserApi().plans.conversation(planId), staleTime: 5 * 60_000 });
  return (
    <section aria-label={t('social.plans.chat')}>
      <SectionHeader title={t('social.plans.chat')} />
      <div className="overflow-hidden rounded-xl bg-raised shadow-card">
        {conversation.data ? (
          <ChatThread conversationId={conversation.data.id} title={title} canModerate={conversation.data.canModerate} className="h-[min(65dvh,520px)]" />
        ) : conversation.isError ? (
          <ErrorState compact onRetry={() => void conversation.refetch()} />
        ) : (
          <div className="skeleton h-64" />
        )}
      </div>
    </section>
  );
}

function IdeaDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (option: PlanOptionInput) => Promise<unknown> }) {
  const { t } = useI18n();
  const errorText = useApiErrorText();
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (title.trim().length < 2) return setError(t('social.planForm.errorOption'));
    setBusy(true);
    try {
      await onAdd({ title: title.trim(), note: note.trim() || null });
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('social.planForm.addIdea')}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            {t('social.common.add')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-3"
      >
        <Field label={t('social.planForm.optionName')} error={error}>
          <TextInput value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t('social.planForm.optionNote')}>
          <TextArea value={note} rows={2} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

function FinalizeDialog({ plan, onClose, onFinalize }: { plan: PlanDetail; onClose: () => void; onFinalize: (optionId: string) => Promise<unknown> }) {
  const { t, tn } = useI18n();
  const top = leaders(plan.options);
  const [choice, setChoice] = useState<string | null>(top[0] ?? plan.options[0]?.id ?? null);
  const picked = plan.options.find((o) => o.id === choice);
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={t('social.plans.finalizeTitle')}
      body={t('social.plans.finalizeBody')}
      confirmLabel={picked ? t('social.plans.finalizeConfirm', { title: picked.title }) : t('social.plans.finalize')}
      disabled={!choice}
      onConfirm={() => onFinalize(choice!)}
    >
      <div role="radiogroup" aria-label={t('social.plans.pickWinner')} className="flex max-h-72 flex-col gap-2 overflow-y-auto">
        {plan.options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={choice === option.id}
            onClick={() => setChoice(option.id)}
            className={cn('press flex min-h-14 items-center gap-3 rounded-card border-2 p-2 text-start', choice === option.id ? 'border-fg bg-accent-soft' : 'border-line')}
          >
            <OptionCover option={option} className="w-12 shrink-0 rounded-control" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-extrabold">{option.title}</span>
              <span className="block text-caption text-fg-2">{tn('social.plans.votes', option.votes)}</span>
            </span>
          </button>
        ))}
      </div>
    </ConfirmDialog>
  );
}

function Decided({ plan, option, when, onCalendar }: { plan: PlanDetail; option: PlanOption; when: string | null; onCalendar: (() => void) | null }) {
  const { t } = useI18n();
  const href = optionHref(option);
  return (
    <section aria-live="polite" className="reveal overflow-hidden rounded-xl bg-inverse p-5 text-inverse-fg shadow-raised sm:p-6">
      <p className="flex items-center gap-2 text-headline">
        <Trophy size={28} aria-hidden="true" className="pop text-accent" />
        {t('social.plans.decided')}
      </p>
      <div className="mt-4 flex items-center gap-4">
        <OptionCover option={option} className="w-20 shrink-0 rounded-card" />
        <div className="min-w-0">
          <p className="text-subsection">{option.title}</p>
          {when ? <p className="text-secondary opacity-80">{when}</p> : null}
        </div>
      </div>
      <p className="mt-3 text-body opacity-90">{t('social.plans.decidedBody', { title: option.title })}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {href ? <LinkButton href={href}>{option.event ? t('social.plans.openEvent') : t('social.plans.openPlace')}</LinkButton> : null}
        {onCalendar ? (
          <Button variant="secondary" onClick={onCalendar} leading={<CalendarPlus size={18} aria-hidden="true" />}>
            {t('social.plans.calendar')}
          </Button>
        ) : null}
      </div>
      <p className="sr-only">{plan.title}</p>
    </section>
  );
}

export function PlanDetailView({ initial, openInvite }: { initial: PlanDetail; openInvite?: boolean }) {
  const { t, locale } = useI18n();
  const { user } = useSession();
  const { meta, city } = useMeta();
  const router = useRouter();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useApiErrorText();
  const { share, copy } = useShare();
  const { report, dialog: reportDialog } = useReport();
  const [now] = useState(() => Date.now());
  const [invite, setInvite] = useState(Boolean(openInvite));
  const [adding, setAdding] = useState(false);
  const [idea, setIdea] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<'cancel' | 'leave' | 'reset' | null>(null);
  const [removing, setRemoving] = useState<PlanOption | null>(null);

  const key = planKey(initial.id);
  const query = useQuery({
    queryKey: key,
    queryFn: () => browserApi().plans.get(initial.id),
    initialData: initial,
    refetchInterval: (q) => (q.state.data?.status === 'voting' ? 8000 : 30_000),
    staleTime: 5000,
  });
  const plan = query.data;
  const setPlan = (next: PlanDetail) => client.setQueryData(key, next);

  const isHost = plan.me?.role === 'host' && plan.me.status === 'joined';
  const joined = plan.me?.status === 'joined';
  const invited = plan.me?.status === 'invited';
  const open = plan.status === 'voting' || plan.status === 'finalized';
  const votingClosed = plan.status === 'voting' && plan.votingClosesAt !== null && Date.parse(plan.votingClosesAt) <= now;
  const canVote = joined && plan.status === 'voting' && !votingClosed;
  const timezone = planTimezone(plan, meta.cities, city.timezone);
  const when = planWhen(plan, timezone, locale);
  const top = leaders(plan.options);
  const members = plan.members.filter((m) => m.status === 'joined');
  const invitedPeople = plan.members.filter((m) => m.status === 'invited');
  const chosen = plan.options.find((o) => o.id === plan.chosenOptionId) ?? null;
  const canInvite = joined && open && (plan.joinPolicy === 'link' || isHost);

  const voteKey = ['plan-vote', plan.id];
  const vote = useMutation<PlanDetail, Error, string[], { before?: PlanDetail }>({
    mutationKey: voteKey,
    scope: { id: `plan-vote-${plan.id}` },
    mutationFn: (ids) => browserApi().plans.vote(plan.id, ids),
    onMutate: async (ids) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<PlanDetail>(key);
      if (before && user) client.setQueryData(key, withVotes(before, ids, user));
      return { before };
    },
    onError: (error, ids, context) => {
      if (context?.before) client.setQueryData(key, context.before);
      haptic('warning');
      toast({ tone: 'error', title: `${t('social.plans.voteError')} ${errorText(error)}`, action: { label: t('common.retry'), onClick: () => vote.mutate(ids) } });
      void query.refetch();
    },
    onSuccess: (result) => {
      // A later tap may still be on its way; only the last answer replaces the optimistic picture.
      if (client.isMutating({ mutationKey: voteKey }) === 1) setPlan(result);
      track('plan_voted', { entityType: 'plan', entityId: plan.id });
    },
  });

  const toggleVote = (option: PlanOption) => {
    const current = client.getQueryData<PlanDetail>(key) ?? plan;
    const mine = current.options.filter((o) => o.votedByMe).map((o) => o.id);
    haptic(mine.includes(option.id) ? 'light' : 'medium');
    vote.mutate(mine.includes(option.id) ? mine.filter((id) => id !== option.id) : [...mine, option.id]);
  };

  const addOption = async (option: PlanOptionInput) => setPlan(await browserApi().plans.addOption(plan.id, option));
  const addPicked = async (picked: Picked) => {
    setAdding(false);
    try {
      await addOption(picked.type === 'event' ? { title: picked.event.title.slice(0, 100), eventId: picked.event.id } : { title: picked.venue.name.slice(0, 100), venueId: picked.venue.id });
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    }
  };

  const invitations = useQuery({ queryKey: ['invitations'], queryFn: () => browserApi().me.invitations(), enabled: invited });
  const invitation = invitations.data?.items.find((i) => i.kind === 'plan' && i.plan?.id === plan.id && i.status === 'pending');
  const [answering, setAnswering] = useState<'accept' | 'decline' | null>(null);
  const answer = async (accept: boolean) => {
    if (!invitation) return;
    setAnswering(accept ? 'accept' : 'decline');
    try {
      if (accept) {
        await browserApi().invitations.accept(invitation.id);
        track('plan_joined', { entityType: 'plan', entityId: plan.id });
        haptic('success');
        toast({ tone: 'success', title: t('social.plans.joined') });
        await query.refetch();
      } else {
        await browserApi().invitations.decline(invitation.id);
        toast({ tone: 'info', title: t('social.plans.declined') });
        router.push('/plans');
      }
      void client.invalidateQueries({ queryKey: ['invitations'] });
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setAnswering(null);
    }
  };

  const shareLink = () => plan.shareUrl && share({ title: plan.title, text: t('social.plans.shareText', { title: plan.title }), url: plan.shareUrl });

  const calendar =
    chosen && plan.startsAt
      ? () => {
          const where = chosen.venue?.name ?? chosen.event?.venue?.name ?? chosen.event?.locationName ?? '';
          const blob = new Blob([planIcs({ id: plan.id, title: plan.title, startsAt: plan.startsAt!, endsAt: plan.endsAt }, where, `${location.origin}/plans/${plan.id}`)], { type: 'text/calendar' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'irl-plan.ics';
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      : null;

  const menu: MenuItem[] = [];
  if (isHost && plan.status === 'voting') menu.push({ id: 'edit', label: t('social.plans.edit'), icon: Pencil, onSelect: () => setEditing(true) });
  if (isHost && open && plan.joinPolicy === 'link') menu.push({ id: 'reset', label: t('social.plans.resetLink'), icon: RefreshCw, onSelect: () => setConfirm('reset') });
  if (isHost && plan.status === 'finalized' && (!plan.startsAt || Date.parse(plan.startsAt) <= now))
    menu.push({
      id: 'complete',
      label: t('social.plans.complete'),
      icon: CheckCircle2,
      onSelect: () =>
        void browserApi()
          .plans.complete(plan.id)
          .then((next) => {
            setPlan(next);
            toast({ tone: 'success', title: t('social.plans.completed') });
          })
          .catch((e: unknown) => toast({ tone: 'error', title: errorText(e) })),
    });
  if (isHost && open) menu.push({ id: 'cancel', label: t('social.plans.cancelPlan'), icon: XCircle, danger: true, onSelect: () => setConfirm('cancel') });
  if (joined && (!isHost || members.length === 1)) menu.push({ id: 'leave', label: t('social.plans.leave'), icon: LogOut, danger: true, onSelect: () => setConfirm('leave') });
  if (!isHost) menu.push({ id: 'report', label: t('social.report.action'), icon: Flag, onSelect: () => report({ type: 'plan', id: plan.id }) });

  const closesAt = plan.votingClosesAt
    ? `${dayPhrase(todayKey(timezone, new Date(plan.votingClosesAt)), timezone, locale, { today: t('time.today'), tomorrow: t('time.tomorrow') })}, ${new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(plan.votingClosesAt))}`
    : null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      {plan.status === 'finalized' && joined ? <CelebrateOnce id={plan.id} /> : null}
      <header>
        <BackLink href="/plans">{t('social.plans.title')}</BackLink>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <StatusChip status={plan.status} />
            <h1 className="mt-2 text-headline md:text-display">{plan.title}</h1>
          </div>
          <Menu items={menu} label={t('social.common.moreOptions')} surface="raised" />
        </div>
        <p className="mt-2 flex items-center gap-2 text-body font-bold">
          <Clock size={18} aria-hidden="true" />
          <span suppressHydrationWarning>{when ?? t('social.plans.whenTbd')}</span>
        </p>
        {plan.description ? <p className="mt-2 whitespace-pre-wrap text-body text-fg-2">{plan.description}</p> : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Link href={userPath(plan.host.username)} className="flex min-h-11 items-center gap-2 text-secondary font-bold text-fg-2 hover:text-fg">
            <AvatarStack users={members.map((m) => m.user)} total={plan.memberCount} max={4} size={32} />
            <span>{t('social.plans.hostedBy', { name: plan.host.displayName })}</span>
          </Link>
          <div className="flex flex-wrap gap-2">
            {canInvite ? (
              <Button variant="secondary" onClick={() => setInvite(true)} leading={<UserPlus size={18} aria-hidden="true" />}>
                {t('social.plans.invite')}
              </Button>
            ) : null}
            {joined && open && plan.joinPolicy === 'link' && plan.shareUrl ? (
              <Button onClick={() => void shareLink()} leading={<Link2 size={18} aria-hidden="true" />}>
                {t('social.plans.shareLink')}
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {invited ? (
        <section className="reveal rounded-xl bg-violet-soft p-4 sm:flex sm:items-center sm:gap-4">
          <p className="flex-1 text-body font-extrabold">{t('social.plans.inviteBanner', { name: plan.host.displayName })}</p>
          <div className="mt-3 flex gap-2 sm:mt-0">
            <Button onClick={() => void answer(true)} loading={answering === 'accept'} disabled={!invitation}>
              {t('social.plans.join')}
            </Button>
            <Button variant="secondary" onClick={() => void answer(false)} loading={answering === 'decline'} disabled={!invitation}>
              {t('social.plans.decline')}
            </Button>
          </div>
        </section>
      ) : null}

      {chosen && (plan.status === 'finalized' || plan.status === 'completed') ? <Decided plan={plan} option={chosen} when={when} onCalendar={plan.status === 'finalized' ? calendar : null} /> : null}
      {plan.status === 'cancelled' ? <p className="rounded-card bg-danger-soft p-4 text-body font-extrabold">{t('social.plans.cancelledBody')}</p> : null}
      {plan.status === 'completed' ? <p className="rounded-card bg-sunken p-4 text-body font-extrabold">{t('social.plans.completedBody')}</p> : null}

      <section aria-labelledby="plan-options">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 id="plan-options" className="text-section">
              {t('social.plans.options')}
            </h2>
            {plan.status === 'voting' ? (
              <p className="text-secondary text-fg-2" suppressHydrationWarning>
                {votingClosed
                  ? isHost
                    ? t('social.plans.votingClosedHost')
                    : t('social.plans.votingClosed', { name: plan.host.displayName })
                  : closesAt
                    ? t('social.plans.votingCloses', { when: closesAt })
                    : t('social.plans.votingOpen')}
              </p>
            ) : null}
          </div>
        </div>
        {plan.options.length === 0 ? (
          <EmptyState compact art="no-plans" title={t('social.plans.noOptions')} body={t('social.plans.noOptionsBody')} />
        ) : (
          <ul className="stagger flex flex-col gap-3">
            {plan.options.map((option) => (
              <OptionCard
                key={option.id}
                option={option}
                share={option.votes / Math.max(1, plan.memberCount)}
                voting={plan.status === 'voting'}
                leading={top.includes(option.id)}
                chosen={plan.chosenOptionId === option.id}
                onToggle={canVote ? () => toggleVote(option) : undefined}
                onRemove={plan.status === 'voting' && (isHost || (joined && !votingClosed && option.createdBy === user?.id)) ? () => setRemoving(option) : undefined}
              />
            ))}
          </ul>
        )}
        {joined && plan.status === 'voting' ? (
          plan.options.length < MAX_OPTIONS ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setAdding(true)} leading={<Plus size={18} aria-hidden="true" />}>
                {t('social.plans.addOption')}
              </Button>
              <Button variant="ghost" onClick={() => setIdea(true)} leading={<PencilLine size={18} aria-hidden="true" />}>
                {t('social.planForm.addIdea')}
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-caption text-fg-2">{t('social.plans.optionsFull', { max: MAX_OPTIONS })}</p>
          )
        ) : null}
        {isHost && plan.status === 'voting' && plan.options.length > 0 ? (
          <Button size="lg" full className="mt-4" onClick={() => setFinalizing(true)} leading={<Trophy size={20} aria-hidden="true" />}>
            {t('social.plans.finalize')}
          </Button>
        ) : null}
      </section>

      <section>
        <SectionHeader title={t('social.plans.members')} subtitle={t('social.plans.membersOf', { count: plan.memberCount, max: plan.maxMembers })} />
        <ul className="divide-y divide-line rounded-xl bg-raised px-3 shadow-card">
          {[...members, ...invitedPeople].map((member) => (
            <li key={member.user.id}>
              <UserRow
                user={member.user as UserSummary}
                subtitle={member.role === 'host' ? t('social.plans.host') : member.status === 'invited' ? t('social.plans.invited') : timeAgo(member.joinedAt, locale, timezone)}
                action={member.user.id === user?.id ? <Badge tone="accent">{t('social.common.you')}</Badge> : undefined}
              />
            </li>
          ))}
        </ul>
        {plan.joinPolicy === 'invited_only' && !isHost ? <p className="mt-2 text-caption text-fg-2">{t('social.plans.inviteOnlyHint')}</p> : null}
        {joined && open && plan.joinPolicy === 'link' && plan.shareUrl ? (
          <div className="mt-3 flex flex-col gap-2 rounded-card bg-sunken p-3 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-secondary text-fg-2">{t('social.plans.shareHint')}</p>
            <Button variant="secondary" size="sm" onClick={() => void copy(plan.shareUrl!)} leading={<Link2 size={14} aria-hidden="true" />}>
              {t('social.common.copyLink')}
            </Button>
          </div>
        ) : null}
      </section>

      {joined ? <PlanChat planId={plan.id} title={plan.title} /> : null}

      <PeoplePicker
        open={invite}
        onClose={() => setInvite(false)}
        exclude={plan.members.map((m) => m.user.id)}
        withNote
        invite={(ids, message) => browserApi().plans.invite(plan.id, ids, message)}
        onInvited={() => void query.refetch()}
      />
      <EntityPickerSheet
        open={adding}
        onClose={() => setAdding(false)}
        title={t('social.search.title')}
        citySlug={plan.city?.slug}
        exclude={plan.options.flatMap((o) => [o.event?.id, o.venue?.id]).filter((v): v is string => Boolean(v))}
        onPick={(picked) => void addPicked(picked)}
      />
      {idea ? <IdeaDialog onClose={() => setIdea(false)} onAdd={addOption} /> : null}
      {finalizing ? (
        <FinalizeDialog
          plan={plan}
          onClose={() => setFinalizing(false)}
          onFinalize={async (optionId) => {
            setPlan(await browserApi().plans.finalize(plan.id, optionId));
            haptic('success');
            toast({ tone: 'success', title: t('social.plans.finalized') });
          }}
        />
      ) : null}
      {editing ? <PlanEditDialog plan={plan} timezone={timezone} onClose={() => setEditing(false)} onSaved={setPlan} /> : null}
      <ConfirmDialog
        open={confirm === 'cancel'}
        onClose={() => setConfirm(null)}
        title={t('social.plans.cancelTitle')}
        body={t('social.plans.cancelBody')}
        confirmLabel={t('social.plans.cancelPlan')}
        danger
        onConfirm={async () => {
          setPlan(await browserApi().plans.cancel(plan.id));
          toast({ tone: 'info', title: t('social.plans.cancelled') });
        }}
      />
      <ConfirmDialog
        open={confirm === 'leave'}
        onClose={() => setConfirm(null)}
        title={t('social.plans.leaveTitle')}
        body={isHost ? t('social.plans.leaveHostBody') : t('social.plans.leaveBody')}
        confirmLabel={t('social.plans.leave')}
        danger
        onConfirm={async () => {
          await browserApi().plans.leave(plan.id);
          toast({ tone: 'info', title: t('social.plans.left') });
          client.removeQueries({ queryKey: key });
          router.push('/plans');
          router.refresh();
        }}
      />
      <ConfirmDialog
        open={confirm === 'reset'}
        onClose={() => setConfirm(null)}
        title={t('social.plans.resetLink')}
        body={t('social.plans.resetLinkBody')}
        confirmLabel={t('social.plans.resetLink')}
        onConfirm={async () => {
          setPlan(await browserApi().plans.rotateShareToken(plan.id));
          toast({ tone: 'success', title: t('social.plans.resetLinkDone') });
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={t('social.plans.removeOptionTitle')}
        body={t('social.plans.removeOptionBody')}
        confirmLabel={t('common.remove')}
        danger
        onConfirm={async () => setPlan(await browserApi().plans.removeOption(plan.id, removing!.id))}
      />
      {reportDialog}
    </div>
  );
}
