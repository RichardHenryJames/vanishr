'use client';

import type { GoingEntry, GoingWindow, UserSummary, VenueGoing, Visibility3 } from '@irl/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Eye, Lock, ShieldCheck, Users } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { useAuthGate } from '@/components/auth/AuthGate';
import { useSession } from '@/components/providers/SessionProvider';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { DateStrip } from '@/components/motion/DateStrip';
import { haptic } from '@/components/motion/haptics';
import { spring } from '@/components/motion/tokens';
import { Button, LinkButton } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { buildDays, dayInSentence, todayKey } from '@/lib/dates';
import { UserRow } from './SocialCards';
import { dayOf, GOING_DAYS, isVisibility, makePlanHref, peopleFor, stripDays, VISIBILITIES, withMyEntry } from './goingLogic';

const Sheet = dynamic(() => import('@/components/motion/Sheet').then((mod) => mod.Sheet), { ssr: false });

export interface GoingApi {
  load: (from: string, days: number) => Promise<VenueGoing>;
  set: (date: string, body: { visibility: Visibility3; window?: GoingWindow | null }) => Promise<VenueGoing>;
  clear: (date: string) => Promise<VenueGoing>;
}

/** The real API, through the browser client. */
export function apiGoing(venueId: string): GoingApi {
  const api = () => browserApi().venues;
  return {
    load: (from, days) => api().going(venueId, { from, days }),
    set: (date, body) => api().setGoing(venueId, { date, ...body }),
    clear: (date) => api().clearGoing(venueId, date),
  };
}

export interface GoingPanelProps {
  venueId: string;
  /** Time zone of the venue's city: dates are local dates there. */
  timezone: string;
  /** Server-fetched data, rendered immediately. */
  initial?: VenueGoing;
  /** Replaces the network (design gallery, tests). Defaults to the real API. */
  client?: GoingApi;
  /** Stand-in for the signed-in viewer when the panel runs without a session (gallery, tests). */
  viewer?: UserSummary | null;
  className?: string;
}

const slide = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 28 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction * -28 }),
};

function VisibilityIcon({ value, size = 16 }: { value: Visibility3; size?: number }) {
  const Icon = value === 'public' ? Eye : value === 'private' ? Lock : Users;
  return <Icon size={size} aria-hidden="true" />;
}

/**
 * "I'm going to <place> on <date>": a snapping date strip with avatar badges, the people going that day (friends first, with a lime
 * ring), an "I'm going" button that turns into a confirmed state with a self-drawing check, the visibility chooser in a sheet, and
 * "Make it a plan". Everything is optimistic with rollback. Followers-only is the default and the safety copy is always on screen.
 */
export function GoingPanel({ venueId, timezone, initial, client, viewer, className }: GoingPanelProps) {
  const { locale, t, tn } = useI18n();
  const session = useSession();
  const me = viewer ?? session.user;
  const gate = useAuthGate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const go = useMemo(() => client ?? apiGoing(venueId), [client, venueId]);

  const dates = useMemo(() => buildDays(timezone, GOING_DAYS), [timezone]);
  const today = todayKey(timezone);
  const [selected, setSelected] = useState(today);
  // +1 when moving to a later date, -1 to an earlier one: the people list slides the same way.
  const [direction, setDirection] = useState(1);
  const key = useMemo(() => ['venue-going', venueId, dates[0]] as const, [venueId, dates]);

  const preferred = session.user?.profile.goingVisibility;
  const [picked, setChosen] = useState<Visibility3 | null>(null);
  // The account default applies as soon as the session is known (it may restore after the first render), until the viewer picks one.
  const chosen: Visibility3 = picked ?? (isVisibility(preferred) ? preferred : 'followers');
  const [sheetOpen, setSheetOpen] = useState(false);

  const query = useQuery({ queryKey: key, queryFn: () => go.load(dates[0]!, GOING_DAYS), initialData: initial, initialDataUpdatedAt: 0, staleTime: 20_000 });
  const data = query.data;
  const day = dayOf(data, selected);
  const mine = day.mine;
  const people = peopleFor(day, me);
  const sentenceDay = (date: string) =>
    dayInSentence(date, timezone, locale, { today: t('going.today'), tomorrow: t('going.tomorrow'), onDay: (d) => t('going.onDay', { date: d }) });
  const when = sentenceDay(selected).on;
  const visibility = mine?.visibility ?? chosen;

  const select = (date: string) => {
    setDirection(dates.indexOf(date) >= dates.indexOf(selected) ? 1 : -1);
    setSelected(date);
  };

  type Vars = { date: string; entry: GoingEntry | null };
  const mutation = useMutation<VenueGoing, Error, Vars, { before?: VenueGoing }>({
    mutationFn: ({ date, entry }) => (entry ? go.set(date, { visibility: entry.visibility, window: entry.window }) : go.clear(date)),
    onMutate: async ({ date, entry }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<VenueGoing>(key);
      if (before) queryClient.setQueryData(key, withMyEntry(before, date, entry, me));
      return { before };
    },
    onError: (_error, vars, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
      haptic('warning');
      toast({ tone: 'error', title: t('going.errorToast'), action: { label: t('common.retry'), onClick: () => mutation.mutate(vars) } });
    },
    onSuccess: (result, { date, entry }) => {
      queryClient.setQueryData(key, result);
      const day = sentenceDay(date);
      track(entry ? 'going_set' : 'going_cleared', { entityType: 'venue', entityId: venueId, surface: 'going_panel' });
      toast({ tone: 'success', title: entry ? t('going.savedToast', { date: day.on }) : t('going.clearedToast', { date: day.plain }) });
    },
  });

  const requestGoing = () => {
    if (!viewer && !gate.require(t('going.signInPrompt'))) return;
    haptic('success');
    mutation.mutate({ date: selected, entry: { date: selected, window: null, visibility: chosen, note: null } });
  };

  const applyVisibility = (value: Visibility3) => {
    setChosen(value);
    setSheetOpen(false);
    if (mine && mine.visibility !== value) mutation.mutate({ date: selected, entry: { ...mine, visibility: value } });
  };

  const strip = useMemo(() => stripDays(dates, data), [dates, data]);
  const planHref = makePlanHref(venueId, selected);

  return (
    <section aria-labelledby={`going-${venueId}`} className={cn('rounded-xl bg-surface p-4 shadow-card sm:p-6', className)}>
      <header className="mb-3">
        <h2 id={`going-${venueId}`} className="text-section">
          {t('going.title')}
        </h2>
        <p className="text-secondary text-fg-2">{t('going.subtitle')}</p>
      </header>

      <DateStrip days={strip} selected={selected} onSelect={select} timezone={timezone} label={t('going.datesLabel')} />

      <div className="mt-3 min-h-40" aria-live="polite">
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <m.div
            key={selected}
            custom={direction}
            variants={slide}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ ...spring.gentle }}
            role="group"
            aria-label={t('going.peopleLabel', { date: when })}
          >
            {day.count > 0 ? (
              <p className="mb-2 flex items-center gap-2 text-body font-extrabold">
                <Users size={18} aria-hidden="true" />
                {tn('going.dayCount', day.count, { date: when })}
              </p>
            ) : null}

            {query.isError && !data ? <p className="text-secondary text-danger">{t('going.loadError')}</p> : null}

            {day.count === 0 && !mine ? (
              <div className="rounded-card bg-sunken p-4 text-center">
                <p className="text-body font-bold">{t('going.nobody')}</p>
                <p className="text-secondary text-fg-2">{t('going.nobodyBeFirst')}</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {mine && me ? (
                  <li key="me">
                    <UserRow user={me} ring="friend" subtitle={t('going.visibleTo', { who: t(`going.visibility.${mine.visibility}`) })} />
                  </li>
                ) : null}
                {people.friends.map((u) => (
                  <li key={u.id} title={t('going.friendRing')}>
                    <UserRow user={u} ring="friend" />
                  </li>
                ))}
                {people.others.map((u) => (
                  <li key={u.id}>
                    <UserRow user={u} />
                  </li>
                ))}
              </ul>
            )}
            {people.hidden > 0 ? (
              <p className="mt-2 flex items-center gap-2 text-caption font-semibold text-fg-2">
                <AvatarStack users={[]} total={people.hidden} size={22} />
                {tn('going.hiddenNote', people.hidden)}
              </p>
            ) : null}
          </m.div>
        </AnimatePresence>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {session.status !== 'authenticated' && !viewer ? (
          <Button size="lg" full onClick={() => gate.open(t('going.signInPrompt'))}>
            {t('going.signIn')}
          </Button>
        ) : mine ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <div role="status" className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-control bg-accent px-5 text-button font-bold text-on-accent">
              <span key={selected} className="draw-check inline-flex">
                <Check size={22} strokeWidth={3} aria-hidden="true" />
              </span>
              {t('going.confirmed')}
            </div>
            <Button variant="secondary" size="lg" onClick={() => mutation.mutate({ date: selected, entry: null })} disabled={mutation.isPending}>
              {t('going.clear')}
            </Button>
          </div>
        ) : (
          <Button size="lg" full onClick={requestGoing} loading={mutation.isPending && !mine}>
            {t('going.imGoing')}
          </Button>
        )}

        {mine ? (
          <div>
            <LinkButton href={planHref} variant="secondary" size="lg" full onClick={() => track('plan_from_going', { entityType: 'venue', entityId: venueId })}>
              {t('going.makePlan')}
            </LinkButton>
            <p className="mt-1.5 text-caption text-fg-2">{t('going.makePlanHint')}</p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-sunken px-3 py-2">
          <p className="flex items-center gap-2 text-secondary font-bold">
            <VisibilityIcon value={visibility} />
            {t('going.visibleTo', { who: t(`going.visibility.${visibility}`) })}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setSheetOpen(true)}>
            {t('common.change')}
          </Button>
        </div>
        <p className="flex items-start gap-2 text-caption text-fg-2">
          <ShieldCheck size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {t('going.safety')}
        </p>
      </div>

      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={t('going.whoCanSee')}>
        <VisibilityChooser value={visibility} onChoose={applyVisibility} />
      </Sheet>
    </section>
  );
}

/** Three plain-language choices; the safest (followers) first. */
export function VisibilityChooser({ value, onChoose }: { value: Visibility3; onChoose: (value: Visibility3) => void }) {
  const { t } = useI18n();
  const [picked, setPicked] = useState(value);
  return (
    <div className="flex flex-col gap-3 pb-2">
      <div role="radiogroup" aria-label={t('going.whoCanSee')} className="flex flex-col gap-2">
        {VISIBILITIES.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={picked === option}
            onClick={() => {
              haptic('medium');
              setPicked(option);
            }}
            className={cn('press flex min-h-16 items-start gap-3 rounded-card border-2 p-3 text-start transition-colors', picked === option ? 'border-fg bg-accent-soft' : 'border-line bg-surface hover:bg-sunken')}
          >
            <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', picked === option ? 'bg-accent text-on-accent' : 'bg-sunken text-fg-2')}>
              <VisibilityIcon value={option} />
            </span>
            <span>
              <span className="block text-body font-extrabold">{t(`going.visibility.${option}`)}</span>
              <span className="block text-secondary text-fg-2">{t(`going.visibility.${option}Hint`)}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="flex items-start gap-2 text-caption text-fg-2">
        <ShieldCheck size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
        {t('going.safety')}
      </p>
      <Button size="lg" full onClick={() => onChoose(picked)}>
        {t('going.sheetDone')}
      </Button>
    </div>
  );
}
