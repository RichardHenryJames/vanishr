'use client';

import { formatEventWhen, type OrganizerDetail } from '@irl/shared';
import { Megaphone, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { haptic } from '@/components/motion/haptics';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field, Select } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { errorStatus, fieldErrors, useApiErrorText } from '../lib/errors';
import { FormSection } from '../ui/Form';
import { TextArea } from '../ui/TextArea';

/** A short update to everyone going to or interested in one of the organiser's upcoming events. */
export function Announce({ organizer }: { organizer: OrganizerDetail }) {
  const { t, tn, locale } = useI18n();
  const toast = useToast();
  const errorText = useApiErrorText();
  const events = organizer.upcoming.filter((e) => e.status === 'published');
  const [eventId, setEventId] = useState(events[0]?.id ?? '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (events.length === 0) {
    return <EmptyState compact art="no-events" title={t('social.organizer.nothingToAnnounce')} action={<LinkButton href={`/create?type=event&organizer=${organizer.id}`}>{t('social.organizer.newEvent')}</LinkButton>} />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = message.trim();
    if (text.length < 3 || text.length > 500) return setError(t('social.organizer.errorMessage'));
    setError(null);
    setBusy(true);
    try {
      const { recipients } = await browserApi().organizers.announce(organizer.id, eventId, text);
      haptic('success');
      toast({ tone: 'success', title: tn('social.organizer.sentTo', recipients) });
      setMessage('');
    } catch (e) {
      setError(errorStatus(e) === 429 ? t('social.organizer.limit') : (fieldErrors(e).message ?? errorText(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={submit}>
      <FormSection title={t('social.organizer.announceTitle')} hint={t('social.organizer.announceHint')}>
        <Field label={t('social.organizer.pickEvent')}>
          <Select value={eventId} onChange={(e) => setEventId(e.target.value)}>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title} · {formatEventWhen(e.startsAt, e.timezone, locale)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('social.organizer.message')} error={error ?? undefined} hint={t('social.common.charsLeft', { count: 500 - message.length })}>
          <TextArea rows={4} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <Button type="submit" loading={busy} disabled={!eventId} leading={message ? <Send size={18} aria-hidden="true" /> : <Megaphone size={18} aria-hidden="true" />}>
          {t('social.organizer.sendUpdate')}
        </Button>
      </FormSection>
    </form>
  );
}
