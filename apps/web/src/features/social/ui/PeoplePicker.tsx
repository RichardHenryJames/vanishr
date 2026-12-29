'use client';

import type { UserSummary } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { Check, Search } from 'lucide-react';
import { useId, useState } from 'react';
import { useSession } from '@/components/providers/SessionProvider';
import { Sheet } from '@/components/motion/Sheet';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import type { InviteResult } from '../lib/api';
import { useApiErrorText } from '../lib/errors';

const MAX = 20;

interface PeoplePickerProps {
  open: boolean;
  onClose: () => void;
  /** People who are already in (not offered). */
  exclude: string[];
  invite: (userIds: string[], message?: string) => Promise<InviteResult | void>;
  withNote?: boolean;
  onInvited?: () => void;
}

/** Invite sheet: your followers and the people you follow, searchable, up to 20 at once. */
export function PeoplePicker(props: PeoplePickerProps) {
  const { t } = useI18n();
  return (
    <Sheet open={props.open} onClose={props.onClose} title={t('social.people.pickTitle')} description={t('social.people.pickHint')} snapPoints={[0.85]}>
      {props.open ? <List {...props} /> : null}
    </Sheet>
  );
}

function List({ onClose, exclude, invite, withNote, onInvited }: PeoplePickerProps) {
  const { t, tn } = useI18n();
  const { user } = useSession();
  const toast = useToast();
  const errorText = useApiErrorText();
  const searchId = useId();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const people = useQuery({
    queryKey: ['invite-people', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [followers, following] = await Promise.all([browserApi().users.followers(user!.id), browserApi().users.following(user!.id)]);
      const byId = new Map<string, UserSummary>();
      for (const person of [...following.items, ...followers.items]) byId.set(person.id, person);
      return [...byId.values()];
    },
  });
  const needle = q.trim().toLowerCase().replace(/^@/, '');
  const list = (people.data ?? []).filter((p) => !exclude.includes(p.id) && (!needle || p.displayName.toLowerCase().includes(needle) || p.username.includes(needle)));

  const toggle = (id: string) => {
    if (!picked.includes(id) && picked.length >= MAX) {
      toast({ tone: 'info', title: t('social.people.max', { max: MAX }) });
      return;
    }
    setPicked((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  };

  const send = async () => {
    setBusy(true);
    try {
      const result = await invite(picked, note.trim() || undefined);
      const sent = result ? result.invited : picked.length;
      toast({ tone: 'success', title: tn('social.people.invited', sent) });
      if (result && result.skipped > 0) toast({ tone: 'info', title: tn('social.people.skipped', result.skipped) });
      for (let i = 0; i < sent; i++) track('invite_sent');
      onInvited?.();
      onClose();
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          {t('social.people.search')}
        </label>
        <Search size={18} aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-fg-3" />
        <TextInput id={searchId} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('social.people.search')} className="ps-11" autoComplete="off" />
      </div>
      {people.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-14 rounded-card" />
          ))}
        </div>
      ) : people.isError ? (
        <ErrorState compact onRetry={() => void people.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState compact art="nobody-going" title={needle ? t('social.people.none') : t('social.people.empty')} />
      ) : (
        <ul className="divide-y divide-line">
          {list.map((person) => {
            const on = picked.includes(person.id);
            return (
              <li key={person.id}>
                <button type="button" aria-pressed={on} onClick={() => toggle(person.id)} className="press flex min-h-14 w-full items-center gap-3 py-1.5 text-start">
                  <Avatar user={person} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-bold">{person.displayName}</span>
                    <span className="block truncate text-caption text-fg-2">@{person.username}</span>
                  </span>
                  <span className={cn('flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors', on ? 'border-accent bg-accent text-on-accent' : 'border-line-strong')}>
                    {on ? <Check size={16} strokeWidth={3} aria-hidden="true" className="pop" /> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {withNote && picked.length > 0 ? <TextInput aria-label={t('social.people.note')} placeholder={t('social.people.note')} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /> : null}
      <div className="sticky bottom-0 bg-raised pb-1 pt-2">
        <p role="status" className="mb-1 text-caption font-bold text-fg-2">
          {picked.length > 0 ? tn('social.people.selected', picked.length) : ''}
        </p>
        <Button full size="lg" disabled={picked.length === 0} loading={busy} onClick={() => void send()}>
          {picked.length > 0 ? tn('social.people.invite', picked.length) : t('social.people.pickTitle')}
        </Button>
      </div>
    </div>
  );
}
