'use client';

import { organizerPath, type OrganizerDetail } from '@irl/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Clock, ExternalLink, ShieldQuestion } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { haptic } from '@/components/motion/haptics';
import { StatusBadge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { Field } from '@/components/ui/Form';
import { Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { fieldErrors, useApiErrorText } from '../lib/errors';
import { FormSection } from '../ui/Form';
import { BackLink } from '../ui/Layout';
import { TextArea } from '../ui/TextArea';
import { Announce } from './Announce';
import { Insights } from './Insights';
import { ManageEvents } from './ManageEvents';
import { EditOrganizerForm } from './OrganizerForm';
import { verificationLabel } from './OrganizerHome';
import { OrganizerLogo } from './OrganizerPublic';

export type OrganizerTab = 'insights' | 'events' | 'updates' | 'settings';

function Verification({ organizer, onSent }: { organizer: OrganizerDetail; onSent: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useApiErrorText();
  const [evidence, setEvidence] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const status = organizer.verificationStatus;
  const Icon = status === 'verified' ? BadgeCheck : status === 'pending' ? Clock : ShieldQuestion;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = evidence.trim();
    if (text.length < 10 || text.length > 2000) return setError(t('social.organizer.errorEvidence'));
    setError(null);
    setBusy(true);
    try {
      await browserApi().organizers.requestVerification(organizer.id, text);
      haptic('success');
      toast({ tone: 'success', title: t('social.organizer.verificationSent') });
      onSent();
    } catch (e) {
      setError(fieldErrors(e).evidence ?? errorText(e));
      setBusy(false);
    }
  };

  return (
    <FormSection title={t('social.organizer.verification')}>
      <p className="flex items-center gap-2 text-body font-extrabold">
        <Icon size={20} aria-hidden="true" className={status === 'verified' ? 'text-success' : 'text-violet'} />
        {t(verificationLabel(status))}
      </p>
      {status === 'verified' ? (
        <p className="text-secondary text-fg-2">{t('social.organizer.verifiedBody')}</p>
      ) : status === 'pending' ? (
        <p className="text-secondary text-fg-2">{t('social.organizer.pendingBody')}</p>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-3">
          <p className="text-secondary text-fg-2">{t('social.organizer.verificationBody')}</p>
          <Field label={t('social.organizer.evidence')} hint={t('social.organizer.evidenceHint')} error={error ?? undefined} required>
            <TextArea rows={4} maxLength={2000} value={evidence} onChange={(e) => setEvidence(e.target.value)} />
          </Field>
          <Button type="submit" variant="secondary" loading={busy}>
            {t('social.organizer.requestVerification')}
          </Button>
        </form>
      )}
    </FormSection>
  );
}

/** `/organizer/[id]`: insights, events, attendee updates and page settings. */
export function OrganizerDashboard({ initial, initialTab }: { initial: OrganizerDetail; initialTab: OrganizerTab }) {
  const { t } = useI18n();
  const client = useQueryClient();
  const [tab, setTab] = useState<OrganizerTab>(initialTab);
  const query = useQuery({ queryKey: ['organizer', initial.id], queryFn: () => browserApi().organizers.get(initial.id), initialData: initial, staleTime: 30_000 });
  const organizer = query.data;

  const reload = () => {
    void client.invalidateQueries({ queryKey: ['organizer', organizer.id] });
    void client.invalidateQueries({ queryKey: ['my-organizers'] });
  };

  const choose = (next: OrganizerTab) => {
    setTab(next);
    window.history.replaceState(null, '', next === 'insights' ? `/organizer/${organizer.id}` : `/organizer/${organizer.id}?tab=${next}`);
  };

  return (
    <div className="mx-auto max-w-3xl">
      <BackLink href="/organizer">{t('social.organizer.title')}</BackLink>
      <header className="mb-4 flex flex-wrap items-center gap-4">
        <OrganizerLogo organizer={organizer} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-headline">{organizer.name}</h1>
          {organizer.verified ? <StatusBadge kind="verified" /> : <p className="text-meta font-bold text-fg-2">{t(verificationLabel(organizer.verificationStatus))}</p>}
        </div>
        <LinkButton href={organizerPath(organizer.slug)} variant="secondary" leading={<ExternalLink size={16} aria-hidden="true" />}>
          {t('social.organizer.viewPage')}
        </LinkButton>
      </header>
      <Tabs
        label={t('social.organizer.tabsLabel')}
        value={tab}
        onChange={choose}
        items={[
          { id: 'insights', label: t('social.organizer.overview'), panel: <Insights organizer={organizer} /> },
          { id: 'events', label: t('social.organizer.events'), panel: <ManageEvents organizer={organizer} onChanged={reload} /> },
          { id: 'updates', label: t('social.organizer.announce'), panel: <Announce key={organizer.upcoming.map((e) => e.id).join()} organizer={organizer} /> },
          {
            id: 'settings',
            label: t('social.organizer.settings'),
            panel: (
              <div className="flex flex-col gap-4">
                <Verification organizer={organizer} onSent={reload} />
                <FormSection title={t('social.organizer.settings')}>
                  <EditOrganizerForm
                    organizer={organizer}
                    onSaved={(saved) => {
                      client.setQueryData(['organizer', organizer.id], saved);
                      void client.invalidateQueries({ queryKey: ['my-organizers'] });
                    }}
                  />
                </FormSection>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
