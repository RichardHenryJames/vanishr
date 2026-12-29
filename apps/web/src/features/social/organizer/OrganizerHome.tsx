'use client';

import type { OrganizerDetail } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Plus, Store } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { useIsClient } from '../lib/drafts';
import { FormSection } from '../ui/Form';
import { RowsSkeleton } from '../ui/Layout';
import { NewOrganizerForm } from './OrganizerForm';
import { OrganizerLogo } from './OrganizerPublic';

const MAX_OWNED = 5;

export function verificationLabel(status: OrganizerDetail['verificationStatus']) {
  return (
    {
      verified: 'social.organizer.verified',
      pending: 'social.organizer.pending',
      rejected: 'social.organizer.rejected',
      none: 'social.organizer.unverified',
    } as const
  )[status];
}

/** `/organizer`: the pages you manage, and a form to start one. */
export function OrganizerHome({ initial }: { initial: OrganizerDetail[] | null }) {
  const { t } = useI18n();
  const isClient = useIsClient();
  const list = useQuery({ queryKey: ['my-organizers'], queryFn: () => browserApi().me.organizers(), initialData: initial ?? undefined });
  const organizers = list.data ?? [];
  const [adding, setAdding] = useState(false);
  const showForm = !list.isPending && (organizers.length === 0 || adding);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('social.organizer.title')} subtitle={t('social.organizer.subtitle')} />
      {list.isPending ? <RowsSkeleton height="h-24" /> : null}
      {organizers.length > 0 ? (
        <section aria-labelledby="yours" className="mb-6">
          <h2 id="yours" className="mb-3 text-subsection">
            {t('social.organizer.yours')}
          </h2>
          <ul className="stagger flex flex-col gap-3">
            {organizers.map((organizer) => (
              <li key={organizer.id}>
                <Link href={`/organizer/${organizer.id}`} className="press flex min-h-20 items-center gap-3 rounded-card bg-raised p-3 shadow-card hover:bg-sunken">
                  <OrganizerLogo organizer={organizer} size={56} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-extrabold">{organizer.name}</span>
                    {organizer.verified ? <StatusBadge kind="verified" /> : <span className="block text-caption font-bold text-fg-2">{t(verificationLabel(organizer.verificationStatus))}</span>}
                  </span>
                  <span className="text-meta font-extrabold text-fg-2">{t('social.organizer.manage')}</span>
                  <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-fg-3 rtl:rotate-180" />
                </Link>
              </li>
            ))}
          </ul>
          {!adding && organizers.length < MAX_OWNED ? (
            <Button variant="secondary" className="mt-3" onClick={() => setAdding(true)} leading={<Plus size={18} aria-hidden="true" />}>
              {t('social.organizer.create')}
            </Button>
          ) : null}
        </section>
      ) : !list.isPending ? (
        <div className="mb-4 flex items-center gap-3 rounded-card bg-violet-soft p-4">
          <Store size={28} aria-hidden="true" className="shrink-0 text-violet" />
          <div>
            <p className="text-body font-extrabold">{t('social.organizer.empty')}</p>
            <p className="text-secondary text-fg-2">{t('social.organizer.emptyBody')}</p>
          </div>
        </div>
      ) : null}
      {showForm && isClient ? (
        <FormSection title={t('social.organizer.createTitle')}>
          <NewOrganizerForm />
        </FormSection>
      ) : null}
    </div>
  );
}
