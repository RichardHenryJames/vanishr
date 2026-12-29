'use client';

import type { Invitation, Page, PlanSummary } from '@irl/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { PlanCard } from '@/components/cards/SocialCards';
import { useMeta } from '@/components/providers/MetaProvider';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { InvitationList } from '../activity/InvitationList';
import { usePaged } from '../lib/paged';
import { LoadMore, RowsSkeleton } from '../ui/Layout';

const isActive = (plan: PlanSummary) => plan.status === 'voting' || plan.status === 'finalized';

export function PlanListView({ initial, invitations }: { initial: Page<PlanSummary> | null; invitations: Invitation[] }) {
  const { t } = useI18n();
  const { city } = useMeta();
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const plans = usePaged({ queryKey: ['my-plans'], fetch: (cursor) => browserApi().me.plans(cursor), initial });
  const shown = plans.items.filter((p) => isActive(p) === (tab === 'active'));
  const pending = invitations.filter((i) => i.kind === 'plan');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('social.plans.title')}
        subtitle={t('social.plans.subtitle')}
        className="mb-0"
        actions={
          <LinkButton href="/create?type=plan" leading={<Plus size={18} aria-hidden="true" />}>
            {t('social.plans.new')}
          </LinkButton>
        }
      />
      {pending.length > 0 ? (
        <section>
          <h2 className="mb-2 text-section">{t('social.plans.invitations')}</h2>
          <InvitationList initial={pending} />
        </section>
      ) : null}
      <Segmented
        label={t('social.plans.listLabel')}
        value={tab}
        onChange={setTab}
        className="self-start"
        items={[
          { id: 'active', label: t('social.plans.active') },
          { id: 'past', label: t('social.plans.past') },
        ]}
      />
      {plans.isPending ? (
        <RowsSkeleton rows={3} height="h-36" />
      ) : plans.isError && plans.items.length === 0 ? (
        <ErrorState compact onRetry={() => void plans.refetch()} />
      ) : shown.length === 0 ? (
        tab === 'active' ? (
          <EmptyState art="no-plans" title={t('social.plans.emptyTitle')} body={t('social.plans.emptyBody')} action={<LinkButton href="/create?type=plan">{t('social.plans.new')}</LinkButton>} />
        ) : (
          <EmptyState art="no-plans" title={t('social.plans.emptyPastTitle')} body={t('social.plans.emptyPastBody')} />
        )
      ) : (
        <ul key={tab} className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((plan) => (
            <li key={plan.id}>
              <PlanCard plan={plan} timezone={city.timezone} />
            </li>
          ))}
        </ul>
      )}
      <LoadMore hasMore={plans.hasNextPage} loading={plans.isFetchingNextPage} onMore={() => void plans.fetchNextPage()} />
    </div>
  );
}
