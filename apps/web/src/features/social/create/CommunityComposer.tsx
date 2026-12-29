'use client';

import { communityPath } from '@irl/shared';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/ui/PageHeader';
import { useI18n } from '@/i18n/client';
import { useIsClient } from '../lib/drafts';
import { BackLink, RowsSkeleton } from '../ui/Layout';
import { NewCommunityForm } from './CommunityForm';

/** `/create?type=community`. */
export function CommunityComposer() {
  const { t } = useI18n();
  const router = useRouter();
  const isClient = useIsClient();
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/create">{t('create.backToCreate')}</BackLink>
      <PageHeader title={t('social.communityForm.title')} subtitle={t('social.communityForm.subtitle')} />
      {isClient ? (
        <NewCommunityForm
          onCreated={(community) => {
            router.push(communityPath(community.citySlug, community.slug));
            router.refresh();
          }}
        />
      ) : (
        <RowsSkeleton rows={3} height="h-40" />
      )}
    </div>
  );
}
